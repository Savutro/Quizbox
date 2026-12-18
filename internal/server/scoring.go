package server

import (
	"quizbox/internal/game"
	"slices"
	"strings"
)

// verifyAwards commits the round and score delta together. Clients cannot replay
// a timed award, distribute an unfinished round, or change its point values.
func (s *Session) verifyAwards(ctx game.Context, defs game.Registry, prev, next ScoreState) error {
	for _, id := range prev.AppliedAwards {
		if !slices.Contains(next.AppliedAwards, id) {
			return game.Stale
		}
	}
	for _, id := range next.AppliedAwards {
		if slices.Contains(prev.AppliedAwards, id) {
			continue
		}
		key, roundID, ok := strings.Cut(id, ":")
		if !ok || len(next.AppliedAwards) != len(prev.AppliedAwards)+1 {
			return game.Invalid
		}
		for _, d := range defs {
			if d.ID != key {
				continue
			}
			m, err := s.load(d)
			if err != nil {
				return err
			}
			round, ok := m.Snapshot(ctx)["round"].(game.View)
			if !ok || round["id"] != roundID {
				return game.Stale
			}
			points, err := m.Points()
			if err != nil {
				return err
			}
			if len(points) != len(next.Teams) || len(points) != len(prev.Teams) {
				return game.Invalid
			}
			for i, p := range points {
				if prev.Teams[i].Score+p != next.Teams[i].Score {
					return game.Invalid
				}
			}
			if err = m.Apply(ctx, game.Command{Action: "confirm-distribution"}); err != nil {
				return err
			}
			return s.store(d, m)
		}
		return game.Invalid
	}
	return nil
}
