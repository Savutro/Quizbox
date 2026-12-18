package jeopardy

import (
	"encoding/json"

	"quizbox/internal/game"
	"quizbox/internal/quiz"
)

func validateConfig(raw json.RawMessage) error {
	var board quiz.Board
	if json.Unmarshal(raw, &board) != nil || len(board.Categories) == 0 || len(board.Values) == 0 {
		return game.Invalid
	}
	for _, value := range board.Values {
		if value <= 0 {
			return game.Invalid
		}
	}
	for _, category := range board.Categories {
		if category.Name == "" || len(category.Questions) != len(board.Values) {
			return game.Invalid
		}
	}
	return nil
}
