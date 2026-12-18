package listing

import (
	"quizbox/internal/game"
	"slices"
	"testing"
)

func TestTieAndPenalty(t *testing.T) {
	g := Game{Round: game.Round{Phase: "results"}, Drafts: [][]string{{"A"}, {"B"}, {"C"}}, Decisions: map[string]int{"t0-i0": 1, "t1-i0": 1, "t2-i0": -1}}
	got, err := g.Points()
	if err != nil || !slices.Equal(got, []int{150, 150, 0}) {
		t.Fatal(got)
	}
}
