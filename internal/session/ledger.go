// Package session owns the persisted score ledger and host progress.
package session

import (
	"encoding/json"
	"slices"

	"quizbox/internal/game"
)

type Team struct {
	Name  string `json:"name"`
	Score int    `json:"score"`
	Color string `json:"color"`
}
type Entry struct {
	Scores []int  `json:"scores"`
	Game   string `json:"game"`
}

// A null game identifies the initial score or a manual change outside a game.
func (e Entry) MarshalJSON() ([]byte, error) {
	var id *string
	if e.Game != "" {
		id = &e.Game
	}
	return json.Marshal(struct {
		Scores []int   `json:"scores"`
		Game   *string `json:"game"`
	}{e.Scores, id})
}

type Tile struct {
	Category int  `json:"categoryIndex"`
	Row      int  `json:"rowIndex"`
	Revealed bool `json:"answerRevealed"`
}
type Progress struct {
	Used    []string `json:"usedTiles"`
	Active  *Tile    `json:"activeQuestion"`
	Current *string  `json:"scoreHistoryGame"`
	Rules   []string `json:"shownRuleGameIds"`
	Visited []string `json:"revealVisitedGameIds"`
}
type Ledger struct {
	Progress
	Version       int         `json:"version"`
	Revision      int         `json:"revision"`
	Started       bool        `json:"gameStarted"`
	Teams         []Team      `json:"teams"`
	ScoreHistory  []Entry     `json:"scoreHistory"`
	AppliedAwards []string    `json:"appliedAwards"`
	Events        []game.View `json:"analyticsEvents"`
}

func New(teams []Team) Ledger {
	l := Ledger{Version: 7, Started: true, Teams: teams, Events: []game.View{}, AppliedAwards: []string{}}
	l.record("")
	return l
}

func (l *Ledger) record(id string) {
	scores := make([]int, len(l.Teams))
	for i, t := range l.Teams {
		scores[i] = t.Score
	}
	if n := len(l.ScoreHistory); n == 0 || !slices.Equal(scores, l.ScoreHistory[n-1].Scores) {
		l.ScoreHistory = append(l.ScoreHistory, Entry{scores, id})
	}
}

func (l *Ledger) Apply(id string, points []int) error {
	if len(points) != len(l.Teams) {
		return game.Invalid
	}
	const limit = 1<<53 - 1
	for i, p := range points {
		if p < -limit || p > limit || l.Teams[i].Score+p < -limit || l.Teams[i].Score+p > limit {
			return game.Invalid
		}
	}
	for i, p := range points {
		l.Teams[i].Score += p
	}
	l.record(id)
	return nil
}

func (l *Ledger) Award(id, round string, m game.Scorable) error {
	key := id + ":" + round
	if round == "" || m.RoundID() != round || slices.Contains(l.AppliedAwards, key) {
		return game.Stale
	}
	points, err := m.Points()
	if err != nil {
		return err
	}
	if err = l.Apply(id, points); err != nil {
		return err
	}
	event := m.Analytics(points)
	event["id"], event["type"] = key, id+"-round"
	l.Events = append(l.Events, event)
	l.AppliedAwards = append(l.AppliedAwards, key)
	return nil
}
