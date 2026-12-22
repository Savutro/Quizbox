package sync

import (
	"encoding/json"
	"quizbox/internal/game"
	"slices"
	"testing"
)

func TestRosterRotationAndPrivacy(t *testing.T) {
	g := fresh()
	host := game.Context{Viewer: game.Viewer{Role: "host"}, Teams: []string{"A", "B"}}
	apply := func(ctx game.Context, c command) {
		t.Helper()
		raw, _ := json.Marshal(c)
		c.Raw = raw
		if err := g.Apply(ctx, c.Command); err != nil {
			t.Fatal(c.Action, err)
		}
	}
	if g.Apply(host, game.Command{Action: "lock-roster"}) == nil {
		t.Fatal("empty roster")
	}
	for i, id := range []string{"a", "b", "c", "d", "e"} {
		p := host
		p.Role = "player"
		p.Device = id
		p.Team = i % 2
		apply(p, command{Command: game.Command{Action: "register"}, Name: id})
		if i == 1 && g.Apply(host, game.Command{Action: "lock-roster"}) == nil {
			t.Fatal("solo teams")
		}
	}
	apply(host, command{Command: game.Command{Action: "lock-roster"}})
	apply(host, command{Command: game.Command{Action: "prepare", Question: game.Question{ID: "q", MaxPoints: 300, MaxParticipants: 4, TimeLimitSeconds: 5}}})
	apply(host, command{Command: game.Command{Action: "start"}, TimeLimitSeconds: 5})
	if len(g.Rotation.Active[0]) != 2 || len(g.Rotation.Active[1]) != 2 {
		t.Fatal(g.Rotation)
	}
	for device, id := range g.Devices {
		p := host
		p.Device = device
		p.Role = "player"
		if device == "b" || device == "d" {
			p.Team = 1
		}
		if g.Rotation.Has(p.Team, id) {
			apply(p, command{Command: game.Command{Action: "vote", RoundID: g.ID}, SelectedParticipantID: g.Rotation.Active[p.Team][0]})
		} else if g.Apply(p, game.Command{Action: "vote", RoundID: g.ID}) == nil {
			t.Fatal("bench voted")
		}
	}
	other := g.CloneModule().(*Game)
	other.Rotation.Turns["x"] = 9
	delete(other.Votes, g.Devices["b"])
	if len(g.Votes) != 4 || g.Rotation.Turns["x"] != 0 {
		t.Fatal("clone mutated state")
	}
	if g.Snapshot(host)["round"].(game.View)["results"] != nil {
		t.Fatal("early reveal")
	}
	g.Expire(g.Deadline)
	p, err := g.Points()
	if err != nil || !slices.Equal(p, []int{300, 300}) {
		t.Fatal(p, err)
	}
}
func TestPairScores(t *testing.T) {
	for _, tc := range []struct {
		votes []string
		want  int
	}{{[]string{"a", "a", "b"}, 100}, {[]string{"a", "a", "b", "b"}, 100}, {[]string{"a", "a", "", ""}, 50}, {[]string{"a", "a", "a", "b"}, 150}} {
		g := fresh()
		g.Question.MaxPoints = 300
		g.Votes = map[string]string{}
		names := []string{"a", "b", "c", "d"}[:len(tc.votes)]
		g.Rotation.Active = [][]string{names}
		for i, v := range tc.votes {
			g.Votes[names[i]] = v
		}
		_, p := g.results()
		if p[0] != tc.want {
			t.Fatal(p)
		}
	}
}
