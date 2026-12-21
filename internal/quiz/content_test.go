package quiz

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestBilingualContent(t *testing.T) {
	data, err := Playable([]byte(`{"games":{
 "jeopardy":{"categories":[{"name":"Food","translation":{"name":"Essen"},"questions":[
 {"question":"Fruit?","answer":"Apple","translation":{"question":"Obst?","answer":"Apfel"}}]}]},
 "ordering":{"questions":[{"id":"age","prompt":"Order","items":["One","Two","Three"],
 "itemMaps":{"Two":{"src":"assets/two.jpg"}},"translation":{"prompt":"Ordnen","items":["Eins","Zwei","Drei"]}}]},
 "listing":{"questions":[{"title":"Pets","displayCategory":"Animals","prompt":"List pets",
 "translation":{"title":"Haustiere","displayCategory":"Tiere","prompt":"Nennt Haustiere"}}]},
 "sync":{"questions":[{"id":"who","prompt":"Who?","translation":{"prompt":"Wer?"}},{"prompt":"Original"}]}
 }}`))
	if err != nil {
		t.Fatal(err)
	}
	var config Config
	if err = json.Unmarshal(data, &config); err != nil {
		t.Fatal(err)
	}
	for id, want := range map[string][]string{
		"jeopardy": {"Food · Essen", `"question":"Fruit? · Obst?"`, `"answer":"Apple · Apfel"`},
		"ordering": {`"items":["One · Eins","Two · Zwei","Three · Drei"]`, `"Two · Zwei":{"src":"assets/two.jpg"}`, `"id":"age"`},
		"listing":  {"Pets · Haustiere", "Animals · Tiere", "List pets · Nennt Haustiere"},
		"sync":     {"Who? · Wer?", `"prompt":"Original"`, `"id":"who"`},
	} {
		for _, part := range want {
			if !strings.Contains(string(config.Games[id]), part) {
				t.Errorf("%s missing %s in %s", id, part, config.Games[id])
			}
		}
	}
}

func TestInvalidTranslation(t *testing.T) {
	for _, q := range []string{
		`{"translation":{"prompt":"Only a translation"}}`,
		`{"prompt":"Test","translation":{"prompt":" "}}`,
		`{"items":["one","two"],"translation":{"items":["eins"]}}`,
		`{"id":"test","translation":{"id":"other"}}`,
	} {
		if _, err := Playable([]byte(`{"games":{"ordering":{"questions":[` + q + `]}}}`)); err == nil {
			t.Errorf("accepted %s", q)
		}
	}
}
