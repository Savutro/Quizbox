package ordering

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"quizbox/internal/game"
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
		payload, _ := json.Marshal(map[string]any{"order": ids})
		if err := g.Apply(player, game.Command{Raw: payload, RoundID: g.ID}); err != nil {
			t.Fatal(err)
		}
		raw, _ := json.Marshal(g.Snapshot(player))
		if strings.Contains(string(raw), "correctItems") || strings.Contains(string(raw), "teamOrders") {
			t.Fatal(string(raw))
		}
		g.Expire(g.Deadline)
		for i := range 3 {
			if err := g.Apply(host, game.Command{Action: "reveal", Raw: json.RawMessage(fmt.Sprintf(`{"slot":%d}`, i))}); err != nil {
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
		event := g.Analytics(got)
		if event["totalUnits"] != 3 || event["teams"].([]game.View)[0]["correctUnits"] != want/50 {
			t.Fatal(event)
		}
		if err := g.Apply(host, game.Command{Action: "confirm-distribution"}); err != nil {
			t.Fatal(err)
		}
		if err := g.Apply(host, game.Command{Action: "close"}); err != nil {
			t.Fatal(err)
		}
		if err := g.Apply(host, game.Command{Action: "reopen-question", QuestionID: "q"}); err != nil || len(g.Completed) != 0 {
			t.Fatal(g.Completed, err)
		}

	}
}
