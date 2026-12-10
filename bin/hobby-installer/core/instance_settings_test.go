package core

import (
	"reflect"
	"testing"
)

func TestDecodeStoredSetting(t *testing.T) {
	cases := map[string]string{
		`"smtp.example.com"`:           "smtp.example.com",
		`"PostHog <hey@example.com>"`:  "PostHog <hey@example.com>",
		`"p\u00e4ss\tword"`:            "p\u00e4ss\tword",
		`587`:                          "587",
		`true`:                         "true",
		`"910200304849.3717532025908"`: "910200304849.3717532025908",
		`910200304849.3717532025908`:   "910200304849.3717532025908",
		`587 trailing`:                 "587 trailing",
		`bare-value`:                   "bare-value",
		`null`:                         "",
	}
	for raw, want := range cases {
		if got := decodeStoredSetting(raw); got != want {
			t.Errorf("decodeStoredSetting(%q) = %q, want %q", raw, got, want)
		}
	}
}

func TestParseInstanceSettingsPrefersTheCurrentPrefixInAnyRowOrder(t *testing.T) {
	legacy := "constance:posthog:EMAIL_HOST\t\"smtp.example.com\"\n" +
		"constance:posthog:EMAIL_PORT\t\"25\"\n"
	current := "constance:hoggium:EMAIL_PORT\t\"587\"\n"
	want := map[string]string{"EMAIL_HOST": "\"smtp.example.com\"", "EMAIL_PORT": "\"587\""}
	for name, out := range map[string]string{"legacy rows first": legacy + current, "current row first": current + legacy} {
		if got := parseInstanceSettings(out); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: parseStoredSettings(%q) = %v, want %v", name, out, got, want)
		}
	}
}
