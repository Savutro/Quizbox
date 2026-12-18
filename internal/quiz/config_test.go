package quiz

import (
	"encoding/json"
	"testing"

	"quizbox/internal/game"
)

func TestTimedSettings(t *testing.T) {
	for _, raw := range []string{
		`{"questions":[]}`,
		`{"timeLimitSeconds":5,"questions":[{"id":"a","prompt":"A","timeLimitSeconds":-1}]}`,
		`{"timeLimitSeconds":5,"questions":[{"id":"a","prompt":"A"},{"id":"a","prompt":"B"}]}`,
		`{"timeLimitSeconds":86401,"questions":[{"id":"a","prompt":"A"}]}`,
	} {
		if _, err := ReadTimed(json.RawMessage(raw)); err == nil {
			t.Fatal(raw)
		}
	}
	cfg := Config{Games: map[string]json.RawMessage{"demo": json.RawMessage(`{"pointsPerCorrect":10,"timeLimitSeconds":5,"questions":[{"id":"a","prompt":"A"}]}`)}}
	if cfg.Validate(nil) == nil {
		t.Fatal("accepted missing module")
	}
	q, err := cfg.Question("demo", game.Question{ID: "a", PointsPerCorrect: 500, Prompt: "B"})
	if err != nil || q.PointsPerCorrect != 10 || q.Prompt != "A" || q.ScoringMode != "relative" || q.TimeLimitSeconds != 5 {
		t.Fatal(q, err)
	}
}
