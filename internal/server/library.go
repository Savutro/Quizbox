package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"quizbox/internal/game"
	"quizbox/internal/library"
	"quizbox/internal/quiz"
	"quizbox/internal/session"
	"quizbox/internal/storage"
)

func (a *App) activate(name string) error {
	l := library.Library{Root: a.lib.Root, Active: name}
	s := session.Fresh()
	var cfg quiz.Config
	if name != "" {
		m, err := l.Metadata(name)
		if err != nil || !library.Regular(l.Config(m.Variation)) {
			return game.Invalid
		}
		cfg, err = quiz.Load(l.Config(m.Variation))
		if err != nil {
			return err
		}
		if err = cfg.Validate(a.defs); err != nil {
			return err
		}
		l.Meta = m
		data, err := os.ReadFile(filepath.Join(l.Dir(name), "session.json"))
		if err == nil {
			s, err = session.Restore(data, a.defs)
			if err != nil {
				return err
			}
			if s.Format < session.CurrentFormat {
				backup := filepath.Join(l.Dir(name), fmt.Sprintf("session.v%d.json", s.Format))
				if _, statErr := os.Stat(backup); errors.Is(statErr, fs.ErrNotExist) {
					if err = storage.AtomicWrite(backup, data); err != nil {
						return err
					}
				} else if statErr != nil {
					return statErr
				}
				s.Format = session.CurrentFormat
			}
		} else if !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	if err := storage.AtomicWrite(l.Selection(), []byte(name)); err != nil {
		return err
	}
	l.Logos = l.LogoURLs(a.defs)
	s.ID = game.ID()
	a.config = cfg
	a.lib = l
	a.session = s
	return nil
}

func (a *App) library(data []byte) error {
	var c struct{ Action, Name, VariationID, NewName string }
	if json.Unmarshal(data, &c) != nil || !library.NamePattern.MatchString(c.Name) {
		return game.Invalid
	}
	l := a.lib
	dir := l.Dir(c.Name)
	switch c.Action {
	case "create":
		if !library.NamePattern.MatchString(c.VariationID) || !library.Regular(l.Config(c.VariationID)) {
			return game.Invalid
		}
		cfg, err := quiz.Load(l.Config(c.VariationID))
		if err != nil {
			return err
		}
		if err = cfg.Validate(a.defs); err != nil {
			return err
		}
		if err := os.Mkdir(dir, 0755); err != nil {
			return errors.New("Spielstand konnte nicht erstellt werden. Ist der Name bereits vergeben?")
		}
		if err := os.Mkdir(filepath.Join(dir, "logos"), 0755); err != nil {
			return err
		}
		l.Active = c.Name
		l.Meta = library.Metadata{Version: 1, Variation: c.VariationID, Created: time.Now().UTC().Format(time.RFC3339)}
		if err := l.SaveMeta(); err != nil {
			return err
		}
		return a.activate(c.Name)
	case "activate":
		return a.activate(c.Name)
	case "rename", "delete":
		if _, err := l.Metadata(c.Name); err != nil {
			return err
		}
		target := c.NewName
		if c.Action == "delete" {
			target = ".removed-" + game.ID()
		} else if !library.NamePattern.MatchString(target) {
			return game.Invalid
		}
		if _, err := os.Lstat(l.Dir(target)); !errors.Is(err, fs.ErrNotExist) {
			return game.Invalid
		}
		if err := os.Rename(dir, l.Dir(target)); err != nil {
			return err
		}
		if l.Active == c.Name {
			next := target
			if c.Action == "delete" {
				next = ""
			}
			if err := a.activate(next); err != nil {
				return errors.Join(err, os.Rename(l.Dir(target), dir))
			}
		}
		return nil
	}
	return game.Invalid
}
