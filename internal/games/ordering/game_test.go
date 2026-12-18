package ordering

import (
	"encoding/json"
	"quizbox/internal/game"
	"strings"
	"testing"
)

func TestPoints(t *testing.T) {
	for mode, want := range map[string]int{"exact": 50, "relative": 100} {
		g := Game{}
		host := game.Context{Viewer: game.Viewer{Role: "host"}, Teams: []string{"A"}}
		if err := g.Apply(host, game.Command{Action: "start", Question: game.Question{ID: "q", Items: []string{"A", "B", "C"}, ScoringMode: mode, PointsPerCorrect: 50, TimeLimitSeconds: 30}}); err != nil {
			t.Fatal(err)
		}
		player := host
		player.Role = "player"
		ids := []string{g.Correct[1].ID, g.Correct[0].ID, g.Correct[2].ID}
		if err := g.Apply(player, game.Command{Order: ids, RoundID: g.ID}); err != nil {
			t.Fatal(err)
		}
		raw, _ := json.Marshal(g.Snapshot(player))
		if strings.Contains(string(raw), "correctItems") || strings.Contains(string(raw), "teamOrders") {
			t.Fatal(string(raw))
		}
		g.Expire(g.Deadline)
		for i := range 3 {
			if err := g.Apply(host, game.Command{Action: "reveal", Slot: i}); err != nil {
				t.Fatal(err)
			}
		}
		if err := g.Apply(host, game.Command{Action: "reveal-points"}); err != nil {
			t.Fatal(err)
		}
		got, err := g.Points()
		if err != nil || got[0] != want {
			t.Fatalf("%s %v", mode, got)
		}
	}
}
