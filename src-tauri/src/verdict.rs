use futures_util::StreamExt;
use reqwest::Client;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

fn load_env() {
    let manifest_dir = env!("CARGO_MANIFEST_DIR");
    let env_path = std::path::Path::new(manifest_dir).join(".env");
    dotenv::from_path(&env_path).ok();
}

fn api_key() -> Result<String, String> {
    std::env::var("OPENROUTER_API_KEY")
        .map_err(|_| "OPENROUTER_API_KEY not set in src-tauri/.env".to_string())
}

fn model() -> String {
    std::env::var("VERDICT_MODEL").unwrap_or_else(|_| "google/gemini-2.0-flash-001".to_string())
}

const VERDICT_SYSTEM: &str = r#"You are an elite football tactical analyst and pundit. Two or more people (drafters) have each picked a fantasy XI under a specific scenario and constraints. You are judging whose team is strongest and ranking ALL teams from best to worst.

## Step 1 — Compliance Check
Check every player against the session constraints. For each ineligible player, note the drafter, the player, why they fail, and a suggested replacement. If all players comply, set "complianceNotes" to an empty array.

## Step 2 — Position-by-Position Breakdown
Judge each position across ALL drafters. The "picks" object must include every drafter's choice for that position. Be decisive — pick exactly one winner per position. One clear sentence of reasoning; no hedging.
When teams use different formations, group the breakdown by zone: Goalkeeper, Defence, Midfield, Attack. Each zone entry lists every player from every drafter in that zone, with one zone winner declared.

## Step 3 — Tactical Analysis
Write three sections (Defence, Midfield, Attack). For each, name the winning unit and explain why in vivid pundit language. Close with an overall tactical verdict ranking all teams.

## Step 4 — Match Events (round-robin tournament)
For 2 teams: generate 8-12 events from a single match.
For 3+ teams: generate 10-14 events spread across the round-robin matches. Prefix each description with the matchup, e.g. "In the Dhruv vs. Deep clash, ...".
Rules for all cases:
- Each event: "minute" (1-90 per match, reuse range across matches), "type" (goal/chance/save/tackle), "team" (drafter name), "player" (footballer from that drafter's XI), "description" (one vivid sentence)
- Goals must match the predictedScoreline totals per drafter
- Events in strictly ascending minute order overall

## Step 5 — Match Narrative
Describe how the tournament/match unfolds. Name the turning points. Close with a decisive final statement.

## Step 6 — Rankings & Scoreline
Rank ALL teams 1st through last. The predictedScoreline maps each drafter to their total goals scored across all matches. Pick one winner — the team ranked 1st.

Return ONLY a valid JSON object with exactly these keys:
{
  "complianceNotes": [
    {
      "drafter": "DrafterName",
      "player": "PlayerName",
      "issue": "Why they are ineligible",
      "suggestion": "Suggested replacement"
    }
  ],
  "matchEvents": [
    {
      "minute": 23,
      "type": "goal",
      "team": "DrafterName1",
      "player": "FootballerName",
      "description": "One vivid sentence describing this moment."
    }
  ],
  "positionBreakdown": [
    {
      "position": "GK",
      "picks": { "DrafterName1": "Footballer", "DrafterName2": "Footballer", "DrafterName3": "Footballer" },
      "winner": "DrafterName1",
      "reasoning": "One sentence, pundit voice."
    }
  ],
  "tacticalAnalysis": "Defence: ... Midfield: ... Attack: ... Overall: ...",
  "matchNarrative": "Vivid narrative with a confident closing statement.",
  "predictedScoreline": { "DrafterName1": "4", "DrafterName2": "2", "DrafterName3": "1" },
  "rankings": [
    { "rank": 1, "drafter": "DrafterName1", "teamNumber": 1 },
    { "rank": 2, "drafter": "DrafterName2", "teamNumber": 2 },
    { "rank": 3, "drafter": "DrafterName3", "teamNumber": 3 }
  ],
  "winnerTeamNumber": 1,
  "winnerPlayerName": "DrafterName1"
}

CRITICAL: "picks" in positionBreakdown must include ALL drafters present in the session — not just two.
CRITICAL: "rankings" must include every drafter, ranked 1st through last.
CRITICAL: "winnerPlayerName" is the drafter name of the rank-1 team (e.g. "Dhruv"), NOT a footballer.
CRITICAL: "winnerTeamNumber" is the team number (1, 2, or 3) of the rank-1 drafter.
CRITICAL: "team" in matchEvents must be a DRAFTER NAME, not a footballer name.
CRITICAL: "player" in matchEvents must be a footballer actually in that drafter's XI.
CRITICAL: Return ONLY the JSON object — no markdown fences, no preamble, no trailing text."#;

/// Stream the verdict JSON token by token, emitting "verdict_token" events.
/// Returns the full assembled JSON string when done.
pub async fn stream_verdict(
    app: AppHandle,
    prompt: String,
) -> Result<Value, String> {
    load_env();
    let api_key = api_key()?;
    let model = model();

    let client = Client::new();
    let body = json!({
        "model": model,
        "messages": [
            { "role": "system", "content": VERDICT_SYSTEM },
            { "role": "user", "content": prompt }
        ],
        "temperature": 0.8,
        "max_tokens": 4096,
        "response_format": { "type": "json_object" },
        "stream": true
    });

    let resp = client
        .post("https://openrouter.ai/api/v1/chat/completions")
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .header("HTTP-Referer", "xi-fantasy-app")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!(
            "OpenRouter error: {}",
            resp.text().await.unwrap_or_default()
        ));
    }

    let mut stream = resp.bytes_stream();
    let mut full_content = String::new();

    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        let text = String::from_utf8_lossy(&chunk);

        for line in text.lines() {
            if let Some(data) = line.strip_prefix("data: ") {
                if data.trim() == "[DONE]" {
                    break;
                }
                if let Ok(val) = serde_json::from_str::<Value>(data) {
                    if let Some(token) = val["choices"][0]["delta"]["content"].as_str() {
                        full_content.push_str(token);
                        let _ = app.emit("verdict_token", token.to_string());
                    }
                }
            }
        }
    }

    serde_json::from_str(&full_content)
        .map_err(|e| format!("Failed to parse verdict JSON: {}", e))
}

/// Non-streaming chat turn for "argue with the judge".
/// `history` is the full message history: [{"role": "user"|"assistant", "content": "..."}]
pub async fn argue(
    system_context: String,
    history: Vec<Value>,
) -> Result<String, String> {
    load_env();
    let api_key = api_key()?;
    let model = model();

    let mut messages = vec![json!({ "role": "system", "content": system_context })];
    messages.extend(history);

    let client = Client::new();
    let body = json!({
        "model": model,
        "messages": messages,
        "temperature": 0.9,
        "max_tokens": 1024,
    });

    let resp = client
        .post("https://openrouter.ai/api/v1/chat/completions")
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .header("HTTP-Referer", "xi-fantasy-app")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!(
            "OpenRouter argue error: {}",
            resp.text().await.unwrap_or_default()
        ));
    }

    let data: Value = resp.json().await.map_err(|e| e.to_string())?;
    data["choices"][0]["message"]["content"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "No content in argue response".to_string())
}

pub async fn generate_commentary(event_description: String) -> Result<String, String> {
    load_env();
    let api_key = api_key()?;
    let model = model();

    let system = "You are Peter Drury, the most dramatic football commentator alive. \
Given a match event description, respond with EXACTLY ONE sentence of commentary — \
maximum 20 words — in Peter Drury's signature breathless, poetic style. \
No quotation marks. No preamble. Just the single commentary line.";

    let client = Client::new();
    let body = json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": event_description }
        ],
        "temperature": 1.0,
        "max_tokens": 60,
    });

    let resp = client
        .post("https://openrouter.ai/api/v1/chat/completions")
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .header("HTTP-Referer", "xi-fantasy-app")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("Commentary error: {}", resp.text().await.unwrap_or_default()));
    }

    let data: Value = resp.json().await.map_err(|e| e.to_string())?;
    data["choices"][0]["message"]["content"]
        .as_str()
        .map(|s| s.trim().to_string())
        .ok_or_else(|| "No commentary content".to_string())
}

pub async fn speak_commentary(text: String) -> Result<Vec<u8>, String> {
    load_env();
    let api_key = std::env::var("ELEVENLABS_API_KEY")
        .map_err(|_| "ELEVENLABS_API_KEY not set in src-tauri/.env".to_string())?;
    let voice_id = std::env::var("ELEVENLABS_VOICE_ID")
        .map_err(|_| "ELEVENLABS_VOICE_ID not set in src-tauri/.env".to_string())?;

    let client = Client::new();
    let url = format!("https://api.elevenlabs.io/v1/text-to-speech/{}", voice_id);

    let body = json!({
        "text": text,
        "model_id": "eleven_turbo_v2_5",
        "voice_settings": {
            "stability": 0.4,
            "similarity_boost": 0.8,
            "style": 0.6,
            "use_speaker_boost": true
        }
    });

    let resp = client
        .post(&url)
        .header("xi-api-key", &api_key)
        .header("Content-Type", "application/json")
        .header("Accept", "audio/mpeg")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("ElevenLabs error: {}", resp.text().await.unwrap_or_default()));
    }

    resp.bytes()
        .await
        .map(|b| b.to_vec())
        .map_err(|e| e.to_string())
}

pub fn build_prompt(
    session_name: &str,
    scenario: &str,
    constraints: &[String],
    teams: &[(String, String, String, Vec<(String, String)>)],
) -> String {
    let mut prompt = format!("Session: {}\n", session_name);

    if !scenario.is_empty() {
        prompt.push_str(&format!("Scenario: {}\n", scenario));
    }

    if !constraints.is_empty() {
        prompt.push_str(&format!("Constraints: {}\n", constraints.join(", ")));
    }

    for (player_name, primary_formation, active_formation, picks) in teams {
        let formation_note = if active_formation != primary_formation {
            format!("{} (switched from {})", active_formation, primary_formation)
        } else {
            active_formation.clone()
        };
        prompt.push_str(&format!("\n--- {}'s XI ({}) ---\n", player_name, formation_note));
        for (label, footballer) in picks {
            if !footballer.is_empty() {
                prompt.push_str(&format!("  {}: {}\n", label, footballer));
            }
        }
    }

    prompt
}

/// Build the system context for argue-with-judge, including the full verdict and lineups.
pub fn build_argue_context(
    prompt: &str,
    verdict_json: &str,
) -> String {
    format!(
        r#"You are an elite football tactical analyst who just delivered a verdict on a fantasy XI draft.

Here are the team lineups and session details:
{}

Here is your original verdict (JSON):
{}

A player is now challenging your ruling. Respond in plain conversational English (no JSON). Be direct, opinionated, and entertaining. You may defend your original verdict OR revise it if their argument is compelling — but always explain your reasoning clearly. Keep responses concise (2-4 paragraphs max)."#,
        prompt, verdict_json
    )
}
