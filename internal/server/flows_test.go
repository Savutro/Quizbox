package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"quizbox/internal/game"
	"quizbox/internal/session"
)

func TestLibraryLifecycle(t *testing.T) {
	a := setup(t)
	start(t, a)
	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{"GET", "info", "", 200}, {"GET", "library", "", 200}, {"GET", "session", "", 200},
		{"POST", "instances", `{"name":"night","variationId":"demo"}`, 400},
		{"PATCH", "instances/night", `{"newName":"../oops"}`, 400},
		{"PATCH", "instances/night", `{"newName":"renamed"}`, 200},
		{"GET", "session?instance=night", "", 409},
		{"POST", "instances/night/activate", "", 400},
		{"POST", "instances/renamed/activate", "", 200},
		{"GET", "session", "", 200},
		{"DELETE", "instances/renamed", "", 200},
		{"GET", "session", "", 404},
		{"GET", "instances/renamed", "", 405},
		{"POST", "exports", "{}", 400},
	} {
		r := request(a, tc.method, "/api/v1/"+tc.path, tc.body, true)
		if r.Code != tc.status {
			t.Fatalf("%s %s: %d %s", tc.method, tc.path, r.Code, r.Body)
		}
	}
	matches, err := filepath.Glob(filepath.Join(a.lib.Dir(""), ".removed-*", "session.json"))
	if err != nil || len(matches) != 1 {
		t.Fatal(matches, err)
	}
}

func TestLobbyEdits(t *testing.T) {
	a := setup(t)
	command(t, a, "initialize", `{"teams":[{"name":"Alpha"}]}`)
	player := func(device, action, id, name, color string, status int) {
		t.Helper()
		body := fmt.Sprintf(`{"type":"team-lobby","payload":{"action":%q,"deviceId":%q,"teamId":%q,"name":%q,"color":%q}}`, action, device, id, name, color)
		if r := request(a, "POST", "/api/v1/player/commands", body, false); r.Code != status {
			t.Fatalf("%s: %d %s", action, r.Code, r.Body)
		}
	}
	player("device-1", "create", "", "alpha", "", 400)
	player("device-1", "create", "", "Bravo", "", 200)
	id := a.session.Lobby.Teams[1].ID
	player("device-1", "create", "", "Charlie", "", 400)
	player("device-2", "set-color", id, "", "sun", 400)
	player("device-2", "join", id, "", "", 200)
	player("device-1", "set-color", id, "", "sun", 400)
	player("device-1", "set-color", id, "", "cyan", 200)
	player("device-1", "lock", "", "", "", 400)
	command(t, a, "team-lobby", fmt.Sprintf(`{"action":"rename","teamId":%q,"name":"Charlie"}`, id))
	command(t, a, "team-lobby", `{"action":"lock"}`)
	player("device-2", "join", id, "", "", 409)
	command(t, a, "team-lobby", `{"action":"unlock"}`)
	command(t, a, "team-lobby", fmt.Sprintf(`{"action":"remove","teamId":%q}`, id))
	if len(a.session.Lobby.Members) != 0 || len(a.session.Lobby.Teams) != 1 {
		t.Fatal(a.session.Lobby)
	}
}

func TestBoardProgressAndAwards(t *testing.T) {
	a := setup(t)
	demo, err := os.ReadFile("../../quiz-data/variations/beispiel-quiz/quiz-config.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(a.lib.Config("demo"), demo, 0644); err != nil {
		t.Fatal(err)
	}
	if err = a.activate("night"); err != nil {
		t.Fatal(err)
	}
	start(t, a)
	bad := func(payload string, code int) {
		t.Helper()
		before := a.session.Revision
		r := request(a, "POST", "/api/v1/commands", `{"type":"session","instanceName":"night","payload":`+payload+"}", true)
		if r.Code != code || before != a.session.Revision {
			t.Fatal(r.Code, r.Body)
		}
	}
	for _, invalid := range []string{`"usedTiles":["0:0extra"]`, `"usedTiles":["0:0","0:0"]`, `"shownRuleGameIds":["missing"]`, `"activeQuestion":{"rowIndex":-1}`, `"scoreHistoryGame":"missing"`} {
		bad(`{"action":"progress","revision":1,`+invalid+"}", 400)
	}
	command(t, a, "session", `{"action":"progress","revision":1,"activeQuestion":{"categoryIndex":0,"rowIndex":0},"usedTiles":["0:0"],"shownRuleGameIds":["jeopardy"]}`)
	command(t, a, "buzzer", `{"action":"open","questionId":"0:0"}`)
	v := game.Viewer{Role: "player", Device: "device-1"}
	round := a.snapshot(v)["buzzer"].(game.View)["round"].(game.View)["id"]
	for _, e := range []session.Envelope{
		{Type: "team-lobby", Payload: json.RawMessage(`{"action":"select","teamIndex":0}`)},
		{Type: "buzzer", Payload: json.RawMessage(fmt.Sprintf(`{"teamIndex":0,"teamsRevision":%q,"roundId":%q}`, a.session.TeamRevision, round))},
	} {
		if _, err := a.playerCommand(v, e); err != nil {
			t.Fatal(err)
		}
	}
	bad(`{"action":"question","revision":2,"teamIndex":0,"roundId":"1:0","sign":1}`, 409)
	command(t, a, "session", `{"action":"question","revision":2,"teamIndex":0,"roundId":"0:0","sign":1}`)
	var ledger session.Ledger
	if err = json.Unmarshal(a.session.State, &ledger); err != nil || ledger.Teams[0].Score != 100 || len(ledger.Events) != 1 {
		t.Fatal(ledger, err)
	}
}

func TestLivePresenceAndDisconnect(t *testing.T) {
	a := setup(t)
	start(t, a)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	server := httptest.NewServer(a)
	defer server.Close()
	go a.Run(ctx)
	connect := func(query string) *websocket.Conn {
		t.Helper()
		c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(server.URL, "http")+"/api/v1/live?"+query, nil)
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	host := connect("role=host")
	defer host.CloseNow()
	expectedRevision := a.session.Revision
	read := func(c *websocket.Conn) uint64 {
		t.Helper()
		var frame struct {
			Data struct {
				PresenceRevision uint64
				Revision         int
			}
		}
		if err := wsjson.Read(ctx, c, &frame); err != nil {
			t.Fatal(err)
		}
		if frame.Data.Revision != expectedRevision {
			t.Fatal("presence changed the game revision")
		}
		return frame.Data.PresenceRevision
	}
	initial := read(host)
	player := connect("role=player&deviceId=device-1")
	defer player.CloseNow()
	joined := read(player)
	if joined <= initial {
		t.Fatal("presence did not advance")
	}
	for read(host) < joined {
	}
	player.CloseNow()
	for read(host) <= joined {
	}
}

func TestPresentationAndReset(t *testing.T) {
	a := setup(t)
	start(t, a)
	command(t, a, "presentation", `{"screen":"hub","teams":[{"score":999}]}`)
	data, err := json.Marshal(a.liveSnapshot(game.Viewer{Role: "display"})["presentation"])
	if err != nil || strings.Contains(string(data), `"score":999`) {
		t.Fatal(string(data), err)
	}
	command(t, a, "reset", "{}")
	if a.session.State != nil || len(a.session.Lobby.Teams) != 2 {
		t.Fatal("reset lost lobby or retained scores")
	}
	if err := a.activate("night"); err != nil || a.session.State != nil {
		t.Fatal(err)
	}
}
