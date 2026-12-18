package export

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"image/png"
	"os"
	"path/filepath"

	"quizbox/internal/game"
	"quizbox/internal/session"
	"quizbox/internal/statistics"
)

func Save(base string, state json.RawMessage, data []byte, defs game.Registry) (game.View, error) {
	var p statistics.Export
	var s session.Ledger
	if json.Unmarshal(data, &p) != nil || json.Unmarshal(state, &s) != nil || len(s.ScoreHistory) == 0 {
		return nil, game.Invalid
	}
	hash := sha256.Sum256([]byte(fmt.Sprint(s.Teams, s.ScoreHistory)))
	dest := filepath.Join(base, fmt.Sprintf("quizbox-%x", hash[:10]))
	result := game.View{"saved": true, "directory": dest, "created": false}
	if _, err := os.Stat(dest); err == nil {
		return result, nil
	}
	if err := os.MkdirAll(base, 0755); err != nil {
		return nil, err
	}
	tmp, err := os.MkdirTemp(base, ".export-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(tmp)
	files := map[string][]byte{"podest.png": p.PodiumPNG, "punkteverlauf.png": p.ScoreHistoryPNG, "team-awards.png": p.TeamAwardsPNG, "quiz-rekorde.png": p.QuizRecordsPNG, "spielvergleich.png": p.GameBreakdownPNG}
	for _, image := range files {
		if _, err = png.DecodeConfig(bytes.NewReader(image)); err != nil {
			return nil, game.Invalid
		}
	}
	files["punkteverlauf.csv"], files["statistiken.csv"] = statistics.Reports(s, p, defs)
	for name, b := range files {
		if err = os.WriteFile(filepath.Join(tmp, name), b, 0644); err != nil {
			return nil, err
		}
	}
	if err = os.Rename(tmp, dest); err != nil {
		return nil, err
	}
	result["created"] = true
	return result, nil
}
