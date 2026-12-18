package server

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"quizbox/internal/game"
	"regexp"
	"strings"
	"time"
)

var namePattern = regexp.MustCompile("^[a-z0-9][a-z0-9-]{0,63}$")

type Metadata struct {
	Version   int    `json:"version"`
	Variation string `json:"variationId"`
	Created   string `json:"createdAt"`
	Started   string `json:"lastStartedAt,omitempty"`
}

type Library struct {
	Root   string
	Active string
	Meta   Metadata
	Logos  game.View
}

func atomicWrite(path string, data []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".save-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}

func (l Library) dir(name string) string { return filepath.Join(l.Root, "instances", name) }
func (l Library) config(id string) string {
	return filepath.Join(l.Root, "variations", id, "quiz-config.json")
}

func (l Library) selection() string { return filepath.Join(l.Root, "instances", ".quizbox-instance") }
func regular(path string) bool      { f, e := os.Stat(path); return e == nil && f.Mode().IsRegular() }
func (l Library) metadata(name string) (Metadata, error) {
	var m Metadata
	if !namePattern.MatchString(name) {
		return m, game.Invalid
	}
	info, err := os.Lstat(l.dir(name))
	if err != nil || !info.IsDir() {
		return m, game.Invalid
	}
	data, err := os.ReadFile(filepath.Join(l.dir(name), "instance.json"))
	if err != nil || json.Unmarshal(data, &m) != nil || !namePattern.MatchString(m.Variation) {
		return m, game.Invalid
	}
	return m, nil
}

func (l Library) saveMeta() error {
	data, err := json.MarshalIndent(l.Meta, "", "  ")
	if err != nil {
		return err
	}
	return atomicWrite(filepath.Join(l.dir(l.Active), "instance.json"), data)
}

func (l Library) list() game.View {
	variations, instances := []game.View{}, []game.View{}
	dirs, _ := os.ReadDir(filepath.Join(l.Root, "variations"))
	for _, dir := range dirs {
		id := dir.Name()
		if dir.IsDir() && namePattern.MatchString(id) && regular(l.config(id)) {
			variations = append(variations, game.View{"id": id, "url": "/quiz-content/" + id + "/quiz-config.json"})
		}
	}
	dirs, _ = os.ReadDir(l.dir(""))
	for _, dir := range dirs {
		name := dir.Name()
		m, err := l.metadata(name)
		if err != nil {
			continue
		}
		results, _ := os.ReadDir(filepath.Join(l.dir(name), "results"))
		var s struct{ State json.RawMessage }
		data, err := os.ReadFile(filepath.Join(l.dir(name), "session.json"))
		hasState := err == nil && (json.Unmarshal(data, &s) != nil || len(s.State) > 0 && string(s.State) != "null")
		instances = append(instances, game.View{"name": name, "variationId": m.Variation, "variationAvailable": regular(l.config(m.Variation)), "createdAt": m.Created, "lastStartedAt": m.Started, "hasState": hasState, "hasResults": len(results) > 0})
	}
	v := game.View{"version": 2, "variations": variations, "instances": instances, "activeInstanceName": l.Active, "activeLogoUrls": l.Logos}
	if l.Active != "" {
		v["activeConfigUrl"] = "/quiz-content/" + l.Meta.Variation + "/quiz-config.json"
	}
	return v
}

func (l Library) logos(defs game.Registry) game.View {
	files := map[string]string{"main": "logo_Quiz.png"}
	for _, d := range defs {
		files[d.ID] = d.Logo
	}
	v := game.View{}
	for k, f := range files {
		v[k] = "/assets/Logos/" + f
		if l.Active != "" && regular(filepath.Join(l.dir(l.Active), "logos", f)) {
			v[k] = "/quiz-logos/" + l.Active + "/" + f
		}
	}
	for _, f := range []string{"logo_Quiz.webm", "logo_Quiz.mp4"} {
		if l.Active != "" && regular(filepath.Join(l.dir(l.Active), "logos", f)) {
			v["introVideo"] = "/quiz-logos/" + l.Active + "/" + f
			return v
		}
	}
	if v["main"] == "/assets/Logos/logo_Quiz.png" {
		v["introVideo"] = "/assets/Logos/logo_Quiz.webm"
	}
	return v
}

func (a *App) activate(name string) error {
	l := Library{Root: a.lib.Root, Active: name}
	s := fresh()
	if name != "" {
		m, err := l.metadata(name)
		if err != nil || !regular(l.config(m.Variation)) {
			return game.Invalid
		}
		l.Meta = m
		data, err := os.ReadFile(filepath.Join(l.dir(name), "session.json"))
		if err == nil {
			s = Session{}
			if json.Unmarshal(data, &s) != nil || s.Format != 1 || s.Versions == nil || s.Games == nil || s.Presentation == nil {
				return errors.New("Ungültiger Spielstand.")
			}
			for _, d := range a.defs {
				if _, err := s.load(d); err != nil {
					return err
				}
			}
		} else if !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	if err := atomicWrite(l.selection(), []byte(name)); err != nil {
		return err
	}
	l.Logos = l.logos(a.defs)
	s.ID = game.ID()
	a.lib = l
	a.session = s
	return nil
}

func (a *App) library(data []byte) error {
	var c struct{ Action, Name, VariationID, NewName string }
	if json.Unmarshal(data, &c) != nil || !namePattern.MatchString(c.Name) {
		return game.Invalid
	}
	l := a.lib
	dir := l.dir(c.Name)
	switch c.Action {
	case "create":
		if !namePattern.MatchString(c.VariationID) || !regular(l.config(c.VariationID)) {
			return game.Invalid
		}
		if err := os.Mkdir(dir, 0755); err != nil {
			return errors.New("Spielstand konnte nicht erstellt werden. Ist der Name bereits vergeben?")
		}
		if err := os.Mkdir(filepath.Join(dir, "logos"), 0755); err != nil {
			return err
		}
		l.Active = c.Name
		l.Meta = Metadata{Version: 1, Variation: c.VariationID, Created: time.Now().UTC().Format(time.RFC3339)}
		if err := l.saveMeta(); err != nil {
			return err
		}
		return a.activate(c.Name)
	case "activate":
		return a.activate(c.Name)
	case "rename", "delete":
		if _, err := l.metadata(c.Name); err != nil {
			return err
		}
		target := c.NewName
		if c.Action == "delete" {
			target = ".removed-" + game.ID()
		} else if !namePattern.MatchString(target) {
			return game.Invalid
		}
		if _, err := os.Lstat(l.dir(target)); !errors.Is(err, fs.ErrNotExist) {
			return game.Invalid
		}
		if err := os.Rename(dir, l.dir(target)); err != nil {
			return err
		}
		if l.Active == c.Name {
			next := target
			if c.Action == "delete" {
				next = ""
			}
			if err := a.activate(next); err != nil {
				return errors.Join(err, os.Rename(l.dir(target), dir))
			}
		}
		return nil
	}
	return game.Invalid
}

func (l Library) media(path string, host bool) (string, bool) {
	parts := strings.SplitN(strings.TrimPrefix(path, "/"), "/", 3)
	if len(parts) != 3 || !namePattern.MatchString(parts[1]) || !fs.ValidPath(parts[2]) || strings.ContainsAny(parts[2], "\\:") {
		return "", false
	}
	switch parts[0] {
	case "quiz-content":
		if !(host && parts[2] == "quiz-config.json") && (!strings.HasPrefix(parts[2], "assets/") || !mediaExt.MatchString(parts[2])) {
			return "", false
		}
		return "variations/" + parts[1] + "/" + parts[2], true
	case "quiz-logos":
		if strings.Contains(parts[2], "/") || !mediaExt.MatchString(parts[2]) {
			return "", false
		}
		return "instances/" + parts[1] + "/logos/" + parts[2], true
	}
	return "", false
}

var mediaExt = regexp.MustCompile(`(?i)\.(png|jpe?g|webp|gif|mp3|ogg|m4a|wav|mp4|webm|aac|flac)$`)
