package library

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"quizbox/internal/game"
	"quizbox/internal/storage"
)

var NamePattern = regexp.MustCompile("^[a-z0-9][a-z0-9-]{0,63}$")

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

func (l Library) Dir(name string) string { return filepath.Join(l.Root, "instances", name) }

func (l Library) Config(id string) string {
	return filepath.Join(l.Root, "variations", id, "quiz-config.json")
}

func (l Library) Selection() string { return filepath.Join(l.Root, "instances", ".quizbox-instance") }

func Regular(path string) bool { f, e := os.Stat(path); return e == nil && f.Mode().IsRegular() }

func (l Library) Metadata(name string) (Metadata, error) {
	var m Metadata
	if !NamePattern.MatchString(name) {
		return m, game.Invalid
	}
	info, err := os.Lstat(l.Dir(name))
	if err != nil || !info.IsDir() {
		return m, game.Invalid
	}
	data, err := os.ReadFile(filepath.Join(l.Dir(name), "instance.json"))
	if err != nil || json.Unmarshal(data, &m) != nil || !NamePattern.MatchString(m.Variation) {
		return m, game.Invalid
	}
	return m, nil
}

func (l Library) SaveMeta() error {
	data, err := json.MarshalIndent(l.Meta, "", "  ")
	if err != nil {
		return err
	}
	return storage.AtomicWrite(filepath.Join(l.Dir(l.Active), "instance.json"), data)
}

func (l Library) List() game.View {
	variations, instances := []game.View{}, []game.View{}
	dirs, _ := os.ReadDir(filepath.Join(l.Root, "variations"))
	for _, dir := range dirs {
		id := dir.Name()
		if dir.IsDir() && NamePattern.MatchString(id) && Regular(l.Config(id)) {
			variations = append(variations, game.View{"id": id, "url": "/quiz-content/" + id + "/quiz-config.json"})
		}
	}
	dirs, _ = os.ReadDir(l.Dir(""))
	for _, dir := range dirs {
		name := dir.Name()
		m, err := l.Metadata(name)
		if err != nil {
			continue
		}
		results, _ := os.ReadDir(filepath.Join(l.Dir(name), "results"))
		var s struct{ State json.RawMessage }
		data, err := os.ReadFile(filepath.Join(l.Dir(name), "session.json"))
		hasState := err == nil && (json.Unmarshal(data, &s) != nil || len(s.State) > 0 && string(s.State) != "null")
		instances = append(instances, game.View{"name": name, "variationId": m.Variation, "variationAvailable": Regular(l.Config(m.Variation)), "createdAt": m.Created, "lastStartedAt": m.Started, "hasState": hasState, "hasResults": len(results) > 0})
	}
	v := game.View{"version": 2, "variations": variations, "instances": instances, "activeInstanceName": l.Active, "activeLogoUrls": l.Logos}
	if l.Active != "" {
		v["activeConfigUrl"] = "/quiz-content/" + l.Meta.Variation + "/quiz-config.json"
	}
	return v
}

func (l Library) LogoURLs(defs game.Registry) game.View {
	files := map[string]string{"main": "logo_Quiz.png"}
	for _, d := range defs {
		files[d.ID] = d.Logo
	}
	v := game.View{}
	for k, f := range files {
		v[k] = "/assets/Logos/" + f
		if k == "main" {
			v[k] = "/assets/Logos/quizbox.svg"
		}
		// Existing quiz instances can still override the original PNG artwork.
		if l.Active != "" && k != "main" {
			legacy := strings.TrimSuffix(f, filepath.Ext(f)) + ".png"
			if Regular(filepath.Join(l.Dir(l.Active), "logos", legacy)) {
				v[k] = "/quiz-logos/" + l.Active + "/" + legacy
			}
		}
		if l.Active != "" && mediaExt.MatchString(f) && Regular(filepath.Join(l.Dir(l.Active), "logos", f)) {
			v[k] = "/quiz-logos/" + l.Active + "/" + f
		}
	}
	for _, f := range []string{"logo_Quiz.webm", "logo_Quiz.mp4"} {
		if l.Active != "" && Regular(filepath.Join(l.Dir(l.Active), "logos", f)) {
			v["introVideo"] = "/quiz-logos/" + l.Active + "/" + f
			return v
		}
	}
	if v["main"] == "/assets/Logos/quizbox.svg" {
		v["introVideo"] = "/assets/Logos/quizbox.webm"
	}
	return v
}

func (l Library) Media(path string, host bool) (string, bool) {
	parts := strings.SplitN(strings.TrimPrefix(path, "/"), "/", 3)
	if len(parts) != 3 || !NamePattern.MatchString(parts[1]) || !fs.ValidPath(parts[2]) || strings.ContainsAny(parts[2], "\\:") {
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
