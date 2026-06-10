use reqwest::Client;
use serde_json::{json, Value};
use uuid::Uuid;

use crate::types::*;

pub struct SupabaseClient {
    pub http: Client,
    pub url: String,
    pub anon_key: String,
}

impl SupabaseClient {
    pub fn new() -> Result<Self, String> {
        let manifest_dir = env!("CARGO_MANIFEST_DIR");
        let env_path = std::path::Path::new(manifest_dir).join(".env");
        dotenv::from_path(&env_path).ok();

        let url = std::env::var("SUPABASE_URL")
            .map_err(|_| "SUPABASE_URL not set in src-tauri/.env".to_string())?;
        let anon_key = std::env::var("SUPABASE_ANON_KEY")
            .map_err(|_| "SUPABASE_ANON_KEY not set in src-tauri/.env".to_string())?;

        Ok(Self {
            http: Client::new(),
            url,
            anon_key,
        })
    }

    fn rest_url(&self, table: &str) -> String {
        format!("{}/rest/v1/{}", self.url, table)
    }

    pub async fn create_session(&self, input: &CreateSessionInput) -> Result<Session, String> {
        let id = Uuid::new_v4().to_string();
        let body = json!({
            "id": id,
            "name": input.name,
            "scenario": input.scenario,
        });

        let resp = self
            .http
            .post(self.rest_url("sessions"))
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .header("Content-Type", "application/json")
            .header("Prefer", "return=representation")
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase create_session error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }

        let mut rows: Vec<Value> = resp.json().await.map_err(|e| e.to_string())?;
        let row = rows.remove(0);

        for tag in &input.constraints {
            let cb = json!({
                "id": Uuid::new_v4().to_string(),
                "session_id": id,
                "constraint_tag": tag,
            });
            self.http
                .post(self.rest_url("session_constraints"))
                .header("apikey", &self.anon_key)
                .header("Authorization", format!("Bearer {}", &self.anon_key))
                .header("Content-Type", "application/json")
                .json(&cb)
                .send()
                .await
                .map_err(|e| e.to_string())?;
        }

        Ok(Session {
            id: row["id"].as_str().unwrap_or_default().to_string(),
            name: row["name"].as_str().unwrap_or_default().to_string(),
            scenario: row["scenario"].as_str().unwrap_or_default().to_string(),
            created_at: row["created_at"].as_str().unwrap_or_default().to_string(),
        })
    }

    pub async fn create_team(
        &self,
        session_id: &str,
        player_name: &str,
        team_number: i32,
        primary_formation: &str,
    ) -> Result<Team, String> {
        let id = Uuid::new_v4().to_string();
        let body = json!({
            "id": id,
            "session_id": session_id,
            "player_name": player_name,
            "team_number": team_number,
            "primary_formation": primary_formation,
            "active_formation": primary_formation,
        });

        let resp = self
            .http
            .post(self.rest_url("teams"))
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .header("Content-Type", "application/json")
            .header("Prefer", "return=representation")
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase create_team error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }

        let mut rows: Vec<Value> = resp.json().await.map_err(|e| e.to_string())?;
        let row = rows.remove(0);

        Ok(Team {
            id: row["id"].as_str().unwrap_or_default().to_string(),
            session_id: row["session_id"].as_str().unwrap_or_default().to_string(),
            player_name: row["player_name"].as_str().unwrap_or_default().to_string(),
            team_number: row["team_number"].as_i64().unwrap_or(0) as i32,
            primary_formation: row["primary_formation"].as_str().unwrap_or("4-3-3").to_string(),
            alternate_formation: row["alternate_formation"].as_str().map(|s| s.to_string()),
            active_formation: row["active_formation"].as_str().unwrap_or("4-3-3").to_string(),
        })
    }

    // Upsert a single pick by (team_id, slot_index) — replaces on conflict
    pub async fn upsert_pick(
        &self,
        team_id: &str,
        slot_index: i32,
        label: &str,
        footballer: &str,
    ) -> Result<(), String> {
        let body = json!({
            "id": Uuid::new_v4().to_string(),
            "team_id": team_id,
            "slot_index": slot_index,
            "position": label,
            "player_name": footballer,
        });

        let url = format!("{}?on_conflict=team_id,slot_index", self.rest_url("picks"));
        let resp = self
            .http
            .post(&url)
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .header("Content-Type", "application/json")
            .header("Prefer", "resolution=merge-duplicates,return=minimal")
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase upsert_pick error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }
        Ok(())
    }

    // Delete a pick by (team_id, slot_index)
    pub async fn delete_pick(&self, team_id: &str, slot_index: i32) -> Result<(), String> {
        let url = format!(
            "{}?team_id=eq.{}&slot_index=eq.{}",
            self.rest_url("picks"),
            team_id,
            slot_index
        );
        let resp = self
            .http
            .delete(&url)
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase delete_pick error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }
        Ok(())
    }

    pub async fn update_team_formation(
        &self,
        team_id: &str,
        alternate_formation: Option<&str>,
        active_formation: &str,
    ) -> Result<(), String> {
        let mut body = json!({
            "active_formation": active_formation,
        });
        if let Some(alt) = alternate_formation {
            body["alternate_formation"] = json!(alt);
        }

        let url = format!("{}?id=eq.{}", self.rest_url("teams"), team_id);
        let resp = self
            .http
            .patch(&url)
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .header("Content-Type", "application/json")
            .header("Prefer", "return=minimal")
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase update_team_formation error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }
        Ok(())
    }

    // Delete a team and all its picks (cascade handles picks)
    pub async fn delete_team(&self, team_id: &str) -> Result<(), String> {
        let url = format!("{}?id=eq.{}", self.rest_url("teams"), team_id);
        let resp = self
            .http
            .delete(&url)
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase delete_team error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }
        Ok(())
    }

    pub async fn save_verdict(&self, payload: VerdictPayload) -> Result<String, String> {
        let id = Uuid::new_v4().to_string();
        let body = json!({
            "id": id,
            "session_id": payload.session_id,
            "winner_team_id": payload.winner_team_id,
            "report_json": payload.report_json,
        });

        let resp = self
            .http
            .post(self.rest_url("verdicts"))
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .header("Content-Type", "application/json")
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase save_verdict error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }

        Ok(id)
    }

    pub async fn get_session_summaries(&self) -> Result<Vec<serde_json::Value>, String> {
        let url = format!(
            "{}/rest/v1/sessions?select=*,session_constraints(*),teams(*,picks(*)),verdicts(*)&order=created_at.desc",
            self.url
        );

        let resp = self
            .http
            .get(&url)
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase get_sessions error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }

        resp.json::<Vec<serde_json::Value>>()
            .await
            .map_err(|e| e.to_string())
    }

    pub async fn get_session_full(&self, session_id: &str) -> Result<serde_json::Value, String> {
        let url = format!(
            "{}/rest/v1/sessions?id=eq.{}&select=*,session_constraints(*),teams(*,picks(*)),verdicts(*)&limit=1",
            self.url, session_id
        );

        let resp = self
            .http
            .get(&url)
            .header("apikey", &self.anon_key)
            .header("Authorization", format!("Bearer {}", &self.anon_key))
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!(
                "Supabase get_session_full error: {}",
                resp.text().await.unwrap_or_default()
            ));
        }

        let mut rows: Vec<Value> = resp.json().await.map_err(|e| e.to_string())?;
        rows.into_iter()
            .next()
            .ok_or_else(|| "Session not found".to_string())
    }
}
