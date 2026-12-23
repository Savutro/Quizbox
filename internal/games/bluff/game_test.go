package bluff

import (
	"encoding/json"
	"quizbox/internal/game"
	"slices"
	"strings"
	"testing"
)

func TestAnonymousRound(t *testing.T) {
	var g Game
	ctx := game.Context{Viewer: game.Viewer{Role: "host"}, Teams: []string{"A", "B", "C", "D"}, Groups: [][]string{{"a"}, {"b"}, {"c"}, {"d"}}}
	q := game.Question{ID: "one", Prompt: "?", Answer: "Answer X", Decoys: []string{"One", "Two", "Three"}, TimeLimitSeconds: 60, Settings: game.Settings{VoteSeconds: 25, CorrectPoints: 300, GuessPoints: 150, FoolCap: 150}}
	if err := g.Apply(ctx, game.Command{Action: "start", Question: q}); err != nil {
		t.Fatal(err)
	}
	for i, text := range []string{"answer x", "same", " SAME ", "fake"} {
		p := ctx
		p.Role = "player"
		p.Team = i
		p.Device = ctx.Groups[i][0]
		data, _ := json.Marshal(game.View{"text": text})
		if err := g.Apply(p, game.Command{Action: "write", TeamIndex: i, RoundID: g.ID, Raw: data}); err != nil {
			t.Fatal(err)
		}
	}
	if !g.Expire(60000) || g.Expire(60001) {
		t.Fatal("timer")
	}
	raw, _ := json.Marshal(g.Snapshot(game.Context{}))
	if strings.Contains(string(raw), "fake") || strings.Contains(string(raw), "Answer X") {
		t.Fatal("leaked answer")
	}
	if err := g.Apply(ctx, game.Command{Action: "publish", RoundID: g.ID}); err != nil {
		t.Fatal(err)
	}
	raw, _ = json.Marshal(g.Snapshot(game.Context{}))
	if strings.Contains(string(raw), "truth") || strings.Contains(string(raw), "authors") || len(g.Choices) != 4 {
		t.Fatal(string(raw))
	}
	var real, shared string
	for _, o := range g.Choices {
		if o.True {
			real = o.ID
		}
		if len(o.Authors) == 2 {
			shared = o.ID
		}
	}
	vote := func(i int, id string) error {
		p := ctx
		p.Role = "player"
		p.Team = i
		p.Device = ctx.Groups[i][0]
		data, _ := json.Marshal(game.View{"choiceId": id})
		return g.Apply(p, game.Command{Action: "vote", TeamIndex: i, RoundID: g.ID, Raw: data})
	}
	if vote(0, real) == nil || vote(1, shared) == nil || vote(1, real) != nil || vote(3, shared) != nil {
		t.Fatal("invalid ballot handling")
	}
	g.Expire(g.Deadline)
	for range g.Choices {
		if err := g.Apply(ctx, game.Command{Action: "reveal", RoundID: g.ID}); err != nil {
			t.Fatal(err)
		}
	}
	points, err := g.Points()
	if err != nil || !slices.Equal(points, []int{300, 225, 75, 0}) {
		t.Fatal(points, err)
	}
}

func TestAllTeamsKnowAnswer(t *testing.T) {
	g := Game{
		Round:   game.Round{ID: "round", Phase: "review", Question: game.Question{Answer: "Real", AnswerTranslation: "Vrai", Settings: game.Settings{CorrectPoints: 300}}},
		Entries: []string{" REAL ", "vrai"}, Votes: make([]string, 2), Correct: make([]bool, 2),
	}
	if err := g.Apply(game.Context{Viewer: game.Viewer{Role: "host"}}, game.Command{Action: "publish", RoundID: g.ID}); err != nil {
		t.Fatal(err)
	}
	p, err := g.Points()
	if err != nil || !slices.Equal(p, []int{300, 300}) {
		t.Fatal(g.Phase, p, err)
	}
}

func TestProportionalBluff(t *testing.T) {
	g := Game{Round: game.Round{Phase: "results", Question: game.Question{Settings: game.Settings{CorrectPoints: 300, GuessPoints: 150, FoolCap: 150}}}, Choices: []Choice{{ID: "truth", True: true}, {ID: "fake", Authors: []int{0}}}}
	for _, votes := range [][]string{{"truth", "fake", ""}, {"truth", "fake", "fake", "truth", ""}} {
		g.Votes = votes
		g.Correct = make([]bool, len(votes))
		if p, err := g.Points(); err != nil || p[0] != 225 {
			t.Fatal(p, err)
		}
	}
}
