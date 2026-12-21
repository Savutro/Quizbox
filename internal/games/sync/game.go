package sync

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"unicode/utf8"

	"quizbox/internal/game"
)

type Team struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Indices []int  `json:"quizTeamIndices"`
}

type Member struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Team string `json:"syncTeamId"`
	Test bool   `json:"isTest"`
}

type Game struct {
	game.Round
	Teams          []Team
	Members        []Member
	Devices, Votes map[string]string
	Locked         bool
}

func (g Game) CloneModule() game.Module {
	g.Teams = slices.Clone(g.Teams)
	for i := range g.Teams {
		g.Teams[i].Indices = slices.Clone(g.Teams[i].Indices)
	}
	g.Members = slices.Clone(g.Members)
	g.Completed = slices.Clone(g.Completed)
	g.Question.Items = slices.Clone(g.Question.Items)
	g.Devices = maps.Clone(g.Devices)
	g.Votes = maps.Clone(g.Votes)
	return &g
}

func fresh() *Game { return &Game{Teams: []Team{}, Members: []Member{}, Devices: map[string]string{}} }

func Definition() game.Definition {
	return game.Definition{Timed: true, Validate: validateConfig, Label: "Sync Up", ID: "sync", Channel: "sync", Logo: "Logo_Sync_Up.webp", New: func() game.Module { return fresh() }}
}

func (g *Game) Expire(now int64) bool {
	if g.Phase != "active" || now < g.Deadline {
		return false
	}
	g.Phase = "results"
	return true
}

func (g *Game) members(team string) []Member {
	var out []Member
	for _, p := range g.Members {
		if p.Team == team {
			out = append(out, p)
		}
	}
	return out
}

func (g *Game) player(ctx game.Context, c command) error {
	id := g.Devices[ctx.Device]
	own := slices.IndexFunc(g.Members, func(m Member) bool { return m.ID == id })
	if c.Action == "vote" {
		if g.Phase != "active" || g.ID != c.RoundID || own < 0 || ctx.Now >= g.Deadline {
			return game.Stale
		}
		for _, p := range g.Members {
			if p.Team == g.Members[own].Team && p.ID == c.SelectedParticipantID {
				g.Votes[id] = p.ID
				return nil
			}
		}
		return game.Invalid
	}
	name := strings.TrimSpace(c.Name)
	if g.Locked || name == "" || utf8.RuneCountInString(name) > 40 {
		return game.Invalid
	}
	team := -1
	for i, t := range g.Teams {
		if t.ID == c.SyncTeamID {
			team = i
		}
		if (c.Action == "create" || c.Action == "rename" && t.ID != c.SyncTeamID) && strings.EqualFold(t.Name, name) {
			return game.Invalid
		}
	}
	if c.Action == "create" {
		g.Teams = append(g.Teams, Team{game.ID(), name, []int{}})
		return nil
	}
	if team < 0 {
		return game.Invalid
	}
	switch c.Action {
	case "rename":
		if own < 0 || g.Members[own].Team != c.SyncTeamID {
			return game.Invalid
		}
		g.Teams[team].Name = name
	case "register":
		if c.TeamsRevision != ctx.Revision {
			return game.Stale
		}
		for _, p := range g.members(c.SyncTeamID) {
			if p.ID != id && strings.EqualFold(p.Name, name) {
				return game.Invalid
			}
		}
		if own < 0 {
			id = game.ID()
			g.Devices[ctx.Device] = id
			own = len(g.Members)
			g.Members = append(g.Members, Member{})
		}
		g.Members[own] = Member{id, name, c.SyncTeamID, false}
	default:
		return game.Invalid
	}
	return nil
}

type command struct {
	game.Command
	Name, SyncTeamID, ParticipantID, SelectedParticipantID string
	QuizTeamIndex, TimeLimitSeconds                        int
}

func (g *Game) Apply(ctx game.Context, base game.Command) error {
	c := command{Command: base, QuizTeamIndex: -1}
	if err := base.Fields(&c); err != nil {
		return err
	}
	c.Command = base

	if ctx.Role == "player" {
		return g.player(ctx, c)
	}
	switch c.Action {
	case "standard-distribution", "reset-game":
		*g = *fresh()
		if c.Action == "standard-distribution" {
			for i, name := range ctx.Teams {
				g.Teams = append(g.Teams, Team{game.ID(), name, []int{i}})
			}
		}
	case "delete-participant":
		if g.Locked {
			return game.Invalid
		}
		idx := slices.IndexFunc(g.Members, func(m Member) bool { return m.ID == c.ParticipantID })
		if idx < 0 {
			return game.Invalid
		}
		g.Members = slices.Delete(g.Members, idx, idx+1)
		for device, id := range g.Devices {
			if id == c.ParticipantID {
				delete(g.Devices, device)
			}
		}
	case "map-quiz-team", "delete-sync-team":
		idx := slices.IndexFunc(g.Teams, func(t Team) bool { return t.ID == c.SyncTeamID })
		if idx < 0 || g.Locked {
			return game.Invalid
		}
		if c.Action == "delete-sync-team" {
			g.Teams = slices.Delete(g.Teams, idx, idx+1)
			removed := map[string]bool{}
			g.Members = slices.DeleteFunc(g.Members, func(m Member) bool {
				if m.Team != c.SyncTeamID {
					return false
				}
				removed[m.ID] = true
				return true
			})
			maps.DeleteFunc(g.Devices, func(_ string, id string) bool { return removed[id] })
			return nil
		}
		n := c.QuizTeamIndex
		if n < 0 || n >= len(ctx.Teams) {
			return game.Invalid
		}
		for i, t := range g.Teams {
			g.Teams[i].Indices = slices.DeleteFunc(t.Indices, func(k int) bool { return k == n })
		}
		g.Teams[idx].Indices = append(g.Teams[idx].Indices, n)
	case "seed-test-players":
		if g.Locked {
			return game.Invalid
		}
		for i, t := range g.Teams {
			if len(g.members(t.ID)) == 0 {
				for j := range 2 {
					g.Members = append(g.Members, Member{game.ID(), fmt.Sprintf("Test %d.%d", i+1, j+1), t.ID, true})
				}
			}
		}
	case "lock-roster":
		n := 0
		for _, t := range g.Teams {
			if (len(t.Indices) == 0) != (len(g.members(t.ID)) == 0) {
				return game.Invalid
			}
			n += len(t.Indices)
		}
		if n != len(ctx.Teams) || n == 0 {
			return game.Invalid
		}
		g.Locked = true
	case "unlock-roster":
		if g.ID != "" || len(g.Completed) > 0 {
			return game.Invalid
		}
		g.Locked = false
	case "prepare":
		if !g.Locked {
			return game.Invalid
		}
		if err := g.Start(ctx, c.Question); err != nil {
			return err
		}
		g.Phase = "prepared"
		g.Deadline = 0
		g.Votes = map[string]string{}
	case "start":
		if g.Phase != "prepared" || c.TimeLimitSeconds <= 0 || c.TimeLimitSeconds > 86400 {
			return game.Invalid
		}
		g.Phase = "active"
		g.Question.TimeLimitSeconds = c.TimeLimitSeconds
		g.Deadline = ctx.Now + int64(c.TimeLimitSeconds)*1000
	case "vote-test-players":
		if g.Phase != "active" {
			return game.Invalid
		}
		for _, m := range g.Members {
			if m.Test {
				g.Votes[m.ID] = g.members(m.Team)[0].ID
			}
		}
	default:
		return g.Control(c.Command, g.Phase == "results")
	}
	return nil
}

func (g *Game) results() ([]game.View, []int) {
	results := []game.View{}
	points := []int{}
	for _, t := range g.Teams {
		members := g.members(t.ID)
		if len(members) == 0 {
			continue
		}
		target := g.Votes[members[0].ID]
		synced := target != ""
		votes := []game.View{}
		for _, m := range members {
			vote := g.Votes[m.ID]
			synced = synced && vote == target
			votes = append(votes, game.View{"participantId": m.ID, "selectedParticipantId": vote})
		}
		score := 0
		if synced {
			score = g.Question.PointsPerSync
		} else {
			target = ""
		}
		for _, i := range t.Indices {
			for len(points) <= i {
				points = append(points, 0)
			}
			points[i] = score
		}
		results = append(results, game.View{"syncTeamId": t.ID, "synced": synced, "points": score, "selectedParticipantId": target, "votes": votes})
	}
	return results, points
}

func (g *Game) Points() ([]int, error) {
	if g.Phase != "results" {
		return nil, game.Invalid
	}
	_, p := g.results()
	return p, nil
}

func (g *Game) Snapshot(ctx game.Context) game.View {
	v, d := g.View(ctx)
	v["participants"] = g.Members
	v["syncTeams"] = g.Teams
	v["rosterLocked"] = g.Locked
	online := []string{}
	for device, id := range g.Devices {
		if ctx.Online[device] {
			online = append(online, id)
		}
	}
	slices.Sort(online)
	if ctx.Role != "display" {
		v["connectedParticipantIds"] = online
	}
	if id := g.Devices[ctx.Device]; ctx.Role == "player" && id != "" {
		v["selfParticipantId"] = id
		d["ownSelectionId"] = g.Votes[id]
	}
	d["submittedCount"] = len(g.Votes)
	d["pointsPerSync"] = g.Question.PointsPerSync
	if g.Phase == "results" || g.Phase == "distributed" {
		d["results"], _ = g.results()
	}
	return v
}

func (g *Game) Analytics(points []int) game.View {
	teams := make([]game.View, len(points))
	for _, t := range g.Teams {
		for _, i := range t.Indices {
			teams[i] = game.View{"teamIndex": i, "syncTeamId": t.ID, "synced": points[i] > 0, "points": points[i]}
		}
	}
	return game.View{"questionId": g.QuestionID, "prompt": g.Question.Prompt, "teams": teams}
}
