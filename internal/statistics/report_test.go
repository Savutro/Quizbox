package statistics

import (
	"strings"
	"testing"

	"quizbox/internal/game"
	"quizbox/internal/session"
)

func TestReportsUseServerHistoryAndEscapeNames(t *testing.T) {
	ledger := session.New([]session.Team{{Name: "=1+1"}, {Name: "A;B"}})
	if err := ledger.Apply("demo", []int{-10, 20}); err != nil {
		t.Fatal(err)
	}
	h, s := Reports(ledger, Export{GameIDs: []string{"demo"}}, game.Registry{{ID: "demo", Label: "Demo"}})
	for _, field := range []string{"'=1+1", "-10", "Demo", "\"A;B"} {
		if !strings.Contains(string(h), field) {
			t.Fatalf("missing %q in %s", field, h)
		}
	}
	for _, field := range []string{"Endstand;'=1+1;;-10", "Platz;\"A;B\";;1", "Nettopunkte;;Demo;10"} {
		if !strings.Contains(string(s), field) {
			t.Fatalf("missing %q in %s", field, s)
		}
	}
}
