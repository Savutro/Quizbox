package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"quizbox/internal/game"
	"quizbox/internal/games/jeopardy"
	"quizbox/internal/games/listing"
	"quizbox/internal/games/ordering"
	syncgame "quizbox/internal/games/sync"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"
)

func setup(t *testing.T) *App {
	t.Helper()
	root := t.TempDir()
	path := filepath.Join(root, "variations", "demo")
	if err := os.MkdirAll(path, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(path, "quiz-config.json"), []byte("{}"), 0644); err != nil {
		t.Fatal(err)
	}
	a, err := New(root, fstest.MapFS{"player.html": {Data: []byte("phone")}}, game.Registry{jeopardy.Definition(), ordering.Definition(), listing.Definition(), syncgame.Definition()}, "192.168.1.11", 8000)
	if err != nil {
		t.Fatal(err)
	}
	if err = a.library([]byte(`{"action":"create","name":"night","variationId":"demo"}`)); err != nil {
		t.Fatal(err)
	}
	return a
}

func request(a *App, method, path, body string, local bool) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
	if local {
		r.RemoteAddr = "127.0.0.1:9999"
	}
	w := httptest.NewRecorder()
	a.ServeHTTP(w, r)
	return w
}

func command(t *testing.T, a *App, key, body string) {
	t.Helper()
	r := request(a, "POST", "/api/host/commands", fmt.Sprintf(`{"type":%q,"instanceName":"night","payload":%s}`, key, body), true)
	if r.Code != 200 {
		t.Fatalf("%s %d %s", key, r.Code, r.Body)
	}
}

func start(t *testing.T, a *App) {
	t.Helper()
	command(t, a, "initialize", `{"teams":[{"name":"Alpha"},{"name":"Beta"}]}`)
	if a.session.State != nil {
		t.Fatal("Lobby has a saved round")
	}
	command(t, a, "team-lobby", `{"action":"lock"}`)
	command(t, a, "state", `{"revision":1,"newGame":true,"teams":[{"name":"Alpha"},{"name":"Beta"}],"scoreHistory":[{"scores":[0,0]}]}`)
}

func TestLAN(t *testing.T) {
	a := setup(t)
	for path, status := range map[string]int{"/": 302, "/player": 200, "/index.html": 404, "/api/state": 403, "/api/host/commands": 403, "/ws/live?role=host": 403, "/quiz-content/demo/quiz-config.json": 404, "/quiz-content/demo/assets/../quiz-config.json": 404, "/quiz-logos/night/session.json": 404} {
		if got := request(a, "GET", path, "", false); got.Code != status {
			t.Errorf("%s got %d", path, got.Code)
		}
	}
	if a.JoinURL() != "http://192.168.1.11:8000" {
		t.Fatal(a.JoinURL())
	}
}

func TestConcurrentBuzz(t *testing.T) {
	a := setup(t)
	start(t, a)
	command(t, a, "buzzer", `{"action":"open","questionId":"0:0"}`)
	v := a.snapshot(game.Viewer{Role: "display"})
	round := v["buzzer"].(game.View)["round"].(game.View)["id"]
	revision := a.session.TeamRevision
	var wg sync.WaitGroup
	for i := range 30 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			id := fmt.Sprintf("device-%02d", i)
			selectTeam := fmt.Sprintf(`{"type":"team-lobby","payload":{"action":"select","teamIndex":%d,"deviceId":%q}}`, i%2, id)
			if res := request(a, "POST", "/api/player/commands", selectTeam, false); res.Code != 200 {
				t.Error(res.Body)
				return
			}
			buzz := fmt.Sprintf(`{"type":"buzzer","payload":{"teamIndex":%d,"deviceId":%q,"teamsRevision":%q,"roundId":%q}}`, i%2, id, revision, round)
			if res := request(a, "POST", "/api/player/commands", buzz, false); res.Code != 200 && res.Code != 409 {
				t.Error(res.Body)
			}
		}()
	}
	wg.Wait()
	v = a.snapshot(game.Viewer{Role: "display"})
	got := v["buzzer"].(game.View)["round"].(game.View)["buzzes"].([]jeopardy.Buzz)
	if len(got) != 2 || got[0].Index == got[1].Index {
		t.Fatal(got)
	}
	data, _ := json.Marshal(v)
	if bytes.Contains(data, []byte("device-")) {
		t.Fatal("Leaked device")
	}
}

func TestRestoreAndExpire(t *testing.T) {
	a := setup(t)
	start(t, a)
	dir := a.lib.dir("night")
	old := filepath.Join(dir, "state.json")
	if err := os.WriteFile(old, []byte("original"), 0644); err != nil {
		t.Fatal(err)
	}
	a.now = func() time.Time { return time.Unix(1, 0) }
	command(t, a, "listing", `{"action":"start","question":{"id":"one","timeLimitSeconds":2}}`)
	b, err := New(a.lib.Root, fstest.MapFS{}, a.defs, "127.0.0.1", 8000)
	if err != nil {
		t.Fatal(err)
	}
	res := request(b, "GET", "/api/host/snapshot", "", true)
	if !strings.Contains(res.Body.String(), `"phase":"results"`) {
		t.Fatal(res.Body)
	}
	before := b.session.Revision
	stale := request(b, "POST", "/api/host/commands", `{"type":"state","instanceName":"night","payload":{"revision":1,"teams":[{"name":"Alpha"},{"name":"Beta"}],"scoreHistory":[{"scores":[0,0]}]}}`, true)
	if stale.Code != 409 || before != b.session.Revision {
		t.Fatal(stale.Body)
	}
	if data, err := os.ReadFile(old); err != nil || string(data) != "original" {
		t.Fatal("Legacy state changed")
	}
}
