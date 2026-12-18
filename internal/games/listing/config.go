package listing

import (
	"encoding/json"

	"quizbox/internal/quiz"
)

func validateConfig(raw json.RawMessage) error {
	_, err := quiz.ReadTimed(raw)
	return err
}
