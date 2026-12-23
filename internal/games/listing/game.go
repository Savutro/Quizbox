package listing

import (
	"fmt"
	"math"
	"slices"
	"strings"
	"unicode/utf8"

	"quizbox/internal/game"
)

type Game struct {
	game.Round
	Drafts     [][]string
	Decisions  map[string]int
	ReviewTeam int
}

func Definition() game.Definition {
	return game.Definition{Timed: true, Validate: validateConfig, Label: "List It", ID: "listing", Channel: "listing", Logo: "Logo_List_It.svg", New: func() game.Module { return &Game{} }}
}

func (g *Game) Expire(now int64) bool {
	if g.Phase != "active" || now < g.Deadline {
		return false
	}
	g.Phase = "results"
	for i, d := range g.Drafts {
		if len(d) > 0 {
			g.ReviewTeam = i
			g.Phase = "review"
			break
		}
	}
	return true
}

func (g *Game) submit(ctx game.Context, c command) error {
	if !g.Rotation.Has(ctx.Team, ctx.Device) || !g.Active(ctx, c.Command) {
		return game.Stale
	}
	seen := map[string]bool{}
	items := []string{}
	for _, s := range c.Items {
		s = strings.Join(strings.Fields(s), " ")
		key := strings.ToLower(s)
		if utf8.RuneCountInString(s) > 100 {
			return game.Invalid
		}
		if s != "" && !seen[key] {
			items = append(items, s)
			seen[key] = true
		}
	}
	g.Drafts[ctx.Team] = items
	return nil
}

func itemID(i, j int) string { return fmt.Sprintf("t%d-i%d", i, j) }

type command struct {
	game.Command
	Items       []string
	ItemID      string
	CountImpact int
}

func (g *Game) Apply(ctx game.Context, base game.Command) error {
	c := command{Command: base, CountImpact: 2}
	if err := base.Fields(&c); err != nil {
		return err
	}
	c.Command = base

	if ctx.Role == "player" {
		return g.submit(ctx, c)
	}
	switch c.Action {
	case "start":
		if err := g.Start(ctx, c.Question); err != nil {
			return err
		}
		g.Rotation.Pick(ctx.Groups, 0)
		g.Decisions = map[string]int{}
		g.Drafts = make([][]string, len(ctx.Teams))
		for i := range g.Drafts {
			g.Drafts[i] = []string{}
		}
	case "lock":
		if !g.Expire(g.Deadline) {
			return game.Invalid
		}
	case "review-team":
		if g.Phase != "review" || c.TeamIndex < 0 || c.TeamIndex >= len(g.Drafts) || len(g.Drafts[c.TeamIndex]) == 0 {
			return game.Invalid
		}
		g.ReviewTeam = c.TeamIndex
	case "decide":
		if g.Phase != "review" || c.CountImpact < -1 || c.CountImpact > 1 {
			return game.Invalid
		}
		for i, d := range g.Drafts {
			for j := range d {
				if c.ItemID == itemID(i, j) {
					g.Decisions[c.ItemID] = c.CountImpact
					return nil
				}
			}
		}
		return game.Invalid
	case "finish-review":
		if g.Phase != "review" || len(g.Decisions) != g.total() {
			return game.Invalid
		}
		g.Phase = "results"
	default:
		return g.Control(c.Command, g.Phase == "results")
	}
	return nil
}

func (g *Game) total() int {
	n := 0
	for _, d := range g.Drafts {
		n += len(d)
	}
	return n
}

func (g *Game) count(i int) int {
	n := 0
	for j := range g.Drafts[i] {
		n += g.Decisions[itemID(i, j)]
	}
	return n
}

func (g *Game) maximum() float64 {
	maximum := g.Question.MaxPoints
	if maximum == 0 {
		maximum = 300
	}
	return float64(maximum)
}
func (g *Game) placement(higher, tied int) float64 {
	maximum := g.maximum() / 4
	n := len(g.Drafts) - 1
	if n == 0 {
		return maximum
	}
	return maximum * float64(2*(n-higher)-tied+1) / float64(2*n)
}
func (g *Game) rank(i int) (int, int) {
	n := g.count(i)
	higher, tied, best := 0, 0, n
	for j := range g.Drafts {
		v := g.count(j)
		best = max(best, v)
		if v > n {
			higher++
		} else if v == n {
			tied++
		}
	}
	if n <= 0 {
		return higher + 1, 0
	}
	performance := 0.75 * g.maximum() * float64(n) / float64(best)
	return higher + 1, int(math.Round(performance + g.placement(higher, tied)))
}

func (g *Game) Points() ([]int, error) {
	if g.Phase != "results" {
		return nil, game.Invalid
	}
	p := make([]int, len(g.Drafts))
	for i := range p {
		_, p[i] = g.rank(i)
	}
	return p, nil
}

func (g *Game) review(host bool) game.View {
	teams, items := []game.View{}, []game.View{}
	r := game.View{"teamIndex": g.ReviewTeam, "total": g.total(), "decidedCount": len(g.Decisions)}
	for i, d := range g.Drafts {
		if len(d) == 0 {
			continue
		}
		decided := 0
		for j, text := range d {
			id := itemID(i, j)
			it := game.View{"text": text, "decision": nil}
			if v, ok := g.Decisions[id]; ok {
				decided++
				it["decision"] = v
			}
			if host {
				it["itemId"] = id
			}
			if i == g.ReviewTeam {
				items = append(items, it)
			}
		}
		if i == g.ReviewTeam {
			r["teamPosition"] = len(teams)
			r["teamDecidedCount"] = decided
			r["teamItemCount"] = len(d)
			r["teamValidCount"] = g.count(i)
		}
		teams = append(teams, game.View{"teamIndex": i, "itemCount": len(d), "decidedCount": decided, "validCount": g.count(i)})
	}
	r["teams"] = teams
	r["items"] = items
	r["teamTotal"] = len(teams)
	return r
}

func (g *Game) results(host bool) []game.View {
	results := []game.View{}
	for i, d := range g.Drafts {
		items := []game.View{}
		for j, text := range d {
			id := itemID(i, j)
			impact := g.Decisions[id]
			it := game.View{"text": text, "status": []string{"penalized", "rejected", "counted"}[impact+1]}
			if host {
				it["itemId"] = id
				it["accepted"] = impact == 1
			}
			items = append(items, it)
		}
		place, points := g.rank(i)
		results = append(results, game.View{"place": place, "teamIndex": i, "acceptedCount": g.count(i), "points": points, "items": items})
	}
	slices.SortStableFunc(results, func(a, b game.View) int { return a["place"].(int) - b["place"].(int) })
	return results
}

func (g *Game) Snapshot(ctx game.Context) game.View {
	v, d := g.View(ctx)
	if g.ID != "" {
		g.Rotation.Describe(ctx, v)
	}
	if g.ID == "" {
		return v
	}
	host := ctx.Role == "host"
	submitted := make([]bool, len(g.Drafts))
	p := make([]int, len(g.Drafts))
	n := 0
	for i := range p {
		p[i] = int(math.Round(g.placement(i, 1)))
		if g.Phase != "active" {
			submitted[i] = true
			n++
		}
	}
	d["placementPoints"] = p
	d["submitted"] = submitted
	d["submittedCount"] = n
	if host {
		d["drafts"] = g.Drafts
		d["decisions"] = g.Decisions
	}
	if ctx.Role == "player" && ctx.Team >= 0 && ctx.Team < len(g.Drafts) {
		d["teamItems"] = g.Drafts[ctx.Team]
		d["teamSubmitted"] = submitted[ctx.Team]
	}
	if g.Phase == "review" && ctx.Role != "player" {
		d["review"] = g.review(host)
	}
	if g.Phase == "results" || g.Phase == "distributed" {
		d["results"] = g.results(host)
		d["resultView"] = game.View{"mode": "ranking", "teamPosition": 0}
	}
	return v
}

func (g *Game) Analytics(points []int) game.View {
	teams := make([]game.View, len(points))
	for i, p := range points {
		counts := [3]int{}
		for j := range g.Drafts[i] {
			counts[g.Decisions[itemID(i, j)]+1]++
		}
		place, _ := g.rank(i)
		teams[i] = game.View{"teamIndex": i, "place": place, "points": p, "accepted": counts[2], "rejected": counts[1], "penalized": counts[0], "duplicate": 0}
	}
	return game.View{"questionId": g.QuestionID, "title": g.Question.Title, "teams": teams}
}
