package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"quizbox/internal/game"
	"strings"
	"sync"
	"time"
)

type App struct {
	mu      sync.Mutex
	defs    game.Registry
	lib     Library
	session Session
	clients map[*client]bool
	files   http.Handler
	join    game.View
	now     func() time.Time
}

func New(root string, web fs.FS, defs game.Registry, ip string, port int) (*App, error) {
	a := &App{defs: defs, lib: Library{Root: root}, clients: map[*client]bool{}, files: http.FileServerFS(web), now: time.Now}
	if err := os.MkdirAll(a.lib.dir(""), 0755); err != nil {
		return nil, err
	}
	data, _ := os.ReadFile(a.lib.selection())
	if err := a.activate(strings.TrimSpace(string(data))); err != nil {
		slog.Warn("Cannot restore last instance", "error", err)
		if err = a.activate(""); err != nil {
			return nil, err
		}
	}
	if port < 1 || port > 65535 || ip != "" && net.ParseIP(ip).To4() == nil {
		return nil, errors.New("Invalid port or IPv4 address")
	}
	if ip == "" {
		addrs, _ := net.InterfaceAddrs()
		for _, addr := range addrs {
			n, ok := addr.(*net.IPNet)
			if ok && n.IP.To4() != nil && n.IP.IsPrivate() {
				ip = n.IP.String()
				break
			}
		}
	}
	local := fmt.Sprintf("http://localhost:%d", port)
	join := local + "/player"
	if ip != "" {
		join = fmt.Sprintf("http://%s:%d", ip, port)
	}
	a.join = game.View{"mode": "lan", "lanAvailable": ip != "", "joinUrl": join, "localUrl": local + "/player", "displayUrl": strings.TrimSuffix(join, "/player") + "/display"}
	return a, nil
}

func (a *App) JoinURL() string { return a.join["joinUrl"].(string) }
func host(r *http.Request) bool {
	peer, _, _ := net.SplitHostPort(r.RemoteAddr)
	name := r.URL.Hostname()
	if name == "" {
		name = (&url.URL{Host: r.Host}).Hostname()
	}
	return net.ParseIP(peer).IsLoopback() && (name == "localhost" || net.ParseIP(name).IsLoopback()) && r.Header.Get("X-Forwarded-For") == "" && r.Header.Get("Forwarded") == ""
}

func (a *App) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	path := r.URL.Path
	local := host(r)
	if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host {
		http.Error(w, "Forbidden", 403)
		return
	}
	if path == "/ws/live" {
		a.live(w, r, local)
		return
	}
	if strings.HasPrefix(path, "/api/") {
		if !local && path != "/api/player/commands" {
			http.Error(w, "Forbidden", 403)
			return
		}
		a.api(w, r, local)
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" {
		http.Error(w, "Method", 405)
		return
	}
	if strings.HasPrefix(path, "/quiz-") {
		a.mu.Lock()
		l := a.lib
		a.mu.Unlock()
		file, ok := l.media(path, local)
		if !ok {
			http.NotFound(w, r)
			return
		}
		root, err := os.OpenRoot(l.Root)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer root.Close()
		http.ServeFileFS(w, r, root.FS(), file)
		return
	}
	switch path {
	case "/":
		if !local {
			http.Redirect(w, r, "/player", 302)
			return
		}
	case "/player", "/display":
		r.URL.Path += ".html"
	case "/player.html", "/display.html":
	default:
		if !fs.ValidPath(strings.TrimPrefix(path, "/")) || (!local && (!strings.HasPrefix(path, "/assets/") || strings.HasPrefix(path, "/assets/host-"))) {
			http.NotFound(w, r)
			return
		}
	}
	a.files.ServeHTTP(w, r)
}

func respond(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func failure(w http.ResponseWriter, status int, err error) {
	respond(w, status, game.View{"error": err.Error()})
}

func (a *App) api(w http.ResponseWriter, r *http.Request, local bool) {
	var data []byte
	if r.Method == "POST" {
		limit := int64(2 << 20)
		if r.URL.Path == "/api/final-export" {
			limit = 32 << 20
		}
		var err error
		data, err = io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
		if err != nil || !json.Valid(data) {
			failure(w, 400, game.Invalid)
			return
		}
	} else if r.Method != "GET" || !local {
		failure(w, 405, game.Invalid)
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if id := r.URL.Query().Get("instance"); id != "" && id != a.lib.Active {
		failure(w, 409, game.Stale)
		return
	}
	if err := a.expire(); err != nil {
		failure(w, 500, err)
		return
	}
	if r.Method == "GET" {
		switch r.URL.Path {
		case "/api/buzzer/info":
			respond(w, 200, a.join)
		case "/api/quiz-library":
			respond(w, 200, a.lib.list())
		case "/api/state":
			if a.session.State == nil {
				failure(w, 404, game.Invalid)
				return
			}
			respond(w, 200, a.session.State)
		case "/api/host/snapshot":
			respond(w, 200, a.snapshot(game.Viewer{Role: "host"}))
		default:
			http.NotFound(w, r)
		}
		return
	}
	switch r.URL.Path {
	case "/api/quiz-library/control":
		if err := a.library(data); err != nil {
			failure(w, 400, err)
			return
		}
		a.broadcast()
		respond(w, 200, a.lib.list())
	case "/api/final-export":
		result, err := a.export(data)
		if err != nil {
			failure(w, 400, err)
			return
		}
		respond(w, 200, result)
	case "/api/host/commands", "/api/player/commands":
		var e Envelope
		if json.Unmarshal(data, &e) != nil || a.lib.Active == "" {
			failure(w, 400, game.Invalid)
			return
		}
		v := game.Viewer{Role: "host"}
		if r.URL.Path == "/api/player/commands" {
			c, err := game.Decode(e.Payload)
			if err != nil || len(c.DeviceID) < 8 || len(c.DeviceID) > 100 {
				failure(w, 400, game.Invalid)
				return
			}
			v.Role = "player"
			v.Device = c.DeviceID
		} else if e.InstanceName != a.lib.Active {
			failure(w, 409, game.Stale)
			return
		}
		result, err := a.execute(v, e)
		if err != nil {
			status := 400
			if errors.Is(err, game.Stale) {
				status = 409
			}
			failure(w, status, err)
			return
		}
		respond(w, 200, result)
	default:
		http.NotFound(w, r)
	}
}

func (a *App) execute(v game.Viewer, e Envelope) (game.View, error) {
	// Mutate a private candidate. Failed validation or writes leave live state unchanged.
	next := a.session.clone()
	result, err := next.apply(a.context(v), e, a.defs)
	if err != nil {
		return nil, err
	}
	if e.Type == "state" && a.session.State == nil {
		a.lib.Meta.Started = a.now().UTC().Format(time.RFC3339)
		if err = a.lib.saveMeta(); err != nil {
			return nil, err
		}
	}
	return result, a.commit(next)
}

func (a *App) commit(next Session) error {
	next.Revision++
	data, err := json.Marshal(next)
	if err != nil {
		return err
	}
	if err = atomicWrite(filepath.Join(a.lib.dir(a.lib.Active), "session.json"), data); err != nil {
		return err
	}
	a.session = next
	a.broadcast()
	return nil
}

func (a *App) expire() error {
	now := a.now().UnixMilli()
	for _, d := range a.defs {
		if len(a.session.Games[d.Channel]) == 0 {
			continue
		}
		m, err := a.session.load(d)
		if err != nil {
			return err
		}
		if m.Expire(now) {
			next := a.session.clone()
			if err = next.store(d, m); err != nil {
				return err
			}
			if err = a.commit(next); err != nil {
				return err
			}
		}
	}
	return nil
}

func (a *App) Run(ctx context.Context) {
	ticker := time.NewTicker(100 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			a.mu.Lock()
			err := a.expire()
			a.mu.Unlock()
			if err != nil {
				slog.Error("Timer", "error", err)
			}
		}
	}
}
