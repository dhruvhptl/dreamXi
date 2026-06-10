use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub name: String,
    pub scenario: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Team {
    pub id: String,
    pub session_id: String,
    pub player_name: String,
    pub team_number: i32,
    pub primary_formation: String,
    pub alternate_formation: Option<String>,
    pub active_formation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerdictPayload {
    pub session_id: String,
    pub winner_team_id: String,
    pub report_json: serde_json::Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamInput {
    pub player_name: String,
    pub team_number: i32,
    pub primary_formation: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSessionInput {
    pub name: String,
    pub scenario: String,
    pub constraints: Vec<String>,
    pub teams: Vec<TeamInput>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateFormationInput {
    pub team_id: String,
    pub alternate_formation: Option<String>,
    pub active_formation: String,
}
