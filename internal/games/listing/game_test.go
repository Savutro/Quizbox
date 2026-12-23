package listing

import (
	"slices"
	"testing"

	"quizbox/internal/game"
)

func TestTieAndPenalty(t *testing.T) {
	g := Game{Round: game.Round{Phase: "results"}, Drafts: [][]string{{"A"}, {"B"}, {"C"}}, Decisions: map[string]int{"t0-i0": 1, "t1-i0": 1, "t2-i0": -1}}
	got, err := g.Points()
	if err != nil || !slices.Equal(got, []int{281, 281, 0}) {
		t.Fatal(got)
	}
}

func TestSubmissionLifecycle(t *testing.T) {
	g := Game{}
	ctx := game.Context{Viewer: game.Viewer{Role: "host"}, Groups: [][]string{{"device"}, {}}, Teams: []string{"A", "B"}, Revision: "a"}
	apply := func(cmd game.Command) {
		t.Helper()
		if err := g.Apply(ctx, cmd); err != nil {
			t.Fatal(cmd.Action, err)
		}
	}
	apply(game.Command{Action: "start", Question: game.Question{ID: "rainbow", TimeLimitSeconds: 20}})
	ctx.Role = "player"
	ctx.Device = "device"
	input := game.Command{RoundID: g.ID, TeamsRevision: "a", Raw: []byte(`{"items":[" Red ","red","  light   blue  "," "]}`)}
	apply(input)
	if !slices.Equal(g.Drafts[0], []string{"Red", "light blue"}) {
		t.Fatal(g.Drafts)
	}
	ctx.Team = 1
	view := g.Snapshot(ctx)["round"].(game.View)
	if view["drafts"] != nil || len(view["teamItems"].([]string)) != 0 {
		t.Fatal("private drafts exposed")
	}
	if g.Apply(ctx, input) != game.Stale {
		t.Fatal("accepted another team's submission")
	}
	ctx.Role = "host"
	apply(game.Command{Action: "lock"})
	if g.Apply(ctx, game.Command{Action: "finish-review"}) == nil {
		t.Fatal("incomplete review")
	}
	apply(game.Command{Action: "review-team", TeamIndex: 0})
	apply(game.Command{Action: "decide", Raw: []byte(`{"itemId":"t0-i0","countImpact":1}`)})
	apply(game.Command{Action: "decide", Raw: []byte(`{"itemId":"t0-i1","countImpact":0}`)})
	apply(game.Command{Action: "finish-review"})
	points, err := g.Points()
	if err != nil || !slices.Equal(points, []int{300, 0}) {
		t.Fatal(points, err)
	}
	if g.Analytics(points)["teams"].([]game.View)[0]["accepted"] != 1 {
		t.Fatal("missing analytics")
	}
	if g.Snapshot(ctx)["round"].(game.View)["results"] == nil {
		t.Fatal("missing results")
	}
	apply(game.Command{Action: "confirm-distribution"})
	apply(game.Command{Action: "close"})
}

func TestCloseSecond(t *testing.T) {
	g := Game{Round: game.Round{Phase: "results"}, Drafts: [][]string{make([]string, 5), make([]string, 4)}, Decisions: map[string]int{}}
	for i, list := range g.Drafts {
		for j := range list {
			g.Decisions[itemID(i, j)] = 1
		}
	}
	if p, err := g.Points(); err != nil || !slices.Equal(p, []int{300, 180}) {
		t.Fatal(p, err)
	}
}
