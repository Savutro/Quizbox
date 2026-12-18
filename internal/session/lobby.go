package session

import (
	_ "embed"
	"encoding/json"
	"slices"
	"strings"

	"quizbox/internal/game"
)

//go:embed colors.json
var palette json.RawMessage

type LobbyTeam struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Color    string `json:"color"`
	Score    int    `json:"currentScore"`
	Starting int    `json:"startingScore"`
	Owner    string `json:"owner,omitempty"`
}

type Lobby struct {
	Phase   string
	Teams   []LobbyTeam
	Members map[string]string
}

func (l Lobby) TeamIndex(id string) int {
	return slices.IndexFunc(l.Teams, func(t LobbyTeam) bool { return t.ID == id })
}

func (l Lobby) view(v game.Viewer) game.View {
	teams := []game.View{}
	result := game.View{"phase": l.Phase, "maxTeams": 12, "colorPalette": palette}
	for _, t := range l.Teams {
		count := 0
		for _, team := range l.Members {
			if team == t.ID {
				count++
			}
		}
		it := game.View{"id": t.ID, "name": t.Name, "color": t.Color, "memberCount": count}
		if v.Role == "host" {
			it["startingScore"] = t.Starting
			it["currentScore"] = t.Score
		}
		if v.Device != "" && t.Owner == v.Device {
			result["ownedTeamId"] = t.ID
		}
		teams = append(teams, it)
	}
	if v.Device != "" {
		result["selectedTeamId"] = l.Members[v.Device]
	}
	result["teams"] = teams
	return result
}

func (l *Lobby) validate() error {
	var colors []struct{ ID string }
	if err := json.Unmarshal(palette, &colors); err != nil {
		return err
	}
	used := map[string]bool{}
	names := map[string]bool{}
	if len(l.Teams) > len(colors) {
		return game.Invalid
	}
	for i, t := range l.Teams {
		name := strings.TrimSpace(t.Name)
		key := strings.ToLower(name)
		if name == "" || len([]rune(name)) > 40 || names[key] {
			return game.Invalid
		}
		names[key] = true
		l.Teams[i].Name = name
		if t.Color != "" {
			if used[t.Color] || !slices.ContainsFunc(colors, func(c struct{ ID string }) bool { return c.ID == t.Color }) {
				return game.Invalid
			}
			used[t.Color] = true
		}
	}
	for i, t := range l.Teams {
		if t.Color == "" {
			for _, c := range colors {
				if !used[c.ID] {
					l.Teams[i].Color = c.ID
					used[c.ID] = true
					break
				}
			}
		}
	}
	return nil
}

type command struct {
	game.Command
	TeamID, Name, Color string
}

func (l *Lobby) apply(v game.Viewer, base game.Command, raw json.RawMessage) error {
	c := command{Command: base}
	if err := base.Fields(&c); err != nil {
		return err
	}
	c.Command = base

	host := v.Role == "host"
	idx := l.TeamIndex(c.TeamID)
	if !host && c.Action == "select" {
		if l.Phase != "locked" || c.TeamIndex < 0 || c.TeamIndex >= len(l.Teams) {
			return game.Invalid
		}
		l.Members[v.Device] = l.Teams[c.TeamIndex].ID
		return nil
	}
	if !host && !slices.Contains([]string{"join", "create", "set-color"}, c.Action) {
		return game.Invalid
	}
	if host && c.Action == "initialize" {
		var seed struct {
			Teams []LobbyTeam
			Force bool
		}
		if json.Unmarshal(raw, &seed) != nil || len(seed.Teams) == 0 {
			return game.Invalid
		}
		if !seed.Force && l.Phase != "" {
			return nil
		}
		old := l.Members
		for i := range seed.Teams {
			seed.Teams[i].ID = game.ID()
			if i < len(l.Teams) && l.Teams[i].Name == seed.Teams[i].Name {
				seed.Teams[i].ID = l.Teams[i].ID
				seed.Teams[i].Owner = l.Teams[i].Owner
			}
		}
		if old == nil {
			old = map[string]string{}
		}
		*l = Lobby{"open", seed.Teams, old}
		return l.validate()
	}
	if c.Action == "unlock" {
		l.Phase = "open"
		return nil
	}
	if l.Phase != "open" {
		return game.Stale
	}
	switch c.Action {
	case "lock":
		if len(l.Teams) == 0 {
			return game.Invalid
		}
		l.Phase = "locked"
	case "join":
		if idx < 0 {
			return game.Invalid
		}
		l.Members[v.Device] = c.TeamID
	case "add", "create":
		t := LobbyTeam{ID: game.ID(), Name: c.Name}
		if !host {
			for _, old := range l.Teams {
				if old.Owner == v.Device {
					return game.Invalid
				}
			}
			t.Owner = v.Device
			l.Members[v.Device] = t.ID
		}
		l.Teams = append(l.Teams, t)
	case "rename", "remove", "set-color":
		if idx < 0 || !host && l.Members[v.Device] != c.TeamID {
			return game.Invalid
		}
		switch c.Action {
		case "rename":
			l.Teams[idx].Name = c.Name
		case "remove":
			l.Teams = slices.Delete(l.Teams, idx, idx+1)
			for id, team := range l.Members {
				if team == c.TeamID {
					delete(l.Members, id)
				}
			}
		case "set-color":
			l.Teams[idx].Color = c.Color
		}
	default:
		return game.Invalid
	}
	return l.validate()
}
