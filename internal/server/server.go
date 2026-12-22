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
	"strings"
	"sync"
	"time"

	"quizbox/internal/export"
	"quizbox/internal/game"
	"quizbox/internal/library"
	"quizbox/internal/network"
	"quizbox/internal/quiz"
	"quizbox/internal/session"
	"quizbox/internal/storage"
)

type App struct {
	disconnected    map[string]int64
	language        string
	config          quiz.Config
	presence        uint64
	presencePending bool
	mu              sync.Mutex
	defs            game.Registry
	lib             library.Library
	session         session.Session
	pending         *playerBatch
	clients         map[*client]bool
	files           http.Handler
	join            game.View
	now             func() time.Time
}

func New(root string, web fs.FS, defs game.Registry, ip string, port int) (*App, error) {
	a := &App{defs: defs, lib: library.Library{Root: root}, clients: map[*client]bool{}, files: http.FileServerFS(web), now: time.Now}
	if err := os.MkdirAll(a.lib.Dir(""), 0755); err != nil {
		return nil, err
	}
	a.language = "en"
	if pref, _ := os.ReadFile(filepath.Join(root, "language.txt")); validLanguage(string(pref)) {
		a.language = string(pref)
	}
	data, _ := os.ReadFile(a.lib.Selection())
	if err := a.activate(strings.TrimSpace(string(data))); err != nil {
		slog.Warn("Cannot restore last instance", "error", err)
		if err = a.activate(""); err != nil {
			return nil, err
		}
	}
	if port < 1 || port > 65535 || ip != "" && net.ParseIP(ip).To4() == nil {
		return nil, errors.New("Invalid port or IPv4 address")
	}
	if ips := network.Addresses(); ip == "" && len(ips) > 0 {
		ip = ips[0].IP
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
	if path == "/api/v1/language" && r.Method == "GET" {
		a.mu.Lock()
		language := a.language
		a.mu.Unlock()
		respond(w, 200, language)
		return
	}
	if path == "/api/v1/live" {
		a.live(w, r, local)
		return
	}
	if strings.HasPrefix(path, "/api/") {
		if !local && path != "/api/v1/player/commands" {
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
		file, ok := l.Media(path, local)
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
		if local && strings.HasSuffix(file, "/quiz-config.json") && r.URL.Query().Get("view") == "play" {
			raw, err := fs.ReadFile(root.FS(), file)
			if err != nil {
				http.NotFound(w, r)
				return
			}
			data, err := quiz.Playable(raw)
			if err != nil {
				failure(w, 400, err)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Write(data)
			return
		}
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
		if !fs.ValidPath(strings.TrimPrefix(path, "/")) || (!local && !strings.HasPrefix(path, "/fonts/") && (!strings.HasPrefix(path, "/assets/") || strings.HasPrefix(path, "/assets/host-"))) {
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
	code := "invalid_command"
	if errors.Is(err, game.Stale) {
		code = "stale_session"
	} else if status >= 500 {
		code = "storage_failure"
		slog.Error("request failed", "error", err)
		err = errors.New("Spielstand konnte nicht gespeichert werden.")
	}
	respond(w, status, game.View{"code": code, "error": err.Error()})
}

func (a *App) api(w http.ResponseWriter, r *http.Request, local bool) {
	var data []byte
	if strings.HasPrefix(r.URL.Path, "/api/v1/instances/") {
		if !local {
			failure(w, 403, game.Invalid)
			return
		}
		a.instance(w, r)
		return
	}
	if r.Method == "POST" {
		limit := int64(2 << 20)
		if r.URL.Path == "/api/v1/exports" {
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
	if r.Method == "POST" && (r.URL.Path == "/api/v1/commands" || r.URL.Path == "/api/v1/player/commands") {
		a.handleCommand(w, r, data)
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
		case "/api/v1/info":
			respond(w, 200, a.join)
		case "/api/v1/library":
			respond(w, 200, a.lib.List())
		case "/api/v1/session":
			if a.session.State == nil {
				failure(w, 404, game.Invalid)
				return
			}
			respond(w, 200, a.session.State)
		case "/api/v1/snapshot":
			respond(w, 200, a.snapshot(game.Viewer{Role: "host"}))
		default:
			http.NotFound(w, r)
		}
		return
	}
	switch r.URL.Path {
	case "/api/v1/language":
		var lang string
		if json.Unmarshal(data, &lang) != nil || !validLanguage(lang) {
			failure(w, 400, game.Invalid)
			return
		}
		if err := storage.AtomicWrite(filepath.Join(a.lib.Root, "language.txt"), []byte(lang)); err != nil {
			failure(w, 500, err)
			return
		}
		a.language = lang
		a.broadcast()
		respond(w, 200, lang)
	case "/api/v1/instances":
		var create struct{ Name, VariationID string }
		if json.Unmarshal(data, &create) != nil {
			failure(w, 400, game.Invalid)
			return
		}
		data, _ = json.Marshal(game.View{"action": "create", "name": create.Name, "variationId": create.VariationID})
		if err := a.library(data); err != nil {
			failure(w, 400, err)
			return
		}
		a.broadcast()
		respond(w, 200, a.lib.List())
	case "/api/v1/exports":
		result, err := export.Save(filepath.Join(a.lib.Dir(a.lib.Active), "results"), a.session.State, data, a.defs)
		if err != nil {
			failure(w, 400, err)
			return
		}
		respond(w, 200, result)
	default:
		http.NotFound(w, r)
	}
}

func (a *App) commit(next session.Session) error {
	next.Revision++
	data, err := next.MarshalDurable()
	if err != nil {
		return err
	}
	if err = storage.AtomicWrite(filepath.Join(a.lib.Dir(a.lib.Active), "session.json"), data); err != nil {
		return err
	}
	a.session = next
	a.broadcast()
	return nil
}

func (a *App) expire() error {
	if err := a.flushPlayers(); err != nil {
		return err
	}
	next, changed, err := a.session.Expire(a.now().UnixMilli(), a.defs)
	if err != nil || !changed {
		return err
	}
	return a.commit(next)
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

func (a *App) instance(w http.ResponseWriter, r *http.Request) {
	id, tail, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/api/v1/instances/"), "/")
	cmd := game.View{"name": id}
	switch {
	case r.Method == "DELETE" && tail == "":
		cmd["action"] = "delete"
	case r.Method == "POST" && tail == "activate":
		cmd["action"] = "activate"
	case r.Method == "PATCH" && tail == "":
		var rename struct{ NewName string }
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&rename) != nil {
			failure(w, 400, game.Invalid)
			return
		}
		cmd["action"] = "rename"
		cmd["newName"] = rename.NewName
	default:
		failure(w, 405, game.Invalid)
		return
	}
	data, _ := json.Marshal(cmd)
	a.mu.Lock()
	defer a.mu.Unlock()
	if err := a.flushPlayers(); err != nil {
		failure(w, 500, err)
		return
	}
	if err := a.library(data); err != nil {
		failure(w, 400, err)
		return
	}
	a.broadcast()
	respond(w, 200, a.lib.List())
}

func validLanguage(lang string) bool {
	return lang == "en" || lang == "de" || lang == "fr" || lang == "it"
}
