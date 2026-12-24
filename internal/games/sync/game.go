package sync

import (
	"fmt"
	"maps"
	"slices"
	"strconv"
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

	Members        []Member
	Devices, Votes map[string]string
	Locked         bool
}

func (g Game) CloneModule() game.Module {
	g.Members = slices.Clone(g.Members)
	g.Completed = slices.Clone(g.Completed)
	g.Question.Items = slices.Clone(g.Question.Items)
	g.Rotation.Turns = maps.Clone(g.Rotation.Turns)
	g.Devices = maps.Clone(g.Devices)
	g.Votes = maps.Clone(g.Votes)
	return &g
}

func fresh() *Game { return &Game{Members: []Member{}, Devices: map[string]string{}} }

func Definition() game.Definition {
	return game.Definition{Timed: true, Validate: validateConfig, Label: "Sync Up", ID: "sync", Channel: "sync", Logo: "Logo_Sync_Up.svg", New: func() game.Module { return fresh() }}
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

func teamID(i int) string { return strconv.Itoa(i) }
func (g *Game) player(ctx game.Context, c command) error {
	if ctx.Team < 0 || ctx.Team >= len(ctx.Teams) {
		return game.Stale
	}
	id := g.Devices[ctx.Device]
	if c.Action == "vote" {
		if g.Phase != "active" || ctx.Now >= g.Deadline || c.RoundID != g.ID || !g.Rotation.Has(ctx.Team, id) || !g.canSelect(ctx.Team, c.SelectedParticipantID) {
			return game.Stale
		}
		g.Votes[id] = c.SelectedParticipantID
		return nil
	}
	name := strings.TrimSpace(c.Name)
	if g.Locked || c.Action != "register" || name == "" || utf8.RuneCountInString(name) > 40 || ctx.Revision != c.TeamsRevision {
		return game.Invalid
	}
	team := teamID(ctx.Team)
	for _, m := range g.members(team) {
		if m.ID != id && strings.EqualFold(m.Name, name) {
			return game.Invalid
		}
	}
	if id == "" {
		id = game.ID()
		g.Devices[ctx.Device] = id
	} else {
		g.remove(id)
	}
	g.Members = append(g.Members, Member{id, name, team, false})
	return nil
}
func (g *Game) remove(id string) {
	g.Members = slices.DeleteFunc(g.Members, func(m Member) bool { return m.ID == id })
}

type command struct {
	game.Command
	Name, ParticipantID, SelectedParticipantID string
	TimeLimitSeconds                           int
}

// A locked roster cannot change, so reconnecting does not change the mode.
func (g *Game) roster(size int) ([][]string, string) {
	groups := make([][]string, size)
	mode := "team"
	if size == 0 || len(g.Members) < 2 {
		return nil, "pending"
	}
	for i := range groups {
		for _, m := range g.members(teamID(i)) {
			groups[i] = append(groups[i], m.ID)
		}
		switch len(groups[i]) {
		case 0:
			return nil, "pending"
		case 1:
			mode = "room"
		}
	}
	return groups, mode
}

// In room mode exactly one voter occupies each team seat. The entire
// registered roster remains selectable, including people between turns.
func (g *Game) roomVote() bool {
	return len(g.Rotation.Active) > 1 && len(g.Rotation.Active[0]) == 1
}

func (g *Game) canSelect(team int, id string) bool {
	if !g.roomVote() {
		return g.Rotation.Has(team, id)
	}
	return slices.ContainsFunc(g.Members, func(m Member) bool { return m.ID == id })
}

func (g *Game) Apply(ctx game.Context, base game.Command) error {
	c := command{Command: base}
	if err := base.Fields(&c); err != nil {
		return err
	}
	c.Command = base
	if ctx.Role == "player" {
		return g.player(ctx, c)
	}
	switch c.Action {
	case "delete-participant":
		if g.Locked {
			return game.Invalid
		}
		g.remove(c.ParticipantID)
		maps.DeleteFunc(g.Devices, func(_ string, id string) bool { return id == c.ParticipantID })
	case "seed-test-players":
		if g.Locked {
			return game.Invalid
		}
		for i := range ctx.Teams {
			for j := len(g.members(teamID(i))); j < 2; j++ {
				g.Members = append(g.Members, Member{game.ID(), fmt.Sprintf("Test %d.%d", i+1, j+1), teamID(i), true})
			}
		}
	case "lock-roster":
		if _, mode := g.roster(len(ctx.Teams)); mode == "pending" {
			return game.Invalid
		}
		g.Locked = true
	case "unlock-roster":
		if g.ID != "" {
			return game.Invalid
		}
		g.Locked = false
	case "prepare":
		groups, mode := g.roster(len(ctx.Teams))
		if mode == "pending" || !g.Locked {
			return game.Invalid
		}
		if err := g.Start(ctx, c.Question); err != nil {
			return err
		}
		if mode == "room" {
			g.Rotation.Pick(groups, 1)
			g.Question.TimeLimitSeconds = 15
		} else {
			g.Rotation.Pick(groups, c.Question.MaxParticipants)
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
			team, _ := strconv.Atoi(m.Team)
			if m.Test && g.Rotation.Has(team, m.ID) {
				if g.roomVote() {
					g.Votes[m.ID] = g.Members[0].ID
				} else {
					g.Votes[m.ID] = g.Rotation.Active[team][0]
				}
			}
		}
	default:
		return g.Control(c.Command, g.Phase == "results")
	}
	return nil
}
func (g Game) LocksTeams() bool { return g.Locked }

// A single vote never makes a favourite, even when everyone picks differently.
func (g *Game) roomTally() (map[string]int, int) {
	counts := map[string]int{}
	highest := 0
	for _, ids := range g.Rotation.Active {
		if target := g.Votes[ids[0]]; target != "" {
			counts[target]++
			highest = max(highest, counts[target])
		}
	}
	return counts, highest
}

func (g *Game) results() ([]game.View, []int) {
	results := []game.View{}
	points := make([]int, len(g.Rotation.Active))
	if g.roomVote() {
		counts, highest := g.roomTally()
		for i, ids := range g.Rotation.Active {
			voter := ids[0]
			target := g.Votes[voter]
			hit := highest >= 2 && counts[target] == highest
			if hit {
				points[i] = g.Question.MaxPoints
			}
			results = append(results, game.View{"syncTeamId": teamID(i), "synced": hit, "points": points[i], "votes": []game.View{{"participantId": voter, "selectedParticipantId": target}}})
		}
		return results, points
	}
	for i, members := range g.Rotation.Active {
		votes := []game.View{}
		freq := map[string]int{}
		matched := 0
		for _, id := range members {
			vote := g.Votes[id]
			if vote != "" {
				matched += freq[vote]
				freq[vote]++
			}
			votes = append(votes, game.View{"participantId": id, "selectedParticipantId": vote})
		}
		total := len(members) * (len(members) - 1) / 2
		// With n equally likely choices, a random pair agrees 1/n of the time.
		n := len(members)
		if n > 1 {
			scale := (n - 1) * total
			points[i] = (max(0, n*matched-total)*g.Question.MaxPoints + scale/2) / scale
		}
		results = append(results, game.View{"syncTeamId": teamID(i), "synced": matched == total, "points": points[i], "votes": votes})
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
	_, mode := g.roster(len(ctx.Teams))
	v["votingMode"] = mode
	v["participants"] = g.Members
	teams := []Team{}
	for i, name := range ctx.Teams {
		teams = append(teams, Team{teamID(i), name, []int{i}})
	}
	v["syncTeams"] = teams
	d["activeIds"] = g.Rotation.Active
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
	d["maxPoints"] = g.Question.MaxPoints
	if g.Phase == "results" || g.Phase == "distributed" {
		d["results"], _ = g.results()
		if g.roomVote() {
			counts, highest := g.roomTally()
			favourites := []string{}
			for _, m := range g.Members {
				if highest >= 2 && counts[m.ID] == highest {
					favourites = append(favourites, m.ID)
				}
			}
			d["voteCounts"] = counts
			d["favouriteIds"] = favourites
		}
	}
	return v
}

func (g *Game) Analytics(points []int) game.View {
	teams := make([]game.View, len(points))
	for i, p := range points {
		teams[i] = game.View{"teamIndex": i, "syncTeamId": teamID(i), "synced": p == g.Question.MaxPoints, "points": p}
	}
	mode := "team"
	if g.roomVote() {
		mode = "room"
	}
	return game.View{"votingMode": mode, "questionId": g.QuestionID, "prompt": g.Question.Prompt, "teams": teams}
}
