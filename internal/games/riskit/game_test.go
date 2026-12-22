package riskit

import (
	"encoding/json"
	"quizbox/internal/game"
	"slices"
	"strings"
	"testing"
)

func TestPersistentAuction(t *testing.T) {
	var g Game
	host := game.Context{Viewer: game.Viewer{Role: "host"}, Teams: []string{"A", "B", "C"}, Scores: []int{200, 100, 0}, Groups: [][]string{{"a"}, {"b"}, {"c"}}}
	q := game.Question{ID: "one", Prompt: "Hidden", Answer: "Solution", TimeLimitSeconds: 20, Settings: game.Settings{Bank: 500, MinBid: 50, Step: 50, MaxBid: 300, ExtensionSeconds: 5, AnswerSeconds: 20}}
	start := func(id string) {
		t.Helper()
		q.ID = id
		if err := g.Apply(host, game.Command{Action: "start", Question: q}); err != nil {
			t.Fatal(err)
		}
	}
	do := func(action string) {
		t.Helper()
		if err := g.Apply(host, game.Command{Action: action, RoundID: g.ID}); err != nil {
			t.Fatal(err)
		}
	}
	bid := func(i, n int, now int64) error {
		p := host
		p.Role = "player"
		p.Device = p.Groups[i][0]
		p.Team = i
		p.Now = now
		data, _ := json.Marshal(game.View{"amount": n})
		return g.Apply(p, game.Command{Action: "bid", RoundID: g.ID, TeamIndex: i, Raw: data})
	}
	start("one")
	raw, _ := json.Marshal(g.Snapshot(game.Context{}))
	if strings.Contains(string(raw), "Hidden") || strings.Contains(string(raw), "Solution") {
		t.Fatal("early question")
	}
	if bid(0, 350, 0) == nil || bid(0, 55, 0) == nil || bid(0, 250, 19000) != nil || g.Deadline != 24000 {
		t.Fatal("bid ceiling or extension")
	}
	if bid(1, 300, 20000) != nil || bid(0, 300, 21000) != nil || g.Deadline != 25000 || bid(2, 300, 25000) == nil {
		t.Fatal("match window")
	}
	if !g.Expire(25000) || g.Winner != 1 {
		t.Fatal(g.Winner)
	}
	do("correct")
	if !slices.Equal(g.Balances, []int{500, 800, 500}) {
		t.Fatal(g.Balances)
	}
	do("next")
	saved, _ := json.Marshal(g)
	g = Game{}
	if err := json.Unmarshal(saved, &g); err != nil {
		t.Fatal(err)
	}
	start("two")
	if bid(1, 100, 1) == nil || bid(0, 300, 10) != nil {
		t.Fatal("cooldown")
	}
	g.Expire(g.Deadline)
	g.Expire(g.Deadline)
	do("wrong")
	do("next")
	start("three")
	if bid(1, 300, 1) != nil {
		t.Fatal("cooldown should expire")
	}
	do("void")
	p, err := g.Points()
	if err != nil || !slices.Equal(p, []int{200, 800, 500}) {
		t.Fatal(p, err)
	}
	do("confirm-distribution")
	if _, err := g.Points(); err == nil {
		t.Fatal("double cash-out")
	}
}

func TestSmallAuction(t *testing.T) {
	host := game.Context{Viewer: game.Viewer{Role: "host"}, Teams: []string{"A", "B"}}
	q := game.Question{ID: "two", TimeLimitSeconds: 20, Settings: game.Settings{Bank: 500, MinBid: 50, Step: 50, MaxBid: 300, ExtensionSeconds: 5, AnswerSeconds: 20}}
	g := Game{Balances: []int{300, 500}, Wins: []int{1, 0}, Initial: []int{0, 0}, History: []Result{{Winner: 0}}}
	if err := g.start(host, q); err != nil || !g.canBid(0) {
		t.Fatal("two solvent teams must both be eligible", err)
	}
	if err := g.bid(host, 300); err != nil {
		t.Fatal(err)
	}
	g.Expire(g.Deadline)
	g.finish(false, false)
	if err := g.Apply(host, game.Command{Action: "next", RoundID: g.ID}); err != nil {
		t.Fatal(err)
	}
	q.ID = "three"
	if err := g.start(host, q); err != nil || g.canBid(0) {
		t.Fatal("empty bank", err)
	}
	host.Team = 1
	if err := g.bid(host, 100); err != nil || g.Phase != "answer" || g.Winner != 1 {
		t.Fatal("sole bidder", err)
	}
}
