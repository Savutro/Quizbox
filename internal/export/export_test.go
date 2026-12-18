package export

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"os"
	"testing"

	"quizbox/internal/game"
	"quizbox/internal/session"
	"quizbox/internal/statistics"
)

func TestExportAllOrNothing(t *testing.T) {
	dir := t.TempDir()
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	data := buffer.Bytes()
	ledger := session.New([]session.Team{{Name: "Rot"}})
	state, err := json.Marshal(ledger)
	if err != nil {
		t.Fatal(err)
	}
	request := statistics.Export{PodiumPNG: data, ScoreHistoryPNG: data, TeamAwardsPNG: data, QuizRecordsPNG: data}
	save := func() (game.View, error) {
		payload, err := json.Marshal(request)
		if err != nil {
			t.Fatal(err)
		}
		return Save(dir, state, payload, nil)
	}
	if _, err = save(); err != game.Invalid {
		t.Fatal("missing image accepted", err)
	}
	if files, err := os.ReadDir(dir); err != nil || len(files) != 0 {
		t.Fatal("partial export", files, err)
	}
	request.GameBreakdownPNG = data
	v, err := save()
	if err != nil || v["created"] != true {
		t.Fatal(v, err)
	}
	if files, err := os.ReadDir(v["directory"].(string)); err != nil || len(files) != 7 {
		t.Fatal(files, err)
	}
	if repeat, err := save(); err != nil || repeat["directory"] != v["directory"] || repeat["created"] != false {
		t.Fatal(repeat, err)
	}
}
