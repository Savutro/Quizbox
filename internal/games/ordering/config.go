package ordering

import (
	"encoding/json"
	"strings"

	"quizbox/internal/game"
	"quizbox/internal/quiz"
)

func validateConfig(raw json.RawMessage) error {
	t, err := quiz.ReadTimed(raw)
	if err != nil {
		return err
	}
	if t.PointsPerCorrect < 1 || (t.ScoringMode != "" && t.ScoringMode != "relative" && t.ScoringMode != "exact") {
		return game.Invalid
	}
	for _, q := range t.Questions {
		if len(q.Items) < 3 || len(q.Items) > 7 {
			return game.Invalid
		}
		unique := map[string]bool{}
		for _, item := range q.Items {
			key := strings.ToLower(strings.TrimSpace(item))
			if key == "" || unique[key] {
				return game.Invalid
			}
			unique[key] = true
		}
	}
	return nil
}
