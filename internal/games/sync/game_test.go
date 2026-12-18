package sync

import (
	"encoding/json"
	"slices"
	"testing"

	"quizbox/internal/game"
)

func TestVotePrivacyAndScoring(t *testing.T) {
	fields := func(c command) []byte {
		raw, err := json.Marshal(c)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	g := fresh()
	host := game.Context{Viewer: game.Viewer{Role: "host"}, Teams: []string{"Rot", "Blau", "Grün"}, Revision: "one", Now: 100}
	apply := func(ctx game.Context, cmd game.Command) {
		t.Helper()
		if err := g.Apply(ctx, cmd); err != nil {
			t.Fatalf("%s: %v", cmd.Action, err)
		}
	}
	apply(host, game.Command{Action: "standard-distribution"})
	// Rot and Grün will share a result, while Blau votes separately.
	apply(host, game.Command{Action: "map-quiz-team", Raw: fields(command{SyncTeamID: g.Teams[0].ID, QuizTeamIndex: 2})})
	register := func(name string, team int) game.Context {
		t.Helper()
		player := host
		player.Role, player.Device = "player", name
		apply(player, game.Command{Action: "register", Raw: fields(command{Name: name, SyncTeamID: g.Teams[team].ID}), TeamsRevision: host.Revision})
		return player
	}
	anna, ben, clara := register("Anna", 0), register("Ben", 0), register("Clara", 1)
	apply(host, game.Command{Action: "lock-roster"})
	apply(host, game.Command{Action: "prepare", Question: game.Question{ID: "first", TimeLimitSeconds: 8, PointsPerSync: 150}})
	apply(host, game.Command{Action: "start", Raw: fields(command{TimeLimitSeconds: 8})})
	vote := func(name string) game.Command {
		return game.Command{Action: "vote", RoundID: g.ID, Raw: fields(command{SelectedParticipantID: g.Devices[name]})}
	}
	if g.Apply(clara, vote("Anna")) != game.Invalid {
		t.Fatal("cross-team vote accepted")
	}
	stale := vote("Anna")
	stale.RoundID = "old"
	if g.Apply(ben, stale) != game.Stale {
		t.Fatal("accepted a vote for a different round")
	}
	apply(anna, vote("Anna"))
	apply(ben, vote("Ben"))
	apply(ben, vote("Anna"))

	display := host
	display.Role = "display"
	for _, viewer := range []game.Context{host, display, anna, ben, clara} {
		round := g.Snapshot(viewer)["round"].(game.View)
		if round["submittedCount"] != 2 || round["results"] != nil || round["votes"] != nil {
			t.Fatalf("unexpected active round for %s: %v", viewer.Role, round)
		}
		if viewer.Device == ben.Device && round["ownSelectionId"] != g.Devices["Anna"] {
			t.Fatal("updated vote missing")
		}
		if viewer.Device == clara.Device && round["ownSelectionId"] != "" {
			t.Fatal("unsubmitted voter saw another vote")
		}
	}
	if _, err := g.Points(); err == nil {
		t.Fatal("awarded before time expired")
	}
	clara.Now = g.Deadline
	if g.Apply(clara, vote("Clara")) != game.Stale {
		t.Fatal("accepted a late vote")
	}
	if g.Expire(g.Deadline-1) || !g.Expire(g.Deadline) || g.Expire(g.Deadline+1) {
		t.Fatal("deadline must trigger exactly once")
	}
	got, err := g.Points()
	if err != nil || !slices.Equal(got, []int{150, 0, 150}) {
		t.Fatalf("scores %v, err %v", got, err)
	}
	apply(host, game.Command{Action: "confirm-distribution"})
	if _, err := g.Points(); err == nil {
		t.Fatal("awarded twice")
	}
}

func TestCloneDoesNotChangePublishedRound(t *testing.T) {
	g := fresh()
	g.Completed = []string{"q"}
	g.Members = []Member{{Name: "Anna"}}
	g.Devices["phone"] = "anna"
	g.Votes = map[string]string{"anna": "ben"}
	g.Teams = []Team{{Indices: []int{1}}}
	before, _ := json.Marshal(g)
	next := g.CloneModule().(*Game)
	next.Completed[0] = "changed"
	next.Members[0].Name = "changed"
	next.Devices["phone"] = "changed"
	next.Votes["anna"] = "changed"
	next.Teams[0].Indices[0] = 3
	after, _ := json.Marshal(g)
	if string(before) != string(after) {
		t.Fatal("clone changed published state")
	}
}

func TestManageRosterAndSeedPlayers(t *testing.T) {
	g := fresh()
	host := game.Context{Viewer: game.Viewer{Role: "host"}, Teams: []string{"Alpha"}, Revision: "v"}
	player := host
	player.Role = "player"
	player.Device = "phone"
	apply := func(ctx game.Context, action string, fields command, want error) {
		t.Helper()
		data, err := json.Marshal(fields)
		if err != nil {
			t.Fatal(err)
		}
		cmd := game.Command{Action: action, TeamsRevision: "v", Raw: data}
		if got := g.Apply(ctx, cmd); got != want {
			t.Fatalf("%s: %v", action, got)
		}
	}
	apply(host, "standard-distribution", command{}, nil)
	apply(player, "create", command{Name: "Bravo"}, nil)
	apply(player, "create", command{Name: "bravo"}, game.Invalid)
	team := g.Teams[1].ID
	apply(player, "register", command{Name: "Anna", SyncTeamID: team}, nil)
	apply(player, "rename", command{Name: "Charlie", SyncTeamID: team}, nil)
	apply(host, "delete-participant", command{ParticipantID: g.Devices["phone"]}, nil)
	if len(g.Devices) != 0 {
		t.Fatal("stale device")
	}
	apply(player, "register", command{Name: "Anna", SyncTeamID: team}, nil)
	apply(host, "delete-sync-team", command{SyncTeamID: team}, nil)
	if len(g.Devices) != 0 || len(g.Members) != 0 {
		t.Fatal("stale team member")
	}
	apply(host, "lock-roster", command{}, game.Invalid)
	apply(host, "seed-test-players", command{}, nil)
	apply(host, "lock-roster", command{}, nil)
	apply(host, "delete-sync-team", command{SyncTeamID: g.Teams[0].ID}, game.Invalid)
	apply(host, "unlock-roster", command{}, nil)
	apply(host, "lock-roster", command{}, nil)
	if err := g.Apply(host, game.Command{Action: "prepare", Question: game.Question{ID: "demo", TimeLimitSeconds: 3, PointsPerSync: 10}}); err != nil {
		t.Fatal(err)
	}
	apply(host, "start", command{TimeLimitSeconds: 3}, nil)
	apply(host, "vote-test-players", command{}, nil)
	g.Expire(g.Deadline)
	points, err := g.Points()
	if err != nil || !slices.Equal(points, []int{10}) {
		t.Fatal(points, err)
	}
	if event := g.Analytics(points); event["teams"].([]game.View)[0]["synced"] != true {
		t.Fatal(event)
	}
	apply(host, "unlock-roster", command{}, game.Invalid)
	apply(host, "reset-game", command{}, nil)
	if g.Locked || len(g.Members) != 0 {
		t.Fatal("reset failed")
	}
}
