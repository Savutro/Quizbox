package session

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"

	"quizbox/internal/game"
	"quizbox/internal/quiz"
)

type change struct {
	Progress
	Revision              int
	Game, RoundID, Action string
	TeamIndex             *int
	Score                 *int
	Sign                  int
}

// A revision covers both host progress and scoring. Only the Go coordinator
// can append a history entry or change a score.
func (s *Session) change(ctx game.Context, defs game.Registry, config quiz.Config, raw json.RawMessage) (game.View, error) {
	var c change
	if json.Unmarshal(raw, &c) != nil {
		return nil, game.Invalid
	}
	var ledger Ledger
	if s.State == nil {
		if c.Action != "begin" || len(s.Lobby.Teams) == 0 || s.Lobby.Phase != "locked" {
			return nil, game.Stale
		}
		teams := make([]Team, len(s.Lobby.Teams))
		for i, t := range s.Lobby.Teams {
			teams[i] = Team{Name: t.Name, Score: t.Starting, Color: t.Color}
		}
		ledger = New(teams)
	} else if json.Unmarshal(s.State, &ledger) != nil || len(ledger.Teams) != len(s.Lobby.Teams) {
		return nil, game.Invalid
	}
	if c.Revision != ledger.Revision {
		return nil, game.Stale
	}
	switch c.Action {
	case "begin", "progress":
		if (c.Action == "begin") != (s.State == nil) {
			return nil, game.Stale
		}
		if err := c.Progress.validate(config); err != nil {
			return nil, err
		}
		ledger.Progress = c.Progress
	case "manual", "question":
		if err := s.adjust(&ledger, c, defs, config); err != nil {
			return nil, err
		}
	case "distribute":
		if err := s.distribute(ctx, &ledger, c, defs); err != nil {
			return nil, err
		}
	default:
		return nil, game.Invalid
	}
	names := make([]string, len(ledger.Teams))
	for i, t := range s.Lobby.Teams {
		names[i] = t.Name
		ledger.Teams[i].Name, ledger.Teams[i].Color = t.Name, t.Color
		s.Lobby.Teams[i].Score = ledger.Teams[i].Score
	}
	if !slices.Equal(names, s.Teams) {
		s.Teams = names
		s.TeamRevision = game.ID()
		s.Games = map[string]json.RawMessage{}
		s.cache = nil
		s.ID = game.ID()
	}
	ledger.Revision++
	data, err := json.Marshal(ledger)
	if err != nil {
		return nil, err
	}
	s.State = data
	if c.Action != "progress" && c.Action != "begin" {
		s.Presentation = maps.Clone(s.Presentation)
		s.Presentation["teams"] = ledger.Teams
		s.Versions["presentation"]++
	}
	return game.View{"state": ledger}, nil
}

// The browser supplies navigation progress. Check references before saving so
// an invalid action cannot make the host unable to resume the quiz.
func (p *Progress) validate(config quiz.Config) error {
	if p.Used == nil {
		p.Used = []string{}
	}
	if p.Visited == nil {
		p.Visited = []string{}
	}
	if p.Rules == nil {
		p.Rules = []string{}
	}
	if p.Current != nil && config.Games[*p.Current] == nil {
		return game.Invalid
	}
	for _, ids := range [][]string{p.Rules, p.Visited} {
		seen := map[string]bool{}
		for _, id := range ids {
			if seen[id] || config.Games[id] == nil {
				return game.Invalid
			}
			seen[id] = true
		}
	}
	if p.Active == nil && len(p.Used) == 0 {
		return nil
	}
	var board quiz.Board
	if json.Unmarshal(config.Games["jeopardy"], &board) != nil {
		return game.Invalid
	}
	if p.Active != nil && !board.HasTile(p.Active.Category, p.Active.Row) {
		return game.Invalid
	}
	used := map[string]bool{}
	for _, id := range p.Used {
		var category, row int
		if _, err := fmt.Sscanf(id, "%d:%d", &category, &row); err != nil || fmt.Sprintf("%d:%d", category, row) != id || used[id] || !board.HasTile(category, row) {
			return game.Invalid
		}
		used[id] = true
	}
	return nil
}

func (s *Session) adjust(ledger *Ledger, c change, defs game.Registry, config quiz.Config) error {
	if c.TeamIndex == nil || *c.TeamIndex < 0 || *c.TeamIndex >= len(ledger.Teams) {
		return game.Invalid
	}
	i := *c.TeamIndex
	points := make([]int, len(ledger.Teams))
	if c.Action == "manual" {
		if c.Game != "" && config.Games[c.Game] == nil {
			return game.Invalid
		}
		if c.Score == nil || *c.Score < -(1<<53-1) || *c.Score > 1<<53-1 {
			return game.Invalid
		}
		points[i] = *c.Score - ledger.Teams[i].Score
	} else {
		tile := ledger.Active
		if tile == nil || (c.Sign != 1 && c.Sign != -1) {
			return game.Stale
		}
		category, value, err := config.Tile(tile.Category, tile.Row)
		if err != nil {
			return err
		}
		c.Game = "jeopardy"
		points[i] = c.Sign * value
		id := fmt.Sprintf("%d:%d", tile.Category, tile.Row)
		if c.RoundID != id {
			return game.Stale
		}
		for _, d := range defs {
			if d.ID != c.Game {
				continue
			}
			m, err := s.load(d)
			if err != nil {
				return err
			}
			if buzzer, ok := m.(game.AnswerRecorder); ok {
				if event := buzzer.Answer(i, id, category, points[i]); event != nil {
					ledger.Events = append(ledger.Events, event)
					if err = s.store(d, m); err != nil {
						return err
					}
				}
			}
		}
	}
	return ledger.Apply(c.Game, points)
}

func (s *Session) distribute(ctx game.Context, ledger *Ledger, c change, defs game.Registry) error {
	idx := slices.IndexFunc(defs, func(d game.Definition) bool { return d.ID == c.Game })
	if idx < 0 {
		return game.Invalid
	}
	d := defs[idx]
	m, err := s.load(d)
	if err != nil {
		return err
	}
	scorable, ok := m.(game.Scorable)
	if !ok {
		return game.Invalid
	}
	if err = ledger.Award(d.ID, c.RoundID, scorable); err != nil {
		return err
	}
	if err = m.Apply(ctx, game.Command{Action: "confirm-distribution"}); err != nil {
		return err
	}
	return s.store(d, m)
}
