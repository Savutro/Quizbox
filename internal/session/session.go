package session

import (
	"encoding/json"
	"errors"
	"maps"
	"slices"

	"quizbox/internal/game"
	"quizbox/internal/quiz"
)

type Session struct {
	Recent       []string `json:",omitempty"`
	cache        map[string]game.Module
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

func Fresh() Session {
	return Session{Format: CurrentFormat, ID: game.ID(), Teams: []string{}, Versions: map[string]int{}, Games: map[string]json.RawMessage{}, Presentation: game.View{"screen": "standby", "teams": []string{}, "title": "Quizbox"}}
}

// clone copies mutable collections. State, presentation and module JSON are
// immutable after publication and always replaced as complete values.
func (s Session) Clone() Session {
	s.Versions = maps.Clone(s.Versions)
	s.cache = maps.Clone(s.cache)
	s.Games = maps.Clone(s.Games)
	s.Lobby.Teams = slices.Clone(s.Lobby.Teams)
	s.Lobby.Members = maps.Clone(s.Lobby.Members)
	s.Teams = slices.Clone(s.Teams)
	return s
}

func (s Session) Context(v game.Viewer, now int64) game.Context {
	v.Team = -1
	if v.Device != "" {
		v.Team = s.Lobby.TeamIndex(s.Lobby.Members[v.Device])
		if v.Team >= len(s.Teams) {
			v.Team = -1
		}
	}
	ctx := game.Context{Viewer: v, Teams: s.Teams, Revision: s.TeamRevision, Now: now}
	if v.Role == "host" {
		ctx.Groups = make([][]string, len(s.Teams))
		for device, team := range s.Lobby.Members {
			if i := s.Lobby.TeamIndex(team); i >= 0 && i < len(ctx.Groups) && v.Online[device] {
				ctx.Groups[i] = append(ctx.Groups[i], device)
			}
		}
		for _, team := range s.Lobby.Teams {
			ctx.Scores = append(ctx.Scores, team.Score)
		}
	}
	return ctx
}

func (s Session) load(d game.Definition) (game.Module, error) {
	if cached, ok := s.cache[d.Channel].(game.Cloner); ok {
		return cached.CloneModule(), nil
	}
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
	if s.cache == nil {
		s.cache = map[string]game.Module{}
	}
	s.cache[d.Channel] = m
	s.Versions[d.Channel]++
	return nil
}

func (s Session) View(ctx game.Context, defs game.Registry, logos game.View) game.View {
	p := maps.Clone(s.Presentation)
	p["logos"] = logos
	p["version"] = s.Versions["presentation"]
	p["serverSessionId"] = s.ID
	l := s.Lobby.view(ctx.Viewer)
	l["version"] = s.Versions["teamLobby"]
	out := game.View{"roster": game.View{"teams": s.Teams, "teamsRevision": s.TeamRevision, "version": s.Versions["teamLobby"]}, "presentation": p, "teamLobby": l, "revision": s.Revision}
	for _, d := range defs {
		m := s.cache[d.Channel]
		if m == nil {
			m = d.New()
		}
		view := m.Snapshot(ctx)
		view["version"] = s.Versions[d.Channel]
		out[d.Channel] = view
	}
	return out
}

type Envelope struct {
	ID, Type, InstanceName string
	Payload                json.RawMessage
}

func (s *Session) Apply(ctx game.Context, e Envelope, defs game.Registry, config quiz.Config) (game.View, error) {
	c, err := game.Decode(e.Payload)
	if err != nil {
		return nil, game.Invalid
	}
	host := ctx.Role == "host"
	if host {
		switch e.Type {
		case "session":
			return s.change(ctx, defs, config, e.Payload)
		case "reset":
			l := s.Lobby
			*s = Fresh()
			s.Lobby = l
			return game.View{"deleted": true}, nil
		case "presentation":
			var p game.View
			if json.Unmarshal(e.Payload, &p) != nil || p["screen"] == nil {
				return nil, game.Invalid
			}
			if s.State != nil {
				var saved struct{ Teams json.RawMessage }
				if json.Unmarshal(s.State, &saved) == nil {
					p["teams"] = saved.Teams
				}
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
		if !host && (c.Action == "select" || c.Action == "join") && ctx.Team >= 0 && s.locked(defs) {
			return nil, game.Stale
		}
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
		if host && d.Timed && (c.Action == "prepare" || c.Action == "start" && c.Question.ID != "") {
			c.Question, err = config.Question(d.ID, c.Question)
			if err != nil {
				return nil, err
			}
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
	return nil, game.Invalid
}

func (s Session) locked(defs game.Registry) bool {
	for _, d := range defs {
		if m := s.cache[d.Channel]; m != nil {
			if guard, ok := m.(interface{ LocksTeams() bool }); ok && guard.LocksTeams() {
				return true
			}
		}
	}
	return false
}

const CurrentFormat = 3

func Restore(data []byte, defs game.Registry) (Session, error) {
	var s Session
	if json.Unmarshal(data, &s) != nil || s.Format < 1 || s.Format > CurrentFormat || s.Versions == nil || s.Games == nil || s.Presentation == nil {
		return Session{}, game.Invalid
	}
	if s.Format < 3 && len(s.Games) > 0 {
		return Session{}, errors.New("This saved round uses older scoring rules. Start a new game.")
	}
	if s.State != nil {
		var ledger Ledger
		if json.Unmarshal(s.State, &ledger) != nil || ledger.Revision < 1 || len(ledger.Teams) == 0 || len(ledger.ScoreHistory) == 0 {
			return Session{}, game.Invalid
		}
		for _, e := range ledger.ScoreHistory {
			if len(e.Scores) != len(ledger.Teams) {
				return Session{}, game.Invalid
			}
		}
		for i, t := range ledger.Teams {
			if t.Score != ledger.ScoreHistory[len(ledger.ScoreHistory)-1].Scores[i] {
				return Session{}, game.Invalid
			}
		}
	}
	s.cache = map[string]game.Module{}
	for _, d := range defs {
		m, err := s.load(d)
		if err != nil {
			return Session{}, err
		}
		s.cache[d.Channel] = m
	}
	return s, nil
}

func (s Session) MarshalDurable() ([]byte, error) {
	p := maps.Clone(s.Presentation)
	for _, field := range []string{"highlightedGame", "highlightedTile", "scoreAdjustment", "joinOverlay"} {
		delete(p, field)
	}
	if q, ok := p["question"].(map[string]any); ok {
		clean := maps.Clone(q)
		delete(clean, "audioCommand")
		p["question"] = clean
	}
	s.Presentation = p
	return json.Marshal(s)
}

// Expire evaluates due timers together, on private module copies.
func (s Session) Expire(now int64, defs game.Registry) (Session, bool, error) {
	var next Session
	changed := false
	for _, d := range defs {
		if len(s.Games[d.Channel]) == 0 {
			continue
		}
		if timer, ok := s.cache[d.Channel].(interface{ Due(int64) bool }); ok && !timer.Due(now) {
			continue
		}
		m, err := s.load(d)
		if err != nil {
			return Session{}, false, err
		}
		if !m.Expire(now) {
			continue
		}
		if !changed {
			next = s.Clone()
			changed = true
		}
		if err = next.store(d, m); err != nil {
			return Session{}, false, err
		}
	}
	return next, changed, nil
}
