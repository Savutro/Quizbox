package server

import (
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"time"

	"quizbox/internal/game"
	"quizbox/internal/session"
)

// A burst shares a single durable write and broadcast. Each command is checked
// against earlier accepted commands in arrival order. Readers see only commits.
type playerBatch struct {
	next session.Session
	done chan struct{}
	err  error
}

func (a *App) flushPlayers() error {
	b := a.pending
	if b == nil {
		return nil
	}
	a.pending = nil
	b.err = a.commit(b.next)
	close(b.done)
	return b.err
}

func (a *App) playerCommand(v game.Viewer, e session.Envelope) (game.View, error) {
	a.mu.Lock()
	if a.lib.Active == "" {
		a.mu.Unlock()
		return nil, game.Invalid
	}
	base := a.session
	if a.pending != nil {
		base = a.pending.next
	}
	next, result, err := a.prepare(base, v, e)
	if err != nil {
		a.mu.Unlock()
		return nil, err
	}
	if a.pending == nil {
		b := &playerBatch{done: make(chan struct{})}
		a.pending = b
		time.AfterFunc(8*time.Millisecond, func() {
			a.mu.Lock()
			defer a.mu.Unlock()
			if a.pending == b {
				a.flushPlayers()
			}
		})
	}
	b := a.pending
	b.next = next
	a.mu.Unlock()
	<-b.done
	return result, b.err
}

func (a *App) hostCommand(e session.Envelope, instance string) (game.View, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.lib.Active == "" || e.InstanceName != a.lib.Active || instance != "" && instance != a.lib.Active {
		return nil, game.Stale
	}
	if err := a.expire(); err != nil {
		return nil, err
	}
	return a.execute(game.Viewer{Role: "host"}, e)
}

func (a *App) handleCommand(w http.ResponseWriter, r *http.Request, data []byte) {
	var e session.Envelope
	if json.Unmarshal(data, &e) != nil {
		failure(w, 400, game.Invalid)
		return
	}
	var result game.View
	var err error
	if r.URL.Path == "/api/v1/player/commands" {
		var device struct{ DeviceID string }
		if json.Unmarshal(e.Payload, &device) != nil || len(device.DeviceID) < 8 || len(device.DeviceID) > 100 {
			failure(w, 400, game.Invalid)
			return
		}
		result, err = a.playerCommand(game.Viewer{Role: "player", Device: device.DeviceID}, e)
	} else {
		result, err = a.hostCommand(e, r.URL.Query().Get("instance"))
	}
	if err != nil {
		status := 500
		if errors.Is(err, game.Invalid) {
			status = 400
		}
		if errors.Is(err, game.Stale) {
			status = 409
		}
		failure(w, status, err)
		return
	}
	respond(w, 200, result)
}

func (a *App) prepare(base session.Session, v game.Viewer, e session.Envelope) (session.Session, game.View, error) {
	// Mutate a private candidate. Failed validation or writes leave live state unchanged.
	if len(e.ID) > 100 {
		return base, nil, game.Invalid
	}
	next := base.Clone()
	if e.ID != "" {
		key := v.Role + ":" + v.Device + ":" + e.ID
		if slices.Contains(next.Recent, key) {
			return base, nil, game.Stale
		}
		next.Recent = append(slices.Clone(next.Recent[max(0, len(next.Recent)-255):]), key)
	}
	ctx := a.context(v)
	result, err := next.Apply(base.Context(ctx.Viewer, ctx.Now), e, a.defs, a.config)
	return next, result, err
}

func (a *App) execute(v game.Viewer, e session.Envelope) (game.View, error) {
	next, result, err := a.prepare(a.session, v, e)
	if err != nil {
		return nil, err
	}
	if e.Type == "presentation" {
		next.Revision++
		a.session = next
		a.broadcast()
		return result, nil
	}
	if e.Type == "session" && a.session.State == nil {
		a.lib.Meta.Started = a.now().UTC().Format(time.RFC3339)
		if err = a.lib.SaveMeta(); err != nil {
			return nil, err
		}
	}
	return result, a.commit(next)
}
