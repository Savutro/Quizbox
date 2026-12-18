package sync

import (
	"encoding/json"

	"quizbox/internal/game"
	"quizbox/internal/quiz"
)

func validateConfig(raw json.RawMessage) error {
	t, err := quiz.ReadTimed(raw)
	if err != nil {
		return err
	}
	if t.PointsPerSync <= 0 || t.TimeLimitSeconds <= 0 {
		return game.Invalid
	}
	return nil
}
