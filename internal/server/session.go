package server

import (
	"encoding/json"
	"errors"
	"maps"
	"quizbox/internal/game"
	"slices"
)

type Session struct {
	Format       int
	ID           string
	Revision     int
	Versions     map[string]int
	Lobby        Lobby
	Teams        []string
	TeamRevision string
	State        json.RawMessage `json:",omitempty"`
	Presentation game.View
	Games        map[string]json.RawMessage
}

func fresh() Session {
	return Session{Format: 1, ID: game.ID(), Teams: []string{}, Versions: map[string]int{}, Games: map[string]json.RawMessage{}, Presentation: game.View{"screen": "standby", "teams": []string{}, "title": "Quizzy"}}
}

// clone copies mutable collections. State, presentation and module JSON are
// immutable after publication and always replaced as complete values.
func (s Session) clone() Session {
	s.Versions = maps.Clone(s.Versions)
	s.Games = maps.Clone(s.Games)
	s.Lobby.Teams = slices.Clone(s.Lobby.Teams)
	s.Lobby.Members = maps.Clone(s.Lobby.Members)
	s.Teams = slices.Clone(s.Teams)
	return s
}

func (s Session) context(v game.Viewer, now int64) game.Context {
	v.Team = -1
	if v.Device != "" {
		v.Team = s.Lobby.team(s.Lobby.Members[v.Device])
		if v.Team >= len(s.Teams) {
			v.Team = -1
		}
	}
	return game.Context{Viewer: v, Teams: s.Teams, Revision: s.TeamRevision, Now: now}
}

func (s Session) load(d game.Definition) (game.Module, error) {
	m := d.New()
	if data := s.Games[d.Channel]; len(data) > 0 {
		if err := json.Unmarshal(data, m); err != nil {
			return nil, err
		}
	}
	return m, nil
}

func (s *Session) store(d game.Definition, m game.Module) error {
	data, err := json.Marshal(m)
	if err != nil {
		return err
	}
	s.Games[d.Channel] = data
	s.Versions[d.Channel]++
	return nil
}

func (s Session) view(ctx game.Context, defs game.Registry, logos game.View) game.View {
	p := maps.Clone(s.Presentation)
	p["logos"] = logos
	p["version"] = s.Versions["presentation"]
	p["serverSessionId"] = s.ID
	l := s.Lobby.view(ctx.Viewer)
	l["version"] = s.Versions["teamLobby"]
	out := game.View{"presentation": p, "teamLobby": l, "revision": s.Revision}
	for _, d := range defs {
		m, err := s.load(d)
		if err != nil {
			continue
		}
		view := m.Snapshot(ctx)
		view["version"] = s.Versions[d.Channel]
		out[d.Channel] = view
	}
	return out
}

type ScoreState struct {
	Revision int
	NewGame  bool
	Teams    []struct {
		Name  string
		Score int
		Color string
	}
	ScoreHistory []struct {
		Scores []int
		Game   string
	}
	AppliedAwards []string
}

func (s *Session) saveScores(raw json.RawMessage, ctx game.Context, defs game.Registry) error {
	var next, prev ScoreState
	if json.Unmarshal(raw, &next) != nil || len(next.Teams) == 0 || len(next.Teams) != len(s.Lobby.Teams) || len(next.ScoreHistory) == 0 {
		return game.Invalid
	}
	if s.State != nil {
		if err := json.Unmarshal(s.State, &prev); err != nil {
			return err
		}
		if next.Revision != prev.Revision+1 || next.NewGame {
			return game.Stale
		}
	}
	if err := s.verifyAwards(ctx, defs, prev, next); err != nil {
		return err
	}
	names := []string{}
	for i, t := range next.Teams {
		if t.Name != s.Lobby.Teams[i].Name {
			return game.Stale
		}
		names = append(names, t.Name)
		s.Lobby.Teams[i].Score = t.Score
	}
	for _, h := range next.ScoreHistory {
		if len(h.Scores) != len(names) {
			return game.Invalid
		}
	}
	if !slices.Equal(names, s.Teams) || next.NewGame {
		s.TeamRevision = game.ID()
		s.Games = map[string]json.RawMessage{}
		s.ID = game.ID()
	}
	for i, v := range next.ScoreHistory[len(next.ScoreHistory)-1].Scores {
		if v != next.Teams[i].Score {
			return game.Invalid
		}
	}
	s.Teams = names
	s.State = raw
	return nil
}

type Envelope struct {
	Type, InstanceName string
	Payload            json.RawMessage
}

func (s *Session) apply(ctx game.Context, e Envelope, defs game.Registry) (game.View, error) {
	c, err := game.Decode(e.Payload)
	if err != nil {
		return nil, game.Invalid
	}
	host := ctx.Role == "host"
	if host {
		switch e.Type {
		case "state":
			return game.View{"saved": true}, s.saveScores(e.Payload, ctx, defs)
		case "reset":
			l := s.Lobby
			*s = fresh()
			s.Lobby = l
			return game.View{"deleted": true}, nil
		case "presentation":
			var p game.View
			if json.Unmarshal(e.Payload, &p) != nil || p["screen"] == nil {
				return nil, game.Invalid
			}
			s.Presentation = p
			s.Versions["presentation"]++
			return game.View{"saved": true}, nil
		case "initialize":
			c.Action = "initialize"
			e.Type = "team-lobby"
		}
	}
	if e.Type == "team-lobby" {
		if err := s.Lobby.apply(ctx.Viewer, c, e.Payload); err != nil {
			return nil, err
		}
		s.Versions["teamLobby"]++
		v := s.Lobby.view(ctx.Viewer)
		v["version"] = s.Versions["teamLobby"]
		return v, nil
	}
	if host && c.Action == "confirm-distribution" {
		return nil, game.Invalid
	}
	for _, d := range defs {
		if d.Channel != e.Type {
			continue
		}
		m, err := s.load(d)
		if err != nil {
			return nil, err
		}
		if host && c.Action == "awards" {
			points, err := m.Points()
			if err != nil {
				return nil, err
			}
			awards := []game.View{}
			for i, p := range points {
				awards = append(awards, game.View{"teamIndex": i, "points": p})
			}
			round, ok := m.Snapshot(ctx)["round"].(game.View)
			if !ok {
				return nil, game.Invalid
			}
			return game.View{"awardId": d.ID + ":" + round["id"].(string), "awards": awards}, nil
		}
		if err = m.Apply(ctx, c); err != nil {
			return nil, err
		}
		if err = s.store(d, m); err != nil {
			return nil, err
		}
		v := m.Snapshot(ctx)
		v["version"] = s.Versions[d.Channel]
		if host {
			return v, nil
		}
		result := game.View{"state": v, "accepted": true, "saved": true}
		return result, nil
	}
	return nil, errors.New("Unbekannter Spieltyp.")
}
