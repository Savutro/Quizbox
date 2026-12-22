// Package game defines the contract between the session and game modules.
package game

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"slices"
)

type View map[string]any
type Viewer struct {
	Role, Device    string
	Team, Connected int
	Online          map[string]bool
	Disconnected    map[string]int64
}

type Context struct {
	Viewer
	Teams    []string
	Groups   [][]string
	Scores   []int
	Revision string
	Now      int64
}

type Settings struct {
	VoteSeconds, CorrectPoints, GuessPoints, FoolPoints, FoolCap int
	Bank, MinBid, Step, MaxBid, ExtensionSeconds, AnswerSeconds  int
	Cooldown                                                     *bool
}
type Question struct {
	ID, Title, Prompt, ScoringMode               string
	TimeLimitSeconds, MaxPoints, MaxParticipants int
	Items                                        []string
	Answer, Explanation, Clue, AnswerTranslation string
	Decoys                                       []string
	Settings                                     Settings
}

type Command struct {
	Raw                                                  json.RawMessage `json:"-"`
	Action, DeviceID, TeamsRevision, QuestionID, RoundID string
	TeamIndex                                            int
	Question                                             Question
}

// Fields decodes a module's extension of the common command envelope.
func (c Command) Fields(target any) error {
	if len(c.Raw) > 0 && json.Unmarshal(c.Raw, target) != nil {
		return Invalid
	}
	return nil
}

// Cloner optionally replaces the JSON round trip on frequently updated games.
// The returned module must own all collections that Apply or Expire can mutate.
type Cloner interface{ CloneModule() Module }

type Module interface {
	Apply(Context, Command) error
	Snapshot(Context) View
	Expire(now int64) bool
}

type Definition struct {
	Timed                    bool
	ID, Channel, Logo, Label string
	Validate                 func(json.RawMessage) error
	New                      func() Module
}

type Registry []Definition

var Invalid = errors.New("Ungültige Aktion oder Runde.")
var Stale = errors.New("Die Runde oder die Teamliste wurde geändert.")

func ID() string { return rand.Text() }

func Decode(data json.RawMessage) (Command, error) {
	c := Command{Raw: data, TeamIndex: -1}
	err := json.Unmarshal(data, &c)
	return c, err
}

// Round holds only the fields shared by timed games.
type Round struct {
	Rotation              Rotation
	ID, QuestionID, Phase string
	Question              Question
	Deadline              int64
	Completed             []string
}

func (r *Round) Start(ctx Context, q Question) error {
	if r.ID != "" || q.ID == "" || q.TimeLimitSeconds < 1 || q.TimeLimitSeconds > 86400 || slices.Contains(r.Completed, q.ID) || len(ctx.Teams) == 0 {
		return Invalid
	}
	r.ID = ID()
	r.QuestionID = q.ID
	r.Question = q
	r.Phase = "active"
	r.Deadline = ctx.Now + int64(q.TimeLimitSeconds)*1000
	return nil
}

func (r *Round) Active(ctx Context, c Command) bool {
	return r.Phase == "active" && r.ID == c.RoundID && ctx.Now < r.Deadline && c.TeamsRevision == ctx.Revision && c.TeamIndex == ctx.Team && ctx.Team >= 0 && ctx.Team < len(ctx.Teams)
}

func (r *Round) Control(c Command, ready bool) error {
	switch c.Action {
	case "configure":
		return nil
	case "reopen-question":
		i := slices.Index(r.Completed, c.QuestionID)
		if r.ID != "" || i < 0 {
			return Invalid
		}
		r.Completed = slices.Delete(r.Completed, i, i+1)
	case "confirm-distribution":
		if !ready || r.ID == "" || r.Phase == "distributed" {
			return Invalid
		}
		r.Phase = "distributed"
		r.Completed = append(r.Completed, r.QuestionID)
	case "cancel", "close":
		if r.ID == "" || (c.Action == "close") != (r.Phase == "distributed") {
			return Invalid
		}
		*r = Round{Completed: r.Completed, Rotation: r.Rotation}
	default:
		return Invalid
	}
	return nil
}

func (r Round) View(ctx Context) (View, View) {
	v := View{"teams": ctx.Teams, "teamsRevision": ctx.Revision, "connectedTeamCount": ctx.Connected, "completedQuestionIds": append([]string{}, r.Completed...), "round": nil}
	d := View{"id": r.ID, "questionId": r.QuestionID, "title": r.Question.Title, "prompt": r.Question.Prompt, "timeLimitSeconds": r.Question.TimeLimitSeconds, "deadlineAt": r.Deadline, "phase": r.Phase}
	if r.ID != "" {
		v["round"] = d
	}
	return v, d
}

// Scorable games calculate awards from committed answers. The coordinator
// confirms the award only after preparing the corresponding score change.
type Scorable interface {
	Module
	RoundID() string
	Points() ([]int, error)
	Analytics(points []int) View
}

func (r Round) RoundID() string { return r.ID }

type AnswerRecorder interface {
	Answer(team int, question, category string, points int) View
}

func (r Round) Due(now int64) bool { return r.Phase == "active" && now >= r.Deadline }
func (r Round) LocksTeams() bool   { return r.ID != "" && r.Phase != "distributed" }
