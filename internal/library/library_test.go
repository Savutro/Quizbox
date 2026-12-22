package library

import (
	"os"
	"path/filepath"
	"quizbox/internal/game"
	"testing"
)

func TestMediaScope(t *testing.T) {
	l := Library{Root: t.TempDir()}
	for _, test := range []struct {
		path     string
		host, ok bool
	}{
		{"/quiz-content/night/quiz-config.json", false, false},
		{"/quiz-content/night/quiz-config.json", true, true},
		{"/quiz-content/night/assets/music/a.mp3", false, true},
		{"/quiz-content/night/assets/../quiz-config.json", true, false},
		{"/quiz-content/night/assets/file.html", false, false},
		{"/quiz-content/night/assets/a\\file.png", true, false},
		{"/quiz-logos/night/a.PNG", false, true},
		{"/quiz-logos/night/sub/a.png", false, false},
		{"/quiz-logos/../a.png", false, false},
	} {
		if _, ok := l.Media(test.path, test.host); ok != test.ok {
			t.Errorf("%q host=%t", test.path, test.host)
		}
	}
}

func TestInstanceBranding(t *testing.T) {
	l := Library{Root: t.TempDir(), Active: "night"}
	defs := game.Registry{{ID: "ordering", Logo: "Logo_Order_Up.svg"}}
	defaults := l.LogoURLs(defs)
	if defaults["main"] != "/assets/Logos/quizbox.svg" || defaults["introVideo"] != "/assets/Logos/quizbox.webm" || defaults["ordering"] != "/assets/Logos/Logo_Order_Up.svg" {
		t.Fatal(defaults)
	}
	dir := filepath.Join(l.Dir(l.Active), "logos")
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"logo_Quiz.png", "Logo_Order_Up.png"} {
		if err := os.WriteFile(filepath.Join(dir, name), nil, 0644); err != nil {
			t.Fatal(err)
		}
	}
	custom := l.LogoURLs(defs)
	if custom["introVideo"] != nil || custom["main"] != "/quiz-logos/night/logo_Quiz.png" || custom["ordering"] != "/quiz-logos/night/Logo_Order_Up.png" {
		t.Fatal(custom)
	}
	if err := os.WriteFile(filepath.Join(dir, "Logo_Order_Up.webp"), nil, 0644); err != nil {
		t.Fatal(err)
	}
	if got := l.LogoURLs(defs)["ordering"]; got != "/quiz-logos/night/Logo_Order_Up.webp" {
		t.Fatal(got)
	}
}
