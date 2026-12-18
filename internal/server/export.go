package server

import (
	"bytes"
	"crypto/sha256"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"quizbox/internal/game"
	"slices"
	"strconv"
	"strings"
)

type Export struct {
	PodiumPNG, ScoreHistoryPNG, TeamAwardsPNG, QuizRecordsPNG, GameBreakdownPNG []byte
	GameIDs                                                                     []string
	HighlightSlides                                                             []struct {
		Title string
		Cards []struct{ Title, Names, Value string }
	}
}

func (a *App) export(data []byte) (game.View, error) {
	var p Export
	var s ScoreState
	if json.Unmarshal(data, &p) != nil || json.Unmarshal(a.session.State, &s) != nil || len(s.ScoreHistory) == 0 {
		return nil, game.Invalid
	}
	base := filepath.Join(a.lib.dir(a.lib.Active), "results")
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
	files["punkteverlauf.csv"], files["statistiken.csv"] = reports(s, p)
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

func table(rows [][]string) []byte {
	var b bytes.Buffer
	b.WriteString("\ufeff")
	w := csv.NewWriter(&b)
	w.Comma = ';'
	for _, row := range rows {
		for i, cell := range row {
			if len(cell) > 0 && strings.ContainsAny(cell[:1], "=+@-") {
				if _, err := strconv.Atoi(cell); err != nil {
					row[i] = "'" + cell
				}
			}
		}
	}
	w.WriteAll(rows)
	return b.Bytes()
}

func leaders(scores []int) []int {
	var out []int
	for i, n := range scores {
		if n == slices.Max(scores) {
			out = append(out, i)
		}
	}
	return out
}

func reports(s ScoreState, p Export) ([]byte, []byte) {
	labels := map[string]string{"jeopardy": "Jeopardy", "ordering": "Order Up", "listing": "List It", "sync": "Sync Up", "": "Sonstiges"}
	n := len(s.Teams)
	history := [][]string{{"Schritt", "Spiel"}}
	stats := [][]string{{"Typ", "Kennzahl", "Team", "Spiel", "Wert"}}
	for _, t := range s.Teams {
		history[0] = append(history[0], t.Name+" – Punktestand", t.Name+" – Veränderung")
	}
	add := func(kind, key, team, id string, val any) {
		stats = append(stats, []string{kind, key, team, id, fmt.Sprint(val)})
	}
	sums := map[string][]int{}
	gross := make([]int, n)
	behind := make([]int, n)
	gain := make([]int, n)
	wins := make([]int, n)
	prev := s.ScoreHistory[0].Scores
	changes := 0
	for j, h := range s.ScoreHistory {
		label := labels[h.Game]
		if j == 0 {
			label = "Start"
		} else if sums[h.Game] == nil {
			sums[h.Game] = make([]int, n)
		}
		row := []string{strconv.Itoa(j), label}
		if !slices.Equal(leaders(prev), leaders(h.Scores)) {
			changes++
		}
		for i, x := range h.Scores {
			diff := x - prev[i]
			gross[i] += max(0, diff)
			gap := slices.Max(h.Scores) - x
			gain[i] = max(gain[i], behind[i]-gap)
			behind[i] = max(behind[i], gap)
			if j > 0 {
				sums[h.Game][i] += diff
			}
			row = append(row, strconv.Itoa(x), strconv.Itoa(diff))
		}
		history = append(history, row)
		prev = h.Scores
	}
	add("Quiz", "Führungswechsel", "", "", changes)
	margin := 0
	names := []string{}
	for _, i := range leaders(prev) {
		names = append(names, s.Teams[i].Name)
	}
	for _, v := range prev {
		diff := slices.Max(prev) - v
		if diff > 0 && (margin == 0 || diff < margin) {
			margin = diff
		}
	}
	add("Quiz", "Siegervorsprung", strings.Join(names, " & "), "", margin)
	ids := slices.Clone(p.GameIDs)
	if sums[""] != nil {
		ids = append(ids, "")
	}
	total := 0
	net := map[string]int{}
	for _, id := range ids {
		if sums[id] == nil {
			sums[id] = make([]int, n)
		} else if id != "" {
			for _, i := range leaders(sums[id]) {
				wins[i]++
			}
		}
		for _, v := range sums[id] {
			net[id] += v
		}
		total += max(net[id], -net[id])
	}
	for _, id := range ids {
		add("Spielübersicht", "Nettopunkte", "", labels[id], net[id])
		add("Spielübersicht", "Anteil Prozent", "", labels[id], fmt.Sprintf("%.1f", 100*float64(max(net[id], -net[id]))/float64(max(1, total))))
		add("Spielübersicht", "Spanne", "", labels[id], slices.Max(sums[id])-slices.Min(sums[id]))
	}
	for i, t := range s.Teams {
		rank := 1
		for _, x := range prev {
			if x > t.Score {
				rank++
			}
		}
		for j, label := range []string{"Platz", "Endstand", "Gesamtveränderung", "Positive Punkte", "Stärkstes Comeback", "Spielsiege"} {
			add("Team", label, t.Name, "", []int{rank, t.Score, t.Score - s.ScoreHistory[0].Scores[i], gross[i], gain[i], wins[i]}[j])
		}
		for _, id := range ids {
			add("Spiel", "Netto-Punkte", t.Name, labels[id], sums[id][i])
		}
	}
	for _, slide := range p.HighlightSlides {
		for _, card := range slide.Cards {
			add("Highlight", slide.Title, card.Names, card.Title, card.Value)
		}
	}
	return table(history), table(stats)
}
