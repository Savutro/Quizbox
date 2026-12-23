// Package riskit keeps a private, persistent bankroll until one final award.
package riskit

import (
	"encoding/json"

	"slices"
	"strings"

	"quizbox/internal/game"
	"quizbox/internal/quiz"
)

type Bid struct {
	Team   int   `json:"team"`
	Amount int   `json:"amount"`
	At     int64 `json:"at"`
}
type Result struct {
	QuestionID string `json:"questionId"`
	Bids       []Bid  `json:"bids"`
	Winner     int    `json:"winner"`
	Correct    bool   `json:"correct"`
	Void       bool   `json:"void"`
	Balances   []int  `json:"balances"`
}
type Game struct {
	game.Round
	OpeningBank, BaseBid    int
	BidLimits               []int
	Ceiling                 int
	Controls                game.Controllers
	Balances, Wins, Initial []int
	History                 []Result
	Bids                    []Bid
	Top, Winner, Rest       int
	HardStop                int64
	Cashed                  bool
}

func Definition() game.Definition {
	return game.Definition{ID: "riskit", Channel: "riskit", Label: "Risk It", Logo: "Logo_Risk_It.svg", Timed: true, New: func() game.Module { return &Game{} }, Validate: validate}
}
func validate(raw json.RawMessage) error {
	t, err := quiz.ReadTimed(raw)
	if err != nil {
		return err
	}
	if t.MinBid < 1 || t.Step < 1 || t.Bank < t.MaxBid || t.MaxBid < t.MinBid || (t.MaxBid-t.MinBid)%t.Step != 0 || t.Bank > 100000 || t.ExtensionSeconds < 1 || t.ExtensionSeconds > 30 || t.AnswerSeconds < 1 || t.AnswerSeconds > 600 {
		return game.Invalid
	}
	for _, q := range t.Questions {
		if q.TimeLimitSeconds > 60 || q.TimeLimitSeconds == 0 && t.TimeLimitSeconds > 60 || strings.TrimSpace(q.Answer) == "" || strings.TrimSpace(q.Clue) == "" || strings.TrimSpace(q.Title) == "" {
			return game.Invalid
		}
	}
	return nil
}
func (g Game) solvent() int {
	n := 0
	for _, b := range g.Balances {
		if b >= g.Question.Settings.MinBid {
			n++
		}
	}
	return n
}
func (g *Game) start(ctx game.Context, q game.Question) error {
	if g.Cashed || q.TimeLimitSeconds > 60 {
		return game.Invalid
	}
	if err := g.Start(ctx, q); err != nil {
		return err
	}
	if len(g.Balances) == 0 {
		g.Initial = make([]int, len(ctx.Teams))
		copy(g.Initial, ctx.Scores)
		g.Wins = make([]int, len(ctx.Teams))
		for range ctx.Teams {
			g.Balances = append(g.Balances, q.Settings.Bank)
		}
	}
	if g.solvent() == 0 {
		return game.Invalid
	}
	g.OpeningBank, g.BaseBid = q.Settings.Bank, q.Settings.MaxBid
	g.prepareLimits(q.Settings)
	g.Controls = game.NewControllers(ctx)
	g.Phase = "auction"
	g.Top = 0
	g.Winner = -1
	g.Bids = nil
	g.HardStop = ctx.Now + 60000
	return nil
}

// Profit unlocks half its value in extra bidding power, up to 150% of the base bid.
func (g *Game) prepareLimits(s game.Settings) {
	g.Rest = -1
	g.BidLimits = make([]int, len(g.Balances))
	for i, b := range g.Balances {
		if b < s.MinBid {
			continue
		}
		limit := min(b, s.MaxBid+min(s.MaxBid, max(0, b-s.Bank))/2)
		g.BidLimits[i] = s.MinBid + (limit-s.MinBid)/s.Step*s.Step
	}
	if s.Cooldown == nil || *s.Cooldown {
		last, prior := -1, -1
		for i := len(g.History) - 1; i >= 0; i-- {
			if g.History[i].Void {
				continue
			}
			if last < 0 {
				last = g.History[i].Winner
				if last < 0 {
					break
				}
				continue
			}
			prior = g.History[i].Winner
			break
		}
		if last >= 0 && g.BidLimits[last] > 0 {
			switch n := g.solvent(); {
			case n >= 3:
				g.Rest = last
				g.BidLimits[last] = 0
			case n == 2 && last == prior:
				// Keep a duel open, but let the opponent match after consecutive wins.
				for i, limit := range g.BidLimits {
					if i != last && limit > 0 {
						g.BidLimits[last] = min(g.BidLimits[last], limit)
					}
				}
			}
		}
	}
	g.Ceiling = slices.Max(g.BidLimits)
}

func (g Game) canBid(i int) bool {
	if i < 0 || i >= len(g.BidLimits) || i == g.Rest || g.Phase != "auction" {
		return false
	}
	if g.Top == g.Ceiling {
		return g.BidLimits[i] >= g.Top && !slices.ContainsFunc(g.Bids, func(b Bid) bool { return b.Team == i && b.Amount == g.Top })
	}
	return (len(g.Bids) == 0 || g.Bids[len(g.Bids)-1].Team != i) && g.BidLimits[i] >= g.nextBid()
}
func (g Game) nextBid() int {
	s := g.Question.Settings
	if g.Top == 0 {
		return s.MinBid
	}
	return min(g.Top+s.Step, g.Ceiling)
}
func (g *Game) bid(ctx game.Context, amount int) error {
	s := g.Question.Settings
	if ctx.Now >= g.Deadline || !g.canBid(ctx.Team) || amount < g.nextBid() || amount > g.BidLimits[ctx.Team] || (amount-s.MinBid)%s.Step != 0 {
		return game.Invalid
	}
	if g.Top != g.Ceiling {
		extend := ctx.Now + int64(s.ExtensionSeconds)*1000
		if amount == g.Ceiling || extend > g.Deadline {
			g.Deadline = min(extend, g.HardStop)
		}
	}
	g.Bids = append(g.Bids, Bid{ctx.Team, amount, ctx.Now})
	g.Top = amount
	if g.solvent() == 1 {
		g.Deadline = ctx.Now
		g.Expire(ctx.Now)
	}
	return nil
}
func (g Game) Due(now int64) bool {
	return (g.Phase == "auction" || g.Phase == "answer") && now >= g.Deadline
}
func (g *Game) Expire(now int64) bool {
	if !g.Due(now) {
		return false
	}
	g.Deadline = 0
	if g.Phase == "answer" {
		g.Phase = "judge"
		return true
	}
	if g.Top == 0 {
		g.finish(false, false)
		return true
	}
	// Bid order breaks a tie when prior wins and entry scores are equal.
	for _, b := range g.Bids {
		if b.Amount != g.Top {
			continue
		}
		i, w := b.Team, g.Winner
		if w < 0 || g.Wins[i] < g.Wins[w] || g.Wins[i] == g.Wins[w] && g.Initial[i] < g.Initial[w] {
			g.Winner = i
		}
	}
	g.Phase = "answer"
	g.Deadline = now + int64(g.Question.Settings.AnswerSeconds)*1000
	return true
}
func (g *Game) finish(correct, void bool) {
	if !void && g.Winner >= 0 {
		i := g.Winner
		g.Wins[i]++
		g.Balances[i] -= g.Top
		if correct {
			g.Balances[i] += 2 * g.Top
		}
	}
	g.History = append(g.History, Result{g.QuestionID, g.Bids, g.Winner, correct, void, slices.Clone(g.Balances)})
	g.Completed = append(g.Completed, g.QuestionID)
	g.Phase = "results"
	g.Deadline = 0
}
func (g *Game) Apply(ctx game.Context, c game.Command) error {
	if ctx.Role == "player" || c.Action == "release" {
		if done, err := g.Controls.Handle(ctx, c, g.ID); done {
			return err
		}
		var input struct{ Amount int }
		if c.Action != "bid" || c.Fields(&input) != nil {
			return game.Invalid
		}
		return g.bid(ctx, input.Amount)
	}
	if c.Action == "start" {
		return g.start(ctx, c.Question)
	}
	if c.Action == "confirm-distribution" {
		if _, err := g.Points(); err != nil {
			return err
		}
		g.Cashed = true
		g.Phase = "distributed"
		return nil
	}
	if c.RoundID != g.ID || g.ID == "" {
		return game.Stale
	}
	switch c.Action {
	case "correct", "wrong":
		if g.Phase != "answer" && g.Phase != "judge" {
			return game.Invalid
		}
		g.finish(c.Action == "correct", false)
	case "void":
		if g.Phase != "auction" && g.Phase != "answer" && g.Phase != "judge" {
			return game.Invalid
		}
		g.finish(false, true)
	case "next":
		if g.Phase != "results" || g.solvent() == 0 {
			return game.Invalid
		}
		g.Round = game.Round{Completed: g.Completed}
	default:
		return game.Invalid
	}
	return nil
}
func (g Game) RoundID() string {
	if g.ID != "" {
		return g.ID
	}
	if len(g.History) > 0 {
		return "bank"
	}
	return ""
}
func (g Game) Points() ([]int, error) {
	if g.Cashed || len(g.History) == 0 || g.ID != "" && g.Phase != "results" {
		return nil, game.Invalid
	}
	return g.payouts(), nil
}

// Spendable balances stay uncapped. Only the final scoreboard award is tapered.
func (g Game) payouts() []int {
	p := slices.Clone(g.Balances)
	if g.BaseBid == 0 {
		return p
	}
	full := g.OpeningBank + g.BaseBid
	for i, b := range p {
		if b > full {
			p[i] = full + min(g.BaseBid, (b-full)/4)
		}
	}
	return p
}
func (g Game) Analytics(p []int) game.View {
	return game.View{"questionId": "bank", "transactions": g.History, "points": p}
}
func (g Game) Snapshot(ctx game.Context) game.View {
	v, d := g.View(ctx)
	v["balances"] = g.Balances
	v["payouts"] = g.payouts()
	v["cashed"] = g.Cashed
	v["settlementId"] = g.RoundID()
	if ctx.Role == "host" {
		v["history"] = g.History
	}
	if g.ID == "" {
		return v
	}
	g.Controls.Describe(ctx, v)
	s := g.Question.Settings
	d["clue"] = g.Question.Clue
	d["rest"] = g.Rest
	d["winner"] = g.Winner
	d["top"] = g.Top
	d["bids"] = g.Bids
	d["nextBid"] = g.nextBid()
	d["step"] = s.Step
	d["maxBid"] = g.Ceiling
	d["bidLimits"] = g.BidLimits
	d["canBid"] = g.canBid(ctx.Team)
	d["solvent"] = g.solvent()
	if g.Phase == "auction" {
		delete(d, "prompt")
	}
	done := g.Phase == "results" || g.Cashed
	if done || ctx.Role == "host" && g.Winner >= 0 {
		d["answer"] = g.Question.Answer
		d["explanation"] = g.Question.Explanation
	}
	if done {
		d["result"] = g.History[len(g.History)-1]
	}
	return v
}
