package game

import (
	"cmp"
	"slices"
)

// Rotation freezes a fair set of seats until the next question. Candidates
// are device IDs for shared phones and registered participant IDs for Sync Up.
type Rotation struct {
	Turns  map[string]int
	Active [][]string
}

func (r *Rotation) Pick(groups [][]string, limit int) {
	if r.Turns == nil {
		r.Turns = map[string]int{}
	}
	for _, members := range groups {
		if len(members) > 0 && (limit == 0 || len(members) < limit) {
			limit = len(members)
		}
	}
	r.Active = make([][]string, len(groups))
	for i, ids := range groups {
		ids = slices.Clone(ids)
		slices.SortFunc(ids, func(a, b string) int {
			if d := cmp.Compare(r.Turns[a], r.Turns[b]); d != 0 {
				return d
			}
			return cmp.Compare(a, b)
		})
		r.Active[i] = ids[:min(limit, len(ids))]
		for _, id := range r.Active[i] {
			r.Turns[id]++
		}
	}
}
func (r Rotation) Has(team int, id string) bool {
	return team >= 0 && team < len(r.Active) && slices.Contains(r.Active[team], id)
}
func (r Rotation) Describe(ctx Context, v View) {
	if ctx.Role == "player" {
		v["eligible"] = r.Has(ctx.Team, ctx.Device)
	}
	if ctx.Role == "host" {
		counts := make([]int, len(r.Active))
		for i, a := range r.Active {
			counts[i] = len(a)
		}
		v["activeCounts"] = counts
	}
}

// Controllers never exposes device identifiers in snapshots.
type Controllers []string

func NewControllers(ctx Context) Controllers {
	seats := make(Controllers, len(ctx.Teams))
	for i, group := range ctx.Groups {
		if len(group) == 1 {
			seats[i] = group[0]
		}
	}
	return seats
}
func (c Controllers) access(ctx Context) (bool, bool) {
	if ctx.Team < 0 || ctx.Team >= len(c) {
		return false, false
	}
	id := c[ctx.Team]
	return id != "" && ctx.Device == id, id == "" || (!ctx.Online[id] && ctx.Now-ctx.Disconnected[id] >= 5000)
}
func (c Controllers) Describe(ctx Context, v View) {
	if ctx.Role == "player" {
		v["controller"], v["canClaim"] = c.access(ctx)
	}
	if ctx.Role == "host" {
		states := make([]bool, len(c))
		for i, id := range c {
			states[i] = id != ""
		}
		v["controlled"] = states
	}
}
func (c Controllers) Handle(ctx Context, cmd Command, round string) (bool, error) {
	if cmd.RoundID != round || round == "" {
		return true, Stale
	}
	if ctx.Role == "host" {
		if cmd.Action != "release" {
			return false, nil
		}
		if cmd.TeamIndex < 0 || cmd.TeamIndex >= len(c) {
			return true, Invalid
		}
		c[cmd.TeamIndex] = ""
		return true, nil
	}
	if ctx.Role != "player" || cmd.TeamsRevision != ctx.Revision || cmd.TeamIndex != ctx.Team || ctx.Team < 0 || ctx.Team >= len(c) {
		return true, Stale
	}
	mine, available := c.access(ctx)
	if cmd.Action == "claim" && available {
		c[ctx.Team] = ctx.Device
		return true, nil
	}
	if !mine {
		return true, Stale
	}
	if cmd.Action == "release" {
		c[ctx.Team] = ""
		return true, nil
	}
	return false, nil
}
