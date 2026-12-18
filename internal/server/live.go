package server

import (
	"context"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"quizbox/internal/game"
)

type client struct {
	viewer  game.Viewer
	changed chan struct{}
}

func (a *App) context(v game.Viewer) game.Context {
	v.Online = map[string]bool{}
	teams := map[int]bool{}
	for c := range a.clients {
		if c.viewer.Role == "player" {
			id := c.viewer.Device
			v.Online[id] = true
			if i := a.session.Lobby.TeamIndex(a.session.Lobby.Members[id]); i >= 0 {
				teams[i] = true
			}
		}
	}
	v.Connected = len(teams)
	return a.session.Context(v, a.now().UnixMilli())
}

func (a *App) snapshot(v game.Viewer) game.View {
	data := a.session.View(a.context(v), a.defs, a.lib.Logos)
	data["presenceRevision"] = a.presence
	return data
}

func (a *App) broadcast() {
	for c := range a.clients {
		select {
		case c.changed <- struct{}{}:
		default:
		}
	}
}

func (a *App) live(w http.ResponseWriter, r *http.Request, local bool) {
	q := r.URL.Query()
	v := game.Viewer{Role: q.Get("role")}
	switch v.Role {
	case "player":
		v.Device = q.Get("deviceId")
	case "display":
	case "host":
		if !local {
			http.Error(w, "Forbidden", 403)
			return
		}
	default:
		http.Error(w, "Invalid role", 400)
		return
	}
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer conn.CloseNow()
	ctx := conn.CloseRead(r.Context())
	c := &client{v, make(chan struct{}, 1)}
	a.mu.Lock()
	a.clients[c] = true
	a.presence++
	a.broadcast()
	a.mu.Unlock()
	defer func() { a.mu.Lock(); delete(a.clients, c); a.presence++; a.broadcast(); a.mu.Unlock() }()
	for {
		select {
		case <-ctx.Done():
			return
		case <-c.changed:
			a.mu.Lock()
			data := a.snapshot(v)
			a.mu.Unlock()
			write, cancel := context.WithTimeout(ctx, 5*time.Second)
			err = wsjson.Write(write, conn, game.View{"type": "snapshot", "data": data})
			cancel()
			if err != nil {
				return
			}
		}
	}
}
