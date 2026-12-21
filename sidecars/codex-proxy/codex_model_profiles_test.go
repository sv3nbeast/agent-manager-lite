package main

import (
	"reflect"
	"testing"
)

func TestCodexModelProfileCapabilities(t *testing.T) {
	gateway := &providerGatewaySpec{
		UpstreamModels: []string{"gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-terra"},
		// A single vision model becomes the automatic fallback for all models.
		ModelCapabilities: map[string]providerGatewayModelCapability{
			"gpt-6.2-sol": {SupportsVision: true}, "gpt-6.3-astra": {SupportsVision: true},
		},
	}
	spec := &apiKeySpec{ProviderGateway: gateway}
	m := &manifest{}
	models := buildCodexClientModelsResponse(visibleModelsForAPIKey(m, spec), spec, nil, m)["models"].([]map[string]any)
	basis := buildCodexClientModelsResponse([]string{"gpt-6.1-sol"}, nil, nil, nil)["models"].([]map[string]any)[0]
	if len(models) != 4 {
		t.Fatalf("unexpected models: %v", modelSlugs(models))
	}
	for _, tc := range []struct {
		slug, name string
		window     int
	}{
		{"gpt-6.3-astra", "GPT-6.3 Astra", 272000},
		{"gpt-6.2-astra", "GPT-6.2 Astra", 272000},
		{"gpt-6.2-sol", "GPT-6.2 Sol", 500000},
		{"gpt-6.1-terra", "GPT-6.1 Terra", 500000},
	} {
		model := findCodexClientModelForTest(models, tc.slug)
		if model["display_name"] != tc.name || model["description"] != tc.name ||
			intModelValueAny(model["context_window"]) != tc.window ||
			intModelValueAny(model["max_context_window"]) != 872000 ||
			intModelValueAny(model["auto_compact_token_limit"]) != tc.window*9/10 {
			t.Errorf("%s: name %v, window %v, max %v, compact %v", tc.slug, model["display_name"], model["context_window"], model["max_context_window"], model["auto_compact_token_limit"])
		}
		var efforts []string
		for _, level := range model["supported_reasoning_levels"].([]any) {
			efforts = append(efforts, level.(map[string]any)["effort"].(string))
		}
		if !reflect.DeepEqual(efforts, []string{"low", "medium", "high", "xhigh", "max", "ultra"}) ||
			model["multi_agent_reasoning_effort"] != "xhigh" || model["multi_agent_version"] != "v2" || model["default_reasoning_level"] != "low" {
			t.Errorf("%s: reasoning levels %v, multi-agent %v", tc.slug, efforts, model["multi_agent_reasoning_effort"])
		}
		tiers := model["service_tiers"].([]any)
		if len(tiers) != 1 || tiers[0].(map[string]any)["id"] != "priority" ||
			!reflect.DeepEqual(model["additional_speed_tiers"], []any{"fast"}) || model["prefer_websockets"] != false {
			t.Errorf("%s: service tiers %v, speed tiers %v, websockets %v", tc.slug, tiers, model["additional_speed_tiers"], model["prefer_websockets"])
		}
		if model["use_responses_lite"] != true || model["tool_mode"] != "code_mode_only" ||
			model["shell_type"] != "unified_exec" || model["apply_patch_tool_type"] != "freeform" {
			t.Errorf("%s: incomplete tool or Lite metadata", tc.slug)
		}
		for _, field := range []string{
			"base_instructions", "model_messages", "experimental_supported_tools", "minimal_client_version",
			"include_skills_usage_instructions", "include_apps_usage_instructions", "include_plugin_usage_instructions",
			"node_repl_auto_review_required", "node_repl_disabled", "effective_context_window_percent",
		} {
			if basis[field] == nil || !reflect.DeepEqual(model[field], basis[field]) {
				t.Errorf("%s: %s differs from the tool template", tc.slug, field)
			}
		}
		want := []any{"text"}
		if tc.slug == "gpt-6.2-sol" || tc.slug == "gpt-6.3-astra" {
			want = append(want, "image")
		}
		if !reflect.DeepEqual(model["input_modalities"], want) || model["supports_search_tool"] != false {
			t.Errorf("%s: provider modality or search policy overwritten", tc.slug)
		}
	}
}

func TestCodexModelProfileExplicitRoutes(t *testing.T) {
	gateway := &providerGatewaySpec{UpstreamModels: []string{"gpt-6.2-sol"}}
	spec := mixedRoutingAPIKey(gateway)
	models := buildCodexClientModelsResponse([]string{"cpa/gpt-6.2-sol", "other/gpt-6.2-sol", "cpa/gpt-6.3-astra", "gpt-6.2-sol-preview"}, spec, nil, nil)["models"].([]map[string]any)
	for _, model := range models {
		if model["slug"] == "cpa/gpt-6.2-sol" {
			if intModelValueAny(model["context_window"]) != 500000 || len(model["service_tiers"].([]any)) == 0 ||
				model["use_responses_lite"] != true || model["tool_mode"] != "code_mode_only" {
				t.Fatal("declared route missing capabilities")
			}
		} else if len(model["service_tiers"].([]any)) != 0 || model["multi_agent_reasoning_effort"] == "xhigh" ||
			model["use_responses_lite"] == true || model["tool_mode"] == "code_mode_only" {
			t.Errorf("unexpected capabilities for %v", model["slug"])
		}
	}
	custom := []any{map[string]any{"effort": "medium"}}
	spec.ModelRouting.Automatic = true
	spec.ModelRouting.Routes[0].Models = []modelRouteModelSpec{{ClientModel: "alias", UpstreamModel: "gpt-6.2-sol", DisplayName: "Custom", ReasoningLevels: custom, DefaultReasoningLevel: "medium"}}
	model := buildCodexClientModelsResponse([]string{"alias"}, spec, map[string]int64{"alias": 123000}, nil)["models"].([]map[string]any)[0]
	if model["slug"] != "alias" || model["display_name"] != "Custom" || model["use_responses_lite"] != true || !reflect.DeepEqual(model["supported_reasoning_levels"], custom) ||
		model["default_reasoning_level"] != "medium" || len(model["service_tiers"].([]any)) != 1 ||
		intModelValueAny(model["context_window"]) != 123000 || intModelValueAny(model["auto_compact_token_limit"]) != 110700 {
		t.Fatal("route metadata or explicit context window lost")
	}
}

func TestCodexModelProfileGatewayScope(t *testing.T) {
	gateway := &providerGatewaySpec{UpstreamModels: []string{"gpt-6.2-sol", "other"}, UpstreamModel: "other"}
	spec := &apiKeySpec{ProviderGateway: gateway}
	m := &manifest{ModelAliases: []modelAliasSpec{{SourceModel: "gpt-6.2-sol", Alias: "custom"}, {SourceModel: "other", Alias: "gpt-6.3-astra"}}, aliasToSource: map[string]string{"custom": "gpt-6.2-sol", "gpt-6.3-astra": "other"}}
	models := buildCodexClientModelsResponse(visibleModelsForAPIKey(m, spec), spec, nil, m)["models"].([]map[string]any)
	if len(models) != 2 || intModelValueAny(findCodexClientModelForTest(models, "custom")["context_window"]) != 500000 ||
		len(findCodexClientModelForTest(models, "gpt-6.3-astra")["service_tiers"].([]any)) != 0 {
		t.Fatalf("gateway model aliases not respected: %v", modelSlugs(models))
	}
	if canonicalModelForClientModel(m, spec, "gpt-6.1-terra") != "" || (&relayServer{manifest: m}).providerGatewayUpstreamModel(gateway, "gpt-6.1-terra") != "" {
		t.Fatal("undeclared model fell back to gateway default")
	}
	if canonicalModelForClientModel(m, spec, "custom") != "gpt-6.2-sol" || canonicalModelForClientModel(m, spec, "gpt-6.3-astra") != "other" {
		t.Fatal("explicit aliases lost")
	}
}

func TestCodexModelProfileCatalogPrecedence(t *testing.T) {
	raw := []byte(`{"models":[{"slug":"gpt-6.2-sol","display_name":"Native","context_window":123000,"auto_compact_token_limit":91500,"service_tiers":[],"use_responses_lite":false,"base_instructions":"native"},{"slug":"gpt-6.1-sol","context_window":272000,"use_responses_lite":true,"base_instructions":"fallback"}]}`)
	model := map[string]any{"slug": "gpt-6.2-sol"}
	applyCodexCatalogCapabilities([]map[string]any{model}, nil, nil, raw)
	if model["display_name"] != "Native" || model["base_instructions"] != "native" || model["use_responses_lite"] != false ||
		intModelValueAny(model["context_window"]) != 123000 || intModelValueAny(model["auto_compact_token_limit"]) != 91500 {
		t.Fatalf("registry metadata overwritten: %v", model)
	}
}
