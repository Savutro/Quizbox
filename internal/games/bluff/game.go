// Package bluff runs private writing, moderation, voting and staged reveals.
package bluff

import (
	"encoding/json"
	"math/rand/v2"
	"slices"
	"strings"
	"unicode/utf8"

	"quizbox/internal/game"
	"quizbox/internal/quiz"
)

type Choice struct {
	ID, Text string
	Authors  []int
	True     bool
}
type Game struct {
	game.Round
	Controls       game.Controllers
	Entries, Votes []string
	Correct        []bool
	Choices        []Choice
	Revealed       []string
	Retry          int
}

func Definition() game.Definition {
	return game.Definition{ID: "bluff", Channel: "bluff", Label: "Bluff", Logo: "Logo_Bluff.svg", Timed: true, New: func() game.Module { return &Game{} }, Validate: validate}
}
func clean(s string) string { return strings.Join(strings.Fields(s), " ") }
func key(s string) string   { return strings.ToLower(clean(s)) }
func validate(raw json.RawMessage) error {
	cfg, err := quiz.ReadTimed(raw)
	if err != nil {
		return err
	}
	for _, n := range []int{cfg.VoteSeconds, cfg.CorrectPoints, cfg.GuessPoints, cfg.FoolCap} {
		if n <= 0 || n > 86400 {
			return game.Invalid
		}
	}
	for _, q := range cfg.Questions {
		if len(q.Decoys) < 3 {
			return game.Invalid
		}
		seen := map[string]bool{}
		for _, s := range append(slices.Clone(q.Decoys), q.Answer) {
			if key(s) == "" || seen[key(s)] || utf8.RuneCountInString(s) > 120 {
				return game.Invalid
			}
			seen[key(s)] = true
		}
	}
	return nil
}
func (g *Game) Due(now int64) bool {
	return (g.Phase == "writing" || g.Phase == "voting") && now >= g.Deadline
}
func (g *Game) Expire(now int64) bool {
	if !g.Due(now) {
		return false
	}
	if g.Phase == "writing" {
		g.Phase = "review"
		g.Retry = -1
	} else {
		g.Phase = "reveal"
	}
	g.Deadline = 0
	return true
}

type command struct {
	game.Command
	Text, ChoiceID string
}

func (g *Game) Apply(ctx game.Context, base game.Command) error {
	var c command
	if err := base.Fields(&c); err != nil {
		return err
	}
	c.Command = base
	if ctx.Role == "player" || c.Action == "release" {
		if done, err := g.Controls.Handle(ctx, base, g.ID); done {
			return err
		}
		if ctx.Now >= g.Deadline {
			return game.Stale
		}
		i := ctx.Team
		switch c.Action {
		case "write":
			text := clean(c.Text)
			if g.Phase != "writing" || text == "" || utf8.RuneCountInString(text) > 120 || g.Retry >= 0 && g.Retry != i {
				return game.Invalid
			}
			g.Entries[i] = text
		case "vote":
			if g.Phase != "voting" || g.Correct[i] {
				return game.Invalid
			}
			if !slices.ContainsFunc(g.Choices, func(o Choice) bool { return o.ID == c.ChoiceID && !slices.Contains(o.Authors, i) }) {
				return game.Invalid
			}
			g.Votes[i] = c.ChoiceID
		default:
			return game.Invalid
		}
		return nil
	}
	if c.Action == "start" {
		if len(ctx.Teams) < 2 {
			return game.Invalid
		}
		if err := g.Start(ctx, c.Question); err != nil {
			return err
		}
		n := len(ctx.Teams)
		*g = Game{Round: g.Round, Controls: game.NewControllers(ctx), Entries: make([]string, n), Votes: make([]string, n), Correct: make([]bool, n), Retry: -1}
		g.Phase = "writing"
		return nil
	}
	if c.Action != "confirm-distribution" && c.RoundID != g.ID {
		return game.Stale
	}
	switch c.Action {
	case "lock":
		if !g.Expire(g.Deadline) {
			return game.Invalid
		}
	case "edit", "retry":
		i := c.TeamIndex
		if g.Phase != "review" || i < 0 || i >= len(g.Entries) || utf8.RuneCountInString(c.Text) > 120 {
			return game.Invalid
		}
		g.Entries[i] = clean(c.Text)
		if c.Action == "retry" {
			g.Retry = i
			g.Phase = "writing"
			g.Deadline = ctx.Now + 30000
		}
	case "publish":
		if g.Phase != "review" {
			return game.Invalid
		}
		g.shuffle()
		if !slices.Contains(g.Correct, false) {
			g.Phase = "results"
			return nil
		}
		g.Phase = "voting"
		g.Deadline = ctx.Now + int64(g.Question.Settings.VoteSeconds)*1000
	case "reveal":
		if g.Phase != "reveal" {
			return game.Invalid
		}
		for _, o := range g.Choices {
			if !o.True && !slices.Contains(g.Revealed, o.ID) {
				g.Revealed = append(g.Revealed, o.ID)
				return nil
			}
		}
		g.Phase = "results"
	case "confirm-distribution", "cancel", "close":
		return g.Control(base, g.Phase == "results")
	default:
		return game.Invalid
	}
	return nil
}
func (g *Game) shuffle() {
	g.Choices = []Choice{{ID: game.ID(), Text: clean(g.Question.Answer), True: true}}
	for i, text := range g.Entries {
		if text == "" {
			continue
		}
		if key(text) == key(g.Question.Answer) || key(text) == key(g.Question.AnswerTranslation) {
			g.Correct[i] = true
			continue
		}
		index := slices.IndexFunc(g.Choices, func(c Choice) bool { return key(text) == key(c.Text) })
		if index < 0 {
			index = len(g.Choices)
			g.Choices = append(g.Choices, Choice{ID: game.ID(), Text: text})
		}
		g.Choices[index].Authors = append(g.Choices[index].Authors, i)
	}
	for _, i := range rand.Perm(len(g.Question.Decoys)) {
		if len(g.Choices) >= 4 {
			break
		}
		text := g.Question.Decoys[i]
		if !slices.ContainsFunc(g.Choices, func(c Choice) bool { return key(text) == key(c.Text) }) {
			g.Choices = append(g.Choices, Choice{ID: game.ID(), Text: text})
		}
	}
	rand.Shuffle(len(g.Choices), func(i, j int) { g.Choices[i], g.Choices[j] = g.Choices[j], g.Choices[i] })
}
func (g *Game) Points() ([]int, error) {
	if g.Phase != "results" && g.Phase != "distributed" {
		return nil, game.Invalid
	}
	s := g.Question.Settings
	p := make([]int, len(g.Votes))
	eligible := len(g.Votes)
	for i, ok := range g.Correct {
		if ok {
			eligible--
			p[i] = s.CorrectPoints
		}
	}
	for _, o := range g.Choices {
		count := 0
		for i, vote := range g.Votes {
			if vote == o.ID {
				count++
				if o.True {
					p[i] += min(s.GuessPoints, s.CorrectPoints)
				}
			}
		}
		opponents := eligible - len(o.Authors)
		if opponents <= 0 || len(o.Authors) == 0 {
			continue
		}
		pool := min(s.FoolCap, max(0, s.CorrectPoints-s.GuessPoints))
		shares := opponents * len(o.Authors)
		for _, i := range o.Authors {
			p[i] += (pool*count + shares/2) / shares
		}
	}
	return p, nil
}
func (g *Game) Snapshot(ctx game.Context) game.View {
	v, d := g.View(ctx)
	if g.ID == "" {
		return v
	}
	g.Controls.Describe(ctx, v)
	done := g.Phase == "results" || g.Phase == "distributed"
	if ctx.Role == "host" {
		d["entries"] = g.Entries
		d["answer"] = g.Question.Answer
	}
	d["retry"] = g.Retry
	n := 0
	for _, a := range g.Entries {
		if a != "" {
			n++
		}
	}
	d["written"] = n
	n = 0
	for _, a := range g.Votes {
		if a != "" {
			n++
		}
	}
	d["voted"] = n
	needed := 0
	for _, solved := range g.Correct {
		if !solved {
			needed++
		}
	}
	d["votersNeeded"] = needed
	player := ctx.Role == "player" && ctx.Team >= 0 && ctx.Team < len(g.Entries)
	if player {
		d["ownText"] = g.Entries[ctx.Team]
		d["selection"] = g.Votes[ctx.Team]
		d["solved"] = g.Correct[ctx.Team]
	}
	options := []game.View{}
	for _, o := range g.Choices {
		item := game.View{"id": o.ID, "text": o.Text}
		if player {
			item["own"] = slices.Contains(o.Authors, ctx.Team)
		}
		if done || slices.Contains(g.Revealed, o.ID) {
			voters := []int{}
			for i, id := range g.Votes {
				if id == o.ID {
					voters = append(voters, i)
				}
			}
			item["voters"] = voters
			item["authors"] = o.Authors
			item["truth"] = o.True
			if o.True && g.Question.AnswerTranslation != "" && g.Question.AnswerTranslation != o.Text {
				item["text"] = o.Text + quiz.TranslationBreak + g.Question.AnswerTranslation
			}
		}
		options = append(options, item)
	}
	d["choices"] = options
	if done {
		d["points"], _ = g.Points()
		d["correct"] = g.Correct
		d["explanation"] = g.Question.Explanation
	}
	return v
}
func (g *Game) Analytics(p []int) game.View {
	return game.View{"questionId": g.QuestionID, "points": p, "correct": g.Correct}
}
