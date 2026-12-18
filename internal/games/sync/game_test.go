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
