package quiz

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
)

// Playable expands only author-supplied text. Both the host and the round
// engine use this projection, so IDs, scoring, media and visibility stay intact.
func Playable(data []byte) ([]byte, error) {
	var root map[string]any
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	if !json.Valid(data) || decoder.Decode(&root) != nil || root == nil {
		return nil, fmt.Errorf("invalid quiz JSON")
	}
	games, _ := root["games"].(map[string]any)
	for id, value := range games {
		settings, _ := value.(map[string]any)
		if id == "bluff" {
			questions, _ := settings["questions"].([]any)
			for _, entry := range questions {
				q, _ := entry.(map[string]any)
				if tr, _ := q["translation"].(map[string]any); tr != nil {
					if answer, ok := tr["answer"]; ok {
						if _, err := bilingual(q["answer"], answer); err != nil {
							return nil, err
						}
						q["answerTranslation"] = answer
						delete(tr, "answer")
						if len(tr) == 0 {
							delete(q, "translation")
						}
					}
				}
			}
		}
		if err := expandGroup(settings); err != nil {
			return nil, fmt.Errorf("%s: %w", id, err)
		}
		categories, _ := settings["categories"].([]any)
		for i, entry := range categories {
			category, _ := entry.(map[string]any)
			if err := expandGroup(category); err != nil {
				return nil, fmt.Errorf("%s.categories[%d]: %w", id, i, err)
			}
		}
	}
	return json.Marshal(root)
}

func expandGroup(group map[string]any) error {
	if err := expandText(group); err != nil {
		return err
	}
	questions, _ := group["questions"].([]any)
	for i, entry := range questions {
		question, _ := entry.(map[string]any)
		if err := expandText(question); err != nil {
			return fmt.Errorf("questions[%d]: %w", i, err)
		}
	}
	return nil
}

// TranslationBreak separates the language variants in the playable text.
// Plain-text consumers see a line break. Browsers style the second line.
const TranslationBreak = "\u2028"

func bilingual(main, second any) (string, error) {
	a, _ := main.(string)
	b, _ := second.(string)
	if strings.TrimSpace(a) == "" || strings.TrimSpace(b) == "" {
		return "", fmt.Errorf("both texts must be non-empty strings")
	}
	if a == b {
		return a, nil
	}
	return a + TranslationBreak + b, nil
}

func expandText(obj map[string]any) error {
	raw, exists := obj["translation"]
	if !exists {
		return nil
	}
	translation, ok := raw.(map[string]any)
	if !ok || len(translation) == 0 {
		return fmt.Errorf("translation must be a non-empty object")
	}
	for key, value := range translation {
		switch key {
		case "name", "question", "answer", "title", "prompt", "displayCategory", "clue", "explanation":
			text, err := bilingual(obj[key], value)
			if err != nil {
				return fmt.Errorf("translation.%s: %w", key, err)
			}
			obj[key] = text
		case "items":
			items, _ := obj[key].([]any)
			extra, _ := value.([]any)
			if len(extra) == 0 || len(items) != len(extra) {
				return fmt.Errorf("translation.items must match items")
			}
			maps, _ := obj["itemMaps"].(map[string]any)
			renamed := map[string]any{}
			for i, item := range items {
				text, err := bilingual(item, extra[i])
				if err != nil {
					return fmt.Errorf("translation.items[%d]: %w", i, err)
				}
				if image, exists := maps[item.(string)]; exists {
					renamed[text] = image
				}
				items[i] = text
			}
			if maps != nil {
				if len(renamed) != len(maps) {
					return fmt.Errorf("unknown itemMaps entry")
				}
				obj["itemMaps"] = renamed
			}
		default:
			return fmt.Errorf("unknown translation field %q", key)
		}
	}
	delete(obj, "translation")
	return nil
}
