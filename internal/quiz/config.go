package quiz

import (
	"encoding/json"
	"os"
	"strings"

	"quizbox/internal/game"
)

type Config struct {
	Games map[string]json.RawMessage
}
type Timed struct {
	Questions []game.Question
	game.Settings
	MaxPoints, MaxParticipants, TimeLimitSeconds int
	ScoringMode                                  string
}
type Board struct {
	Values     []int
	Categories []struct {
		Name      string
		Questions []json.RawMessage
	}
}

func ReadTimed(raw json.RawMessage) (Timed, error) {
	var t Timed
	if json.Unmarshal(raw, &t) != nil || len(t.Questions) == 0 {
		return Timed{}, game.Invalid
	}
	seen := map[string]bool{}
	for _, q := range t.Questions {
		limit := q.TimeLimitSeconds
		if limit == 0 {
			limit = t.TimeLimitSeconds
		}
		if strings.TrimSpace(q.ID) == "" || seen[q.ID] || strings.TrimSpace(q.Prompt) == "" || limit < 1 || limit > 86400 {
			return Timed{}, game.Invalid
		}
		seen[q.ID] = true
	}
	if t.MaxPoints == 0 {
		t.MaxPoints = 300
	}
	if t.MaxParticipants == 0 {
		t.MaxParticipants = 4
	}
	if t.MaxPoints < 1 || t.MaxPoints > 100000 || t.MaxParticipants < 2 || t.MaxParticipants > 100 {
		return Timed{}, game.Invalid
	}
	if t.ScoringMode == "" {
		t.ScoringMode = "relative"
	}
	return t, nil
}

func Load(path string) (Config, error) {
	var c Config
	data, err := os.ReadFile(path)
	if err != nil {
		return c, err
	}
	data, err = Playable(data)
	if err != nil {
		return c, err
	}
	if err = json.Unmarshal(data, &c); err != nil {
		return c, err
	}
	return c, nil
}

func (b Board) HasTile(category, row int) bool {
	return category >= 0 && category < len(b.Categories) && row >= 0 && row < len(b.Values) && row < len(b.Categories[category].Questions) && b.Values[row] > 0
}

func (c Config) Tile(category, row int) (string, int, error) {
	var board Board
	if json.Unmarshal(c.Games["jeopardy"], &board) != nil || !board.HasTile(category, row) {
		return "", 0, game.Invalid
	}
	return board.Categories[category].Name, board.Values[row], nil
}

func (c Config) Question(id string, request game.Question) (game.Question, error) {
	t, err := ReadTimed(c.Games[id])
	if err != nil {
		return game.Question{}, game.Invalid
	}
	for _, q := range t.Questions {
		if q.ID == "" || q.ID != request.ID {
			continue
		}
		q.MaxPoints, q.MaxParticipants, q.Settings, q.ScoringMode = t.MaxPoints, t.MaxParticipants, t.Settings, t.ScoringMode
		if q.TimeLimitSeconds == 0 {
			q.TimeLimitSeconds = t.TimeLimitSeconds
		}
		if request.TimeLimitSeconds != 0 {
			q.TimeLimitSeconds = request.TimeLimitSeconds
		}
		return q, nil
	}
	return game.Question{}, game.Invalid
}

func (c Config) Validate(defs game.Registry) error {
	if len(c.Games) == 0 {
		return game.Invalid
	}
	for id, raw := range c.Games {
		var found bool
		for _, d := range defs {
			if d.ID != id {
				continue
			}
			found = true
			if d.Validate != nil {
				if err := d.Validate(raw); err != nil {
					return err
				}
			}
			break
		}
		if !found {
			return game.Invalid
		}
	}
	return nil
}
