package statistics

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"quizbox/internal/game"
	"quizbox/internal/session"
)

type Export struct {
	PodiumPNG, ScoreHistoryPNG, TeamAwardsPNG, QuizRecordsPNG, GameBreakdownPNG []byte
	GameIDs                                                                     []string
	HighlightSlides                                                             []struct {
		Title string
		Cards []struct{ Title, Names, Value string }
	}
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

func Reports(s session.Ledger, p Export, defs game.Registry) ([]byte, []byte) {
	labels := map[string]string{"": "Sonstiges"}
	for _, d := range defs {
		labels[d.ID] = d.Label
	}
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
