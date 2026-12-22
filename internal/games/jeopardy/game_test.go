package jeopardy

import (
	"testing"

	"quizbox/internal/game"
)

func TestBuzzerQueueAndReset(t *testing.T) {
	g := &Game{}
	host := game.Context{Viewer: game.Viewer{Role: "host"}, Groups: [][]string{{"a"}, {"b"}}, Teams: []string{"Rot", "Blau"}, Revision: "one", Now: 1000}
	if err := g.Apply(host, game.Command{Action: "open", QuestionID: "0:1"}); err != nil {
		t.Fatal(err)
	}
	buzz := func(team int, round string, now int64) error {
		player := host
		player.Device = []string{"a", "b"}[team]
		player.Role, player.Team, player.Now = "player", team, now
		return g.Apply(player, game.Command{RoundID: round, TeamsRevision: host.Revision, TeamIndex: team})
	}
	round := g.ID
	if err := buzz(1, round, 1050); err != nil {
		t.Fatal(err)
	}
	if buzz(1, round, 1060) != game.Stale {
		t.Fatal("same team buzzed twice")
	}
	if err := buzz(0, round, 1100); err != nil {
		t.Fatal(err)
	}
	if g.Buzzes[0].Response != 50 || g.Buzzes[1].Position != 2 {
		t.Fatalf("unexpected order or timing: %v", g.Buzzes)
	}
	if err := g.Apply(host, game.Command{Action: "remove", QuestionID: "0:1", TeamIndex: 1}); err != nil {
		t.Fatal(err)
	}
	if len(g.Buzzes) != 1 || g.Buzzes[0].Index != 0 || g.Buzzes[0].Position != 1 {
		t.Fatal(g.Buzzes)
	}
	if err := g.Apply(host, game.Command{Action: "reset", QuestionID: "0:1"}); err != nil {
		t.Fatal(err)
	}
	if buzz(1, round, 1200) != game.Stale || len(g.Buzzes) != 0 {
		t.Fatal("delayed buzz entered new round")
	}
}
