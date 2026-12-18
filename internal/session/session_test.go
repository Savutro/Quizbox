package session

import (
	"encoding/json"
	"testing"

	"quizbox/internal/game"
	"quizbox/internal/quiz"
)

type probe struct{ Until int64 }

func (p *probe) Apply(ctx game.Context, c game.Command) error {
	if c.Action != "prepare" || ctx.Role != "host" {
		return game.Invalid
	}
	p.Until = ctx.Now + 10
	return nil
}

func (p probe) Snapshot(ctx game.Context) game.View {
	v := game.View{"active": p.Until != 0}
	if ctx.Role == "host" {
		v["until"] = p.Until
	}
	return v
}

func (p *probe) Expire(now int64) bool {
	if p.Until == 0 || now < p.Until {
		return false
	}
	p.Until = 0
	return true
}

func TestIndependentModule(t *testing.T) {
	defs := game.Registry{{ID: "probe", Channel: "probe", New: func() game.Module { return &probe{} }}}
	s := Fresh()
	host := s.Context(game.Viewer{Role: "host"}, 100)
	cmd := Envelope{Type: "probe", Payload: json.RawMessage(`{"action":"prepare"}`)}
	if _, err := s.Apply(host, cmd, defs, quiz.Config{}); err != nil {
		t.Fatal(err)
	}
	data, err := s.MarshalDurable()
	if err != nil {
		t.Fatal(err)
	}
	restored, err := Restore(data, defs)
	if err != nil {
		t.Fatal(err)
	}
	player := restored.Context(game.Viewer{Role: "player"}, 109)
	if _, err = restored.Apply(player, cmd, defs, quiz.Config{}); err != game.Invalid {
		t.Fatal("player prepared round")
	}
	view := restored.View(player, defs, nil)["probe"].(game.View)
	if view["active"] != true || view["until"] != nil {
		t.Fatal(view)
	}
	if _, changed, err := restored.Expire(109, defs); changed || err != nil {
		t.Fatal(changed, err)
	}
	next, changed, err := restored.Expire(110, defs)
	if !changed || err != nil {
		t.Fatal(changed, err)
	}
	if next.Versions["probe"] != 2 || restored.View(host, defs, nil)["probe"].(game.View)["until"] != int64(110) {
		t.Fatal("transition changed the original session")
	}
	if _, changed, err = next.Expire(111, defs); changed || err != nil {
		t.Fatal(changed, err)
	}
}

func TestManualScoreRequiresValidTeamAndRevision(t *testing.T) {
	s := Fresh()
	s.Lobby = Lobby{Phase: "locked", Teams: []LobbyTeam{{Name: "Red", Starting: 10}}}
	apply := func(raw string) error {
		_, err := s.Apply(s.Context(game.Viewer{Role: "host"}, 0), Envelope{Type: "session", Payload: json.RawMessage(raw)}, nil, quiz.Config{})
		return err
	}
	if err := apply(`{"action":"begin"}`); err != nil {
		t.Fatal(err)
	}
	for _, raw := range []string{
		`{"action":"manual","revision":1,"teamIndex":1,"score":0}`,
		`{"action":"manual","revision":1,"teamIndex":0,"score":9007199254740992}`,
		`{"action":"manual","revision":1,"score":0}`,
		`{"action":"manual","revision":0,"teamIndex":0,"score":0}`,
	} {
		if apply(raw) == nil || s.Lobby.Teams[0].Score != 10 {
			t.Fatal(raw)
		}
	}
}
