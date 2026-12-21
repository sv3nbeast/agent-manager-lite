package main

import (
	_ "embed"
	"encoding/json"
	"strings"
)

//go:embed codex_model_profiles.json
var codexModelProfilesJSON []byte

type codexModelProfile struct {
	Template      string `json:"template"`
	DisplayName   string `json:"display_name"`
	ContextWindow int64  `json:"context_window"`
}

var codexModelProfiles = func() map[string]codexModelProfile {
	var profiles map[string]codexModelProfile
	if err := json.Unmarshal(codexModelProfilesJSON, &profiles); err != nil {
		panic(err)
	}
	return profiles
}()

// Only enrich already-visible models. A route's upstream ID, not an arbitrary
// suffix of its client-facing slug, determines which capabilities it inherits.
func applyCodexCatalogCapabilities(models []map[string]any, spec *apiKeySpec, m *manifest, raw []byte) {
	var catalog struct {
		Models []map[string]any `json:"models"`
	}
	if json.Unmarshal(raw, &catalog) != nil {
		return
	}
	templates := make(map[string]map[string]any, len(catalog.Models))
	for _, entry := range catalog.Models {
		if id, ok := entry["slug"].(string); ok {
			templates[id] = entry
		}
	}
	for _, model := range models {
		slug, _ := model["slug"].(string)
		_, upstream, status := resolveModelRouting(spec, slug)
		switch status {
		case "matched":
			if !strings.HasPrefix(upstream, "gpt-") {
				continue
			}
		case "none":
			upstream = stripModelPrefix(slug, spec)
			if spec != nil && spec.ProviderGateway != nil {
				if m != nil {
					if source := m.aliasToSource[strings.ToLower(upstream)]; source != "" {
						upstream = source
					}
				}
				if !providerGatewayDeclaresModel(m, spec.ProviderGateway, upstream) {
					continue
				}
			}
		default:
			continue
		}
		profile, profiled := codexModelProfiles[upstream]
		if !profiled && status != "matched" {
			continue
		}
		template := templates[upstream]
		fallback := template == nil && profiled
		if fallback {
			template = templates[profile.Template]
		}
		if template == nil {
			continue
		}
		for _, field := range []string{
			"supported_reasoning_levels", "default_reasoning_level",
			"service_tiers", "additional_speed_tiers",
			"context_window", "max_context_window", "auto_compact_token_limit",
		} {
			if value, exists := template[field]; exists {
				model[field] = value
			}
		}
		if !profiled {
			continue
		}
		// Keep the tool protocol and its instructions together. Do not import
		// template identity, plan restrictions, transport or vision policy.
		for _, field := range []string{
			"multi_agent_version", "multi_agent_reasoning_effort", "supports_reasoning_effort_updates",
			"minimal_client_version", "effective_context_window_percent", "supports_experimental_context",
			"use_responses_lite", "tool_mode", "shell_type", "apply_patch_tool_type",
			"experimental_supported_tools", "supports_parallel_tool_calls",
			"base_instructions", "model_messages", "include_skills_usage_instructions",
			"include_apps_usage_instructions", "include_plugin_usage_instructions",
			"node_repl_auto_review_required", "node_repl_disabled", "auto_review_model_override",
		} {
			if value, exists := template[field]; exists {
				model[field] = value
			}
		}
		if fallback {
			model["context_window"] = profile.ContextWindow
			model["auto_compact_token_limit"] = autoCompactTokenLimitFor(profile.ContextWindow)
			if slug == upstream {
				model["display_name"] = profile.DisplayName
				model["description"] = profile.DisplayName
			}
		} else if slug == upstream {
			if name, ok := template["display_name"].(string); ok && name != "" {
				model["display_name"] = name
			}
		}
	}
}
