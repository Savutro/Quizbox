package library

import "testing"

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
