mod supabase;
mod types;
mod verdict;

use serde_json::Value;
use supabase::SupabaseClient;
use tauri::AppHandle;
use types::*;

#[tauri::command]
async fn create_session(input: CreateSessionInput) -> Result<(Session, Vec<Team>), String> {
    let sb = SupabaseClient::new()?;
    let session = sb.create_session(&input).await?;
    let mut teams = Vec::new();
    for t in &input.teams {
        let team = sb
            .create_team(&session.id, &t.player_name, t.team_number, &t.primary_formation)
            .await?;
        teams.push(team);
    }
    Ok((session, teams))
}

#[tauri::command]
async fn upsert_pick(
    team_id: String,
    slot_index: i32,
    label: String,
    footballer: String,
) -> Result<(), String> {
    let sb = SupabaseClient::new()?;
    if footballer.trim().is_empty() {
        sb.delete_pick(&team_id, slot_index).await
    } else {
        sb.upsert_pick(&team_id, slot_index, &label, &footballer).await
    }
}

#[tauri::command]
async fn update_team_formation(input: UpdateFormationInput) -> Result<(), String> {
    let sb = SupabaseClient::new()?;
    sb.update_team_formation(
        &input.team_id,
        input.alternate_formation.as_deref(),
        &input.active_formation,
    )
    .await
}

#[tauri::command]
async fn add_team(
    session_id: String,
    player_name: String,
    team_number: i32,
    primary_formation: String,
) -> Result<Team, String> {
    let sb = SupabaseClient::new()?;
    sb.create_team(&session_id, &player_name, team_number, &primary_formation).await
}

#[tauri::command]
async fn remove_team(team_id: String) -> Result<(), String> {
    let sb = SupabaseClient::new()?;
    sb.delete_team(&team_id).await
}

#[tauri::command]
async fn load_session(session_id: String) -> Result<Value, String> {
    let sb = SupabaseClient::new()?;
    sb.get_session_full(&session_id).await
}

#[tauri::command]
async fn request_verdict(
    app: AppHandle,
    session_id: String,
    session_name: String,
    scenario: String,
    constraints: Vec<String>,
    teams_data: Vec<Value>,
) -> Result<Value, String> {
    let sb = SupabaseClient::new()?;

    let teams: Vec<(String, String, String, Vec<(String, String)>)> = teams_data
        .iter()
        .map(|t| {
            let player_name = t["playerName"].as_str().unwrap_or("Unknown").to_string();
            let primary_formation = t["primaryFormation"].as_str().unwrap_or("4-3-3").to_string();
            let active_formation = t["activeFormation"].as_str().unwrap_or("4-3-3").to_string();
            let picks: Vec<(String, String)> = t["picks"]
                .as_array()
                .unwrap_or(&vec![])
                .iter()
                .map(|p| {
                    (
                        p["label"].as_str().unwrap_or("").to_string(),
                        p["footballer"].as_str().unwrap_or("").to_string(),
                    )
                })
                .collect();
            (player_name, primary_formation, active_formation, picks)
        })
        .collect();

    let prompt = verdict::build_prompt(&session_name, &scenario, &constraints, &teams);
    let report = verdict::stream_verdict(app, prompt).await?;

    let winner_team_number = report["winnerTeamNumber"].as_i64().unwrap_or(1) as usize;
    let winner_team_id = teams_data
        .get(winner_team_number.saturating_sub(1))
        .and_then(|t| t["teamId"].as_str())
        .unwrap_or("")
        .to_string();

    sb.save_verdict(VerdictPayload {
        session_id,
        winner_team_id,
        report_json: report.clone(),
    })
    .await?;

    Ok(report)
}

#[tauri::command]
async fn argue_verdict(
    prompt: String,
    verdict_json: String,
    history: Vec<Value>,
) -> Result<String, String> {
    let system_context = verdict::build_argue_context(&prompt, &verdict_json);
    verdict::argue(system_context, history).await
}

#[tauri::command]
async fn generate_commentary(event_description: String) -> Result<String, String> {
    verdict::generate_commentary(event_description).await
}

#[tauri::command]
async fn speak_commentary(text: String) -> Result<Vec<u8>, String> {
    verdict::speak_commentary(text).await
}

#[tauri::command]
async fn get_sessions() -> Result<Vec<Value>, String> {
    let sb = SupabaseClient::new()?;
    sb.get_session_summaries().await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            create_session,
            upsert_pick,
            update_team_formation,
            add_team,
            remove_team,
            load_session,
            request_verdict,
            argue_verdict,
            get_sessions,
            generate_commentary,
            speak_commentary,
        ])
        .run(tauri::generate_context!())
        .expect("error while running XI");
}
