package server

import (
	"context"
	"maps"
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
	v.Disconnected = maps.Clone(a.disconnected)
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
	data["language"] = a.language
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

// Clients often join or reconnect together. Send each new client an initial
// snapshot immediately and coalesce presence updates for existing clients.
// The caller holds a.mu. Game changes always broadcast immediately.
func (a *App) presenceChanged() {
	a.presence++
	if a.presencePending {
		return
	}
	a.presencePending = true
	time.AfterFunc(25*time.Millisecond, func() {
		a.mu.Lock()
		defer a.mu.Unlock()
		a.presencePending = false
		a.broadcast()
	})
}

// Published sessions and logo maps are immutable. Capture a consistent view
// under the lock, then let each socket render its private fields independently.
func (a *App) liveSnapshot(v game.Viewer) game.View {
	a.mu.Lock()
	language := a.language
	s, logos, presence, ctx := a.session, a.lib.Logos, a.presence, a.context(v)
	a.mu.Unlock()
	data := s.View(ctx, a.defs, logos)
	data["language"] = language
	data["presenceRevision"] = presence
	return data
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
	c.changed <- struct{}{}
	a.presenceChanged()
	a.mu.Unlock()
	defer func() {
		a.mu.Lock()
		delete(a.clients, c)
		if id := c.viewer.Device; id != "" {
			if a.disconnected == nil {
				a.disconnected = map[string]int64{}
			}
			a.disconnected[id] = a.now().UnixMilli()
			time.AfterFunc(5*time.Second, func() {
				a.mu.Lock()
				defer a.mu.Unlock()
				if a.now().UnixMilli()-a.disconnected[id] >= 5000 {
					delete(a.disconnected, id)
					a.presenceChanged()
				}
			})
		}
		a.presenceChanged()
		a.mu.Unlock()
	}()
	for {
		select {
		case <-ctx.Done():
			return
		case <-c.changed:
			data := a.liveSnapshot(v)
			write, cancel := context.WithTimeout(ctx, 5*time.Second)
			err = wsjson.Write(write, conn, game.View{"type": "snapshot", "data": data})
			cancel()
			if err != nil {
				return
			}
		}
	}
}
