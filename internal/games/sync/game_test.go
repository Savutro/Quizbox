package sync

import (
	"encoding/json"
	"quizbox/internal/game"
	"slices"
	"strconv"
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
		if i == 0 && g.Apply(host, game.Command{Action: "lock-roster"}) == nil {
			t.Fatal("only one player")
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
	}{{[]string{"a", "a", "b"}, 0}, {[]string{"a", "a", "b", "b"}, 33}, {[]string{"a", "a", "", ""}, 0}, {[]string{"a", "a", "a", "b"}, 100}} {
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

func TestRoomVoting(t *testing.T) {
	for _, tc := range []struct {
		choices []string
		want    []int
	}{
		{[]string{"A", "A"}, []int{300, 300}},
		{[]string{"A", "B"}, []int{0, 0}},
		{[]string{"A", ""}, []int{0, 0}},
		{[]string{"A", "B", "A", "B", ""}, []int{300, 300, 300, 300, 0}},
		{[]string{"A", "B", "A", "B", "B"}, []int{0, 300, 0, 300, 300}},
	} {
		g := fresh()
		g.Phase = "results"
		g.Question.MaxPoints = 300
		g.Votes = map[string]string{}
		for i, v := range tc.choices {
			id := string(rune('A' + i))
			g.Rotation.Active = append(g.Rotation.Active, []string{id})
			if v != "" {
				g.Votes[id] = v
			}
		}
		p, err := g.Points()
		if err != nil || !slices.Equal(p, tc.want) {
			t.Fatalf("%v: got %v, %v", tc.choices, p, err)
		}
	}
}

func TestRoomRepresentatives(t *testing.T) {
	g := fresh()
	host := game.Context{Viewer: game.Viewer{Role: "host"}, Teams: []string{"Solo", "Pair", "Crowd"}}
	for i := 0; i < 50; i++ {
		team := min(i, 2)
		if i == 2 {
			team = 1
		}
		id := strconv.Itoa(i)
		g.Members = append(g.Members, Member{id, id, teamID(team), false})
		g.Devices[id] = id
	}
	apply := func(c game.Command) {
		t.Helper()
		if err := g.Apply(host, c); err != nil {
			t.Fatal(c.Action, err)
		}
	}
	apply(game.Command{Action: "lock-roster"})
	if g.Snapshot(host)["votingMode"] != "room" {
		t.Fatal("wrong mode")
	}
	var prev string
	for _, q := range []string{"one", "two"} {
		apply(game.Command{Action: "prepare", Question: game.Question{ID: q, TimeLimitSeconds: 8, MaxParticipants: 4, MaxPoints: 300}})
		if g.Question.TimeLimitSeconds != 15 {
			t.Fatal("room timer")
		}
		for _, a := range g.Rotation.Active {
			if len(a) != 1 {
				t.Fatal("voters", a)
			}
		}
		active := g.Rotation.Active[1][0]
		if active == prev {
			t.Fatal("missing rotation")
		}
		prev = active
		inactive := "1"
		if active == "1" {
			inactive = "2"
		}
		apply(game.Command{Action: "start", Raw: json.RawMessage(`{"timeLimitSeconds":9}`)})
		if g.Deadline != 9000 {
			t.Fatal("timer override")
		}
		voter := host
		voter.Role = "player"
		vote := func(team int, device, choice string) error {
			voter.Team = team
			voter.Device = device
			return g.player(voter, command{Command: game.Command{Action: "vote", RoundID: g.ID}, SelectedParticipantID: choice})
		}
		if vote(1, inactive, "0") == nil || vote(0, "0", "bogus") == nil || vote(1, "0", "0") == nil {
			t.Fatal("invalid vote")
		}
		if vote(0, "0", "0") != nil || vote(0, "0", inactive) != nil || vote(1, active, inactive) != nil {
			t.Fatal("valid vote failed")
		}
		if g.Snapshot(voter)["round"].(game.View)["ownSelectionId"] != inactive {
			t.Fatal("selection lost")
		}
		for _, k := range []string{"voteCounts", "results", "favouriteIds", "ownSelectionId"} {
			if g.Snapshot(host)["round"].(game.View)[k] != nil {
				t.Fatal("leak", k)
			}
		}
		g.Expire(g.Deadline)
		if vote(0, "0", "0") == nil {
			t.Fatal("late vote")
		}
		r := g.Snapshot(host)["round"].(game.View)
		if !slices.Equal(r["favouriteIds"].([]string), []string{inactive}) || r["voteCounts"].(map[string]int)[inactive] != 2 {
			t.Fatal(r)
		}
		if p, err := g.Points(); err != nil || !slices.Equal(p, []int{300, 300, 0}) {
			t.Fatal(p, err)
		}
		apply(game.Command{Action: "confirm-distribution"})
		apply(game.Command{Action: "close"})
	}
}
