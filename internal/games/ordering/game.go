package ordering

import (
	"math/rand/v2"
	"slices"

	"quizbox/internal/game"
)

type Item struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

type Game struct {
	game.Round
	Correct, Shuffled []Item
	Orders            [][]string
	Revealed          []int
	ShowPoints        bool
	Submitted         []bool
}

func Definition() game.Definition {
	return game.Definition{Timed: true, Validate: validateConfig, Label: "Order Up", ID: "ordering", Channel: "ordering", Logo: "Logo_Order_Up.svg", New: func() game.Module { return &Game{} }}
}

func (g *Game) Expire(now int64) bool {
	if g.Phase != "active" || now < g.Deadline {
		return false
	}
	g.Phase = "locked"
	return true
}

type command struct {
	game.Command
	Order []string
	Slot  int
}

func (g *Game) Apply(ctx game.Context, base game.Command) error {
	c := command{Command: base, Slot: -1}
	if err := base.Fields(&c); err != nil {
		return err
	}
	c.Command = base

	if ctx.Role == "player" {
		if !g.Rotation.Has(ctx.Team, ctx.Device) || !g.Active(ctx, c.Command) {
			return game.Stale
		}
		if len(c.Order) != len(g.Correct) {
			return game.Invalid
		}
		for _, it := range g.Correct {
			if !slices.Contains(c.Order, it.ID) {
				return game.Invalid
			}
		}
		g.Submitted[ctx.Team] = true
		g.Orders[ctx.Team] = c.Order
		return nil
	}
	switch c.Action {
	case "start":
		if len(c.Question.Items) < 2 || len(c.Question.Items) > 200 {
			return game.Invalid
		}
		if err := g.Start(ctx, c.Question); err != nil {
			return err
		}
		g.Rotation.Pick(ctx.Groups, 0)
		*g = Game{Round: g.Round, Revealed: []int{}, Submitted: make([]bool, len(ctx.Teams))}
		for _, text := range c.Question.Items {
			g.Correct = append(g.Correct, Item{game.ID(), text})
		}
		g.Shuffled = slices.Clone(g.Correct)
		rand.Shuffle(len(g.Shuffled), func(i, j int) { g.Shuffled[i], g.Shuffled[j] = g.Shuffled[j], g.Shuffled[i] })
		if slices.Equal(g.Shuffled, g.Correct) {
			g.Shuffled = append(g.Shuffled[1:], g.Shuffled[0])
		}
		var order []string
		for _, it := range g.Shuffled {
			order = append(order, it.ID)
		}
		for range ctx.Teams {
			g.Orders = append(g.Orders, slices.Clone(order))
		}
	case "lock":
		if !g.Expire(g.Deadline) {
			return game.Invalid
		}
	case "reveal":
		if g.Phase != "locked" || c.Slot < 0 || c.Slot >= len(g.Correct) {
			return game.Invalid
		}
		if !slices.Contains(g.Revealed, c.Slot) {
			g.Revealed = append(g.Revealed, c.Slot)
			slices.Sort(g.Revealed)
		}
	case "reveal-points":
		if g.Phase != "locked" || len(g.Revealed) != len(g.Correct) {
			return game.Invalid
		}
		g.ShowPoints = true
	default:
		return g.Control(c.Command, g.ShowPoints)
	}
	return nil
}

func (g *Game) scores() ([][]int, []int, []int) {
	pos := map[string]int{}
	for i, it := range g.Correct {
		pos[it.ID] = i
	}
	rows := make([][]int, len(g.Orders))
	totals := make([]int, len(g.Orders))
	units := make([]int, len(g.Orders))
	total := len(g.Correct)
	if g.Question.ScoringMode != "exact" {
		total = total * (total - 1) / 2
	}
	for team, order := range g.Orders {
		for i, id := range order {
			n := 0
			if g.Question.ScoringMode == "exact" {
				if pos[id] == i {
					n++
				}
			} else {
				for _, later := range order[i+1:] {
					if pos[id] < pos[later] {
						n++
					}
				}
			}
			if g.Submitted[team] {
				units[team] += n
			}
			next := (units[team]*units[team]*g.Question.MaxPoints + total*total/2) / (total * total)
			rows[team] = append(rows[team], next-totals[team])
			totals[team] = next
		}
	}
	return rows, totals, units
}

func (g *Game) Points() ([]int, error) {
	if !g.ShowPoints || g.Phase != "locked" {
		return nil, game.Invalid
	}
	_, points, _ := g.scores()
	return points, nil
}

func (g *Game) Snapshot(ctx game.Context) game.View {
	v, d := g.View(ctx)
	if g.ID != "" {
		g.Rotation.Describe(ctx, v)
	}
	if g.ID == "" {
		return v
	}
	d["scoringMode"] = g.Question.ScoringMode
	d["maxPoints"] = g.Question.MaxPoints
	d["shuffledItems"] = g.Shuffled
	d["revealed"] = g.Revealed
	d["pointsRevealed"] = g.ShowPoints
	if ctx.Role == "host" {
		d["correctItems"] = g.Correct
		d["teamOrders"] = g.Orders
	}
	if ctx.Role == "player" && ctx.Team >= 0 && ctx.Team < len(g.Orders) {
		d["teamOrder"] = g.Orders[ctx.Team]
	}
	if ctx.Role == "display" && g.Phase != "active" {
		items := make([]any, len(g.Correct))
		for _, slot := range g.Revealed {
			items[slot] = g.Correct[slot]
		}
		d["revealedItems"] = items
		d["teamOrders"] = g.Orders
	}
	if g.ShowPoints && ctx.Role != "player" {
		d["rowPoints"], d["roundPoints"], _ = g.scores()
	}
	return v
}

func (g *Game) Analytics(points []int) game.View {
	total := len(g.Correct)
	if g.Question.ScoringMode != "exact" {
		total = total * (total - 1) / 2
	}
	teams := make([]game.View, len(points))
	_, _, counts := g.scores()
	for i, p := range points {
		units := counts[i]
		teams[i] = game.View{"teamIndex": i, "points": p, "correctUnits": units, "accuracy": float64(units) / float64(max(1, total))}
	}
	return game.View{"questionId": g.QuestionID, "title": g.Question.Title, "totalUnits": total, "teams": teams}
}
