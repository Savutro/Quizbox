package jeopardy

import (
	"regexp"
	"slices"

	"quizbox/internal/game"
)

type Buzz struct {
	Index    int    `json:"teamIndex"`
	Name     string `json:"teamName"`
	Position int    `json:"position"`
	Response int64  `json:"responseMs"`
}

type Game struct {
	Rotation       game.Rotation
	ID, QuestionID string
	Open           bool
	Started        int64
	Buzzes         []Buzz
}

func Definition() game.Definition {
	return game.Definition{Validate: validateConfig, Label: "Jeopardy", ID: "jeopardy", Channel: "buzzer", Logo: "Logo_Jeopardy.webp", New: func() game.Module { return &Game{} }}
}

func (g *Game) Expire(int64) bool { return false }

func (g *Game) Points() ([]int, error) { return nil, game.Invalid }

var tile = regexp.MustCompile(`^[0-9]+:[0-9]+$`)

func (g *Game) Apply(ctx game.Context, c game.Command) error {
	if ctx.Role == "player" {
		if !g.Rotation.Has(ctx.Team, ctx.Device) || !g.Open || g.ID != c.RoundID || c.TeamsRevision != ctx.Revision || ctx.Team != c.TeamIndex || ctx.Team < 0 || ctx.Team >= len(ctx.Teams) {
			return game.Stale
		}
		for _, b := range g.Buzzes {
			if b.Index == ctx.Team {
				return game.Stale
			}
		}
		g.Buzzes = append(g.Buzzes, Buzz{ctx.Team, ctx.Teams[ctx.Team], len(g.Buzzes) + 1, ctx.Now - g.Started})
		return nil
	}
	switch c.Action {
	case "open", "reset":
		if !tile.MatchString(c.QuestionID) || len(ctx.Teams) == 0 {
			return game.Invalid
		}
		if g.QuestionID != c.QuestionID || g.Rotation.Active == nil {
			g.Rotation.Pick(ctx.Groups, 0)
		}
		*g = Game{Rotation: g.Rotation, ID: game.ID(), QuestionID: c.QuestionID, Open: true, Started: ctx.Now}
	case "close":
		g.Open = false
	case "remove":
		if !g.Open || c.QuestionID != g.QuestionID {
			return game.Invalid
		}
		g.Buzzes = slices.DeleteFunc(g.Buzzes, func(b Buzz) bool { return b.Index == c.TeamIndex })
		for i := range g.Buzzes {
			g.Buzzes[i].Position = i + 1
		}
	default:
		return game.Invalid
	}
	return nil
}

func (g *Game) Snapshot(ctx game.Context) game.View {
	var active any
	if len(g.Buzzes) > 0 {
		active = g.Buzzes[0].Index
	}
	v := game.View{"teams": ctx.Teams, "teamsRevision": ctx.Revision, "round": game.View{"id": g.ID, "open": g.Open, "questionId": g.QuestionID, "buzzes": append([]Buzz{}, g.Buzzes...), "activeTeamIndex": active}}
	if g.Open {
		g.Rotation.Describe(ctx, v)
	}
	return v
}

func (g *Game) Answer(team int, question, category string, points int) game.View {
	if !g.Open || g.QuestionID != question || len(g.Buzzes) == 0 || g.Buzzes[0].Index != team {
		return nil
	}
	b := g.Buzzes[0]
	g.Buzzes = g.Buzzes[1:]
	for i := range g.Buzzes {
		g.Buzzes[i].Position = i + 1
	}
	return game.View{"id": game.ID(), "type": "jeopardy-answer", "teamIndex": team, "questionId": question, "category": category, "points": points, "correct": points > 0, "value": max(points, -points), "responseMs": b.Response, "buzzPosition": b.Position}
}

func (*Game) Due(int64) bool    { return false }
func (g Game) LocksTeams() bool { return g.Open }
