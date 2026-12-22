package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"quizbox/internal/game"
	"quizbox/internal/games/bluff"
	"quizbox/internal/games/jeopardy"
	"quizbox/internal/games/listing"
	"quizbox/internal/games/ordering"
	"quizbox/internal/games/riskit"
	syncgame "quizbox/internal/games/sync"
)

func setup(t testing.TB) *App {
	t.Helper()
	root := t.TempDir()
	path := filepath.Join(root, "variations", "demo")
	if err := os.MkdirAll(path, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(path, "quiz-config.json"), []byte(`{"games":{"listing":{"questions":[{"id":"one","prompt":"Beispiele","timeLimitSeconds":2}]}}}`), 0644); err != nil {
		t.Fatal(err)
	}
	a, err := New(root, fstest.MapFS{"player.html": {Data: []byte("phone")}}, game.Registry{bluff.Definition(), riskit.Definition(), jeopardy.Definition(), ordering.Definition(), listing.Definition(), syncgame.Definition()}, "192.168.1.11", 8000)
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

func command(t testing.TB, a *App, key, body string) {
	t.Helper()
	r := request(a, "POST", "/api/v1/commands", fmt.Sprintf(`{"type":%q,"instanceName":"night","payload":%s}`, key, body), true)
	if r.Code != 200 {
		t.Fatalf("%s %d %s", key, r.Code, r.Body)
	}
}

func start(t testing.TB, a *App) {
	t.Helper()
	command(t, a, "initialize", `{"teams":[{"name":"Alpha"},{"name":"Beta"}]}`)
	if a.session.State != nil {
		t.Fatal("Lobby has a saved round")
	}
	command(t, a, "team-lobby", `{"action":"lock"}`)
	command(t, a, "session", `{"action":"begin","revision":0}`)
}

func TestLAN(t *testing.T) {
	a := setup(t)
	for path, status := range map[string]int{"/": 302, "/player": 200, "/index.html": 404, "/api/v1/session": 403, "/api/v1/commands": 403, "/api/v1/live?role=host": 403, "/quiz-content/demo/quiz-config.json": 404, "/quiz-content/demo/assets/../quiz-config.json": 404, "/quiz-logos/night/session.json": 404} {
		if got := request(a, "GET", path, "", false); got.Code != status {
			t.Errorf("%s got %d", path, got.Code)
		}
	}
	if a.JoinURL() != "http://192.168.1.11:8000" {
		t.Fatal(a.JoinURL())
	}
}

func seat(a *App, id string, team int) {
	a.session.Lobby.Members[id] = a.session.Lobby.Teams[team].ID
	a.clients[&client{viewer: game.Viewer{Role: "player", Device: id}}] = true
}
func TestConcurrentBuzz(t *testing.T) {
	a := setup(t)
	start(t, a)
	for i := range 30 {
		seat(a, fmt.Sprintf("device-%02d", i), i%2)
	}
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
			buzz := fmt.Sprintf(`{"type":"buzzer","payload":{"teamIndex":%d,"deviceId":%q,"teamsRevision":%q,"roundId":%q}}`, i%2, id, revision, round)
			if res := request(a, "POST", "/api/v1/player/commands", buzz, false); res.Code != 200 && res.Code != 409 {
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
	dir := a.lib.Dir("night")
	old := filepath.Join(dir, "state.json")
	if err := os.WriteFile(old, []byte("original"), 0644); err != nil {
		t.Fatal(err)
	}
	a.now = func() time.Time { return time.Unix(1, 0) }
	command(t, a, "listing", `{"action":"start","question":{"id":"one","prompt":"Beispiele","timeLimitSeconds":2}}`)
	b, err := New(a.lib.Root, fstest.MapFS{}, a.defs, "127.0.0.1", 8000)
	if err != nil {
		t.Fatal(err)
	}
	res := request(b, "GET", "/api/v1/snapshot", "", true)
	if !strings.Contains(res.Body.String(), `"phase":"results"`) {
		t.Fatal(res.Body)
	}
	before := b.session.Revision
	stale := request(b, "POST", "/api/v1/commands", `{"type":"session","instanceName":"night","payload":{"action":"progress","revision":0,"teams":[{"name":"Alpha"},{"name":"Beta"}],"scoreHistory":[{"scores":[0,0]}]}}`, true)
	if stale.Code != 409 || before != b.session.Revision {
		t.Fatal(stale.Body)
	}
	if data, err := os.ReadFile(old); err != nil || string(data) != "original" {
		t.Fatal("Legacy state changed")
	}
}

func TestServerOwnedScoring(t *testing.T) {
	a := setup(t)
	start(t, a)
	seat(a, "phone-123", 0)
	command(t, a, "listing", `{"action":"start","question":{"id":"one","title":"forged","timeLimitSeconds":30}}`)
	r := a.snapshot(game.Viewer{Role: "host"})["listing"].(game.View)["round"].(game.View)
	if r["title"] == "forged" {
		t.Fatal("used client question content")
	}
	id := r["id"].(string)
	player := func(key, body string) {
		t.Helper()
		resp := request(a, "POST", "/api/v1/player/commands", fmt.Sprintf(`{"type":%q,"payload":%s}`, key, body), false)
		if resp.Code != 200 {
			t.Fatalf("%s: %s", key, resp.Body)
		}
	}

	player("listing", fmt.Sprintf(`{"deviceId":"phone-123","teamIndex":0,"teamsRevision":%q,"roundId":%q,"items":["Rot"]}`, a.session.TeamRevision, id))
	command(t, a, "listing", `{"action":"lock"}`)
	command(t, a, "listing", `{"action":"decide","itemId":"t0-i0","countImpact":1}`)
	command(t, a, "listing", `{"action":"finish-review"}`)
	award := fmt.Sprintf(`{"action":"distribute","game":"listing","revision":1,"roundId":%q,"teams":[{"score":9000}]}`, id)
	command(t, a, "session", award)
	if err := a.activate("night"); err != nil {
		t.Fatal(err)
	}
	if a.session.Lobby.Teams[0].Score != 300 {
		t.Fatal(a.session.Lobby.Teams)
	}
	before := a.session.Revision
	replay := request(a, "POST", "/api/v1/commands", fmt.Sprintf(`{"instanceName":"night","type":"session","payload":%s}`, strings.Replace(award, `"revision":1`, `"revision":2`, 1)), true)
	if replay.Code != 409 || a.session.Revision != before {
		t.Fatalf("award replay: %d %s", replay.Code, replay.Body)
	}
	command(t, a, "session", `{"action":"manual","teamIndex":1,"score":-30,"revision":2}`)
	var saved struct {
		History []struct{ Scores []int } `json:"scoreHistory"`
		Events  []game.View              `json:"analyticsEvents"`
	}
	if err := json.Unmarshal(a.session.State, &saved); err != nil || len(saved.History) != 3 || len(saved.Events) != 1 || saved.History[2].Scores[1] != -30 {
		t.Fatalf("bad ledger: %s", a.session.State)
	}
}

func TestFailedCommitAndRetry(t *testing.T) {
	a := setup(t)
	start(t, a)
	original := a.lib.Root
	before := a.session.Revision
	a.lib.Root = filepath.Join(original, "missing")
	body := `{"id":"command1","instanceName":"night","type":"session","payload":{"action":"manual","teamIndex":0,"score":45,"revision":1}}`
	run := func() int { return request(a, "POST", "/api/v1/commands", body, true).Code }
	if run() != 500 || a.session.Revision != before || a.session.Lobby.Teams[0].Score != 0 {
		t.Fatal("failed write mutated state")
	}
	a.lib.Root = original
	if run() != 200 || run() != 409 || a.session.Revision != before+1 {
		t.Fatal("unexpected retry behavior")
	}
}

func TestSessionBackup(t *testing.T) {
	a := setup(t)
	start(t, a)
	dir := a.lib.Dir("night")
	old := a.session.Clone()
	old.Format = 1
	raw, err := json.Marshal(old)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(dir, "session.json"), raw, 0600); err != nil {
		t.Fatal(err)
	}
	if err = a.activate("night"); err != nil {
		t.Fatal(err)
	}
	backup, err := os.ReadFile(filepath.Join(dir, "session.v1.json"))
	if err != nil || !bytes.Equal(backup, raw) || a.session.Format != 3 {
		t.Fatal("migration did not retain original")
	}
}

func BenchmarkSnapshot50(b *testing.B) {
	a := setup(b)
	start(b, a)
	command(b, a, "listing", `{"action":"start","question":{"id":"one","timeLimitSeconds":600}}`)
	viewers := make([]game.Viewer, 50)
	for i := range viewers {
		viewers[i] = game.Viewer{Role: "player", Device: fmt.Sprintf("phone-%03d", i)}
		a.clients[&client{viewer: viewers[i]}] = true
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		for _, v := range viewers {
			if _, err := json.Marshal(a.snapshot(v)); err != nil {
				b.Fatal(err)
			}
		}
	}
}

func TestSwitchCommitsPendingPlayerChangesToOriginalInstance(t *testing.T) {
	a := setup(t)
	start(t, a)
	next := a.session.Clone()
	next.Lobby.Members = map[string]string{"device-1": next.Lobby.Teams[0].ID}
	batch := &playerBatch{next: next, done: make(chan struct{})}
	a.pending = batch
	created := request(a, "POST", "/api/v1/instances", `{"name":"second","variationId":"demo"}`, true)
	if created.Code != 200 || a.pending != nil || batch.err != nil || len(a.session.Lobby.Members) != 0 {
		t.Fatal(created.Body, batch.err)
	}
	select {
	case <-batch.done:
	default:
		t.Fatal("player still waiting for save")
	}
	activated := request(a, "POST", "/api/v1/instances/night/activate", "", true)
	if activated.Code != 200 || a.session.Lobby.Members["device-1"] != next.Lobby.Teams[0].ID {
		t.Fatal(activated.Body)
	}
}

func TestFailedPlayerBatchCanRetry(t *testing.T) {
	a := setup(t)
	start(t, a)
	original := a.lib.Root
	a.lib.Root = filepath.Join(original, "missing")
	run := func() int {
		return request(a, "POST", "/api/v1/player/commands", `{"id":"join","type":"team-lobby","payload":{"deviceId":"device-1","action":"select","teamIndex":0}}`, false).Code
	}
	if run() != 500 || len(a.session.Lobby.Members) != 0 {
		t.Fatal("failed player write changed state")
	}
	a.lib.Root = original
	if run() != 200 || len(a.session.Lobby.Members) != 1 {
		t.Fatal("retry failed")
	}
}

func TestLanguagePreference(t *testing.T) {
	a := setup(t)
	const path = "/api/v1/language"
	check := func(a *App, want string) {
		t.Helper()
		w := request(a, "GET", path, "", false)
		if w.Code != 200 || strings.TrimSpace(w.Body.String()) != `"`+want+`"` || a.liveSnapshot(game.Viewer{Role: "player"})["language"] != want {
			t.Fatalf("expected %s, got %d %s", want, w.Code, w.Body)
		}
	}
	check(a, "en")
	if w := request(a, "POST", path, `"de"`, false); w.Code != 403 {
		t.Fatal(w.Code)
	}
	if w := request(a, "POST", path, `"xx"`, true); w.Code != 400 {
		t.Fatal(w.Code)
	}
	check(a, "en")
	if w := request(a, "POST", path, `"it"`, true); w.Code != 200 {
		t.Fatal(w.Code)
	}
	check(a, "it")
	restored, err := New(a.lib.Root, fstest.MapFS{}, a.defs, "192.168.1.11", 8000)
	if err != nil {
		t.Fatal(err)
	}
	check(restored, "it")
}
