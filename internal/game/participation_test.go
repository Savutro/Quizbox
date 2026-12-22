package game

import "testing"

func TestEqualRotation(t *testing.T) {
	var r Rotation
	groups := [][]string{{"a", "b"}, {"c", "d", "e", "f"}, {"g", "h", "i", "j", "k", "l"}, {}}
	for range 6 {
		r.Pick(groups, 0)
		for i, players := range r.Active {
			if i < 3 && len(players) != 2 || i == 3 && len(players) != 0 {
				t.Fatal(players)
			}
		}
	}
	for i, group := range groups[:3] {
		for _, id := range group {
			if r.Turns[id] != 12/len(group) {
				t.Fatalf("team %d: %v", i, r.Turns)
			}
		}
	}
}
func TestControllerHandoff(t *testing.T) {
	c := NewControllers(Context{Teams: []string{"A", "B"}, Groups: [][]string{{"a", "b"}, {"c"}}})
	if c[0] != "" || c[1] != "c" {
		t.Fatal(c)
	}
	ctx := Context{Viewer: Viewer{Device: "a", Role: "player", Online: map[string]bool{"a": true}}, Now: 10000}
	claim := Command{Action: "claim", RoundID: "r"}
	if _, err := c.Handle(ctx, claim, "r"); err != nil {
		t.Fatal(err)
	}
	ctx.Device = "b"
	if _, err := c.Handle(ctx, claim, "r"); err == nil {
		t.Fatal("stolen controller")
	}
	ctx.Online = nil
	ctx.Disconnected = map[string]int64{"a": 9000}
	if _, err := c.Handle(ctx, claim, "r"); err == nil {
		t.Fatal("grace period ignored")
	}
	ctx.Now = 14000
	if _, err := c.Handle(ctx, claim, "r"); err != nil || c[0] != "b" {
		t.Fatal(err)
	}
}
