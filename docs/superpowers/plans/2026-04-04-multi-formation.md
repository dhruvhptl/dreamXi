# Multi-Formation System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four formations (4-3-3 + three new), primary/alternate selection flow, and a mid-draft formation switch with zone-based pick remapping.

**Architecture:** Slot-index (0–10) replaces position-string as the unique key for picks. Each formation defines 11 `FormationSlot` objects with display label, zone, and row. The Supabase `picks` table gains `slot_index`; the `teams` table gains three formation columns. A remap algorithm preserves picks across formation switches using zone matching.

**Tech Stack:** Tauri 2, React 18, TypeScript, Zustand, Framer Motion, Rust (reqwest, serde_json), Supabase REST API, shadcn/ui

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `supabase_schema.sql` | Modify | Add migration SQL for slot_index + formation columns |
| `src/types.ts` | Modify | Add Zone, FormationId, FormationSlot, FormationConfig, DraftSlot; update Team, Pick |
| `src/formations.ts` | **Create** | All 4 FormationConfig objects + remapSlots algorithm |
| `src-tauri/src/types.rs` | Modify | Add formation fields to Team, TeamInput; add UpdateFormationInput |
| `src-tauri/src/supabase.rs` | Modify | create_team (formation cols), upsert_pick (slot_index), delete_pick, update_team_formation |
| `src-tauri/src/lib.rs` | Modify | upsert_pick command (slot_index), add update_team_formation command, update request_verdict |
| `src/store/useGameStore.ts` | Modify | DraftSlot/TeamDraft formation fields, setPick by slotIndex, new formation actions |
| `src/components/session/StepPlayerNames.tsx` | Modify | Formation selector buttons per player |
| `src/components/session/SessionWizard.tsx` | Modify | primaryFormations state, pass to create_session |
| `src/components/draft/PitchSlot.tsx` | Modify | pendingRemap orange highlight |
| `src/components/draft/PitchView.tsx` | Modify | Dynamic row rendering + formation toggle UI |
| `src/pages/DraftPage.tsx` | Modify | handlePick uses slotIndex, formation handlers, pendingRemap blocks verdict |
| `src-tauri/src/verdict.rs` | Modify | build_prompt includes formation labels |
| `src/pages/ReplayPage.tsx` | Modify | Coord lookup by slotIndex+formationId, remove Position type dependency |

---

## Task 1: Database Migration

**Files:**
- Modify: `supabase_schema.sql`

- [ ] **Step 1: Append migration SQL to schema file**

Add this block to the bottom of `supabase_schema.sql`:

```sql
-- ── Multi-formation migration ─────────────────────────────────────────────────

-- picks: add slot_index (0-10), swap unique key from position to slot_index
alter table picks add column if not exists slot_index integer;

-- Backfill slot_index for existing 4-3-3 data
update picks set slot_index = case position
  when 'GK'  then 0
  when 'LB'  then 1
  when 'CB1' then 2
  when 'CB2' then 3
  when 'RB'  then 4
  when 'CM1' then 5
  when 'CM2' then 6
  when 'CM3' then 7
  when 'LW'  then 8
  when 'ST'  then 9
  when 'RW'  then 10
  else 0
end
where slot_index is null;

-- Drop old constraint, add new one
alter table picks drop constraint if exists picks_team_position_unique;
alter table picks add constraint picks_team_slot_unique unique (team_id, slot_index);

-- teams: formation columns
alter table teams add column if not exists primary_formation text not null default '4-3-3';
alter table teams add column if not exists alternate_formation text;
alter table teams add column if not exists active_formation text not null default '4-3-3';
```

- [ ] **Step 2: Run migration in Supabase SQL editor**

Open the Supabase dashboard → SQL editor → paste the migration block above → Run.
Expected: no errors. Verify in Table Editor that `picks` has `slot_index` column and `teams` has `primary_formation`, `alternate_formation`, `active_formation`.

---

## Task 2: Update `src/types.ts`

**Files:**
- Modify: `src/types.ts`

- [ ] **Step 1: Replace the file content**

Replace `src/types.ts` with:

```typescript
// ── Formation types ───────────────────────────────────────────────────────────

export type Zone = "GK" | "DEF" | "MID_D" | "MID" | "MID_A" | "ATK";
export type FormationId = "4-3-3" | "4-1-2-1-2" | "4-3-2-1" | "4-3-1-2";

export interface FormationSlot {
  slotIndex: number;  // 0-10, unique within formation, used as DB key
  label: string;      // display label: "GK", "CB", "ST", "CDM", "CAM", "SS", etc.
  zone: Zone;
  row: number;        // 0 = GK end, ascending toward attack
}

export interface FormationConfig {
  id: FormationId;
  label: string;
  slots: FormationSlot[];
}

// ── Draft slot (lives in store, derived from FormationSlot + pick data) ────────

export interface DraftSlot {
  slotIndex: number;
  label: string;
  zone: Zone;
  footballer: string;
  pendingRemap: boolean;  // true = orange, blocks verdict
}

// ── Domain types ──────────────────────────────────────────────────────────────

export interface Session {
  id: string;
  name: string;
  scenario: string;
  createdAt: string;
}

export interface Team {
  id: string;
  sessionId: string;
  playerName: string;
  teamNumber: number;
  primaryFormation: FormationId;
  alternateFormation: FormationId | null;
  activeFormation: FormationId;
}

export interface Pick {
  id: string;
  teamId: string;
  playerName: string;
  slotIndex: number;
  label: string;  // display label stored alongside
}

export interface PositionBreakdownItem {
  position: string;
  picks: Record<string, string>;
  winner: string;
  reasoning: string;
}

export interface ComplianceNote {
  drafter: string;
  player: string;
  issue: string;
  suggestion: string;
}

export interface MatchEvent {
  minute: number;
  type: "goal" | "chance" | "save" | "tackle";
  team: string;
  player: string;
  description: string;
}

export interface RankingEntry {
  rank: number;
  drafter: string;
  teamNumber: number;
}

export interface VerdictReport {
  complianceNotes?: ComplianceNote[];
  matchEvents?: MatchEvent[];
  positionBreakdown: PositionBreakdownItem[];
  tacticalAnalysis: string;
  matchNarrative: string;
  predictedScoreline: Record<string, string>;
  rankings?: RankingEntry[];
  winnerTeamNumber: number;
  winnerPlayerName: string;
}

export interface Verdict {
  id: string;
  sessionId: string;
  winnerTeamId: string;
  reportJson: VerdictReport;
}

export interface SessionSummary {
  session: Session;
  constraints: string[];
  teams: Team[];
  verdict?: Verdict;
}
```

- [ ] **Step 2: Verify TypeScript compiles (ignore cascade errors for now)**

```bash
cd c:/Users/dhruv/projects/Dream/xi
npx tsc --noEmit 2>&1 | head -40
```

Expected: errors only about files that import the old `Position` type or `FORMATION_SLOTS` — that's expected at this stage, not about `types.ts` itself.

---

## Task 3: Create `src/formations.ts`

**Files:**
- Create: `src/formations.ts`

- [ ] **Step 1: Create the file**

```typescript
import type { FormationConfig, FormationId, DraftSlot, Zone } from "./types";

// ── Formation definitions ─────────────────────────────────────────────────────

export const FORMATIONS: FormationConfig[] = [
  {
    id: "4-3-3",
    label: "4-3-3",
    slots: [
      { slotIndex: 0, label: "GK",  zone: "GK",    row: 0 },
      { slotIndex: 1, label: "LB",  zone: "DEF",   row: 1 },
      { slotIndex: 2, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 3, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 4, label: "RB",  zone: "DEF",   row: 1 },
      { slotIndex: 5, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 6, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 7, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 8, label: "LW",  zone: "ATK",   row: 3 },
      { slotIndex: 9, label: "ST",  zone: "ATK",   row: 3 },
      { slotIndex: 10, label: "RW", zone: "ATK",   row: 3 },
    ],
  },
  {
    id: "4-1-2-1-2",
    label: "4-1-2-1-2",
    slots: [
      { slotIndex: 0, label: "GK",  zone: "GK",    row: 0 },
      { slotIndex: 1, label: "LB",  zone: "DEF",   row: 1 },
      { slotIndex: 2, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 3, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 4, label: "RB",  zone: "DEF",   row: 1 },
      { slotIndex: 5, label: "CDM", zone: "MID_D", row: 2 },
      { slotIndex: 6, label: "CM",  zone: "MID",   row: 3 },
      { slotIndex: 7, label: "CM",  zone: "MID",   row: 3 },
      { slotIndex: 8, label: "CAM", zone: "MID_A", row: 4 },
      { slotIndex: 9, label: "ST",  zone: "ATK",   row: 5 },
      { slotIndex: 10, label: "ST", zone: "ATK",   row: 5 },
    ],
  },
  {
    id: "4-3-2-1",
    label: "4-3-2-1",
    slots: [
      { slotIndex: 0, label: "GK",  zone: "GK",    row: 0 },
      { slotIndex: 1, label: "LB",  zone: "DEF",   row: 1 },
      { slotIndex: 2, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 3, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 4, label: "RB",  zone: "DEF",   row: 1 },
      { slotIndex: 5, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 6, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 7, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 8, label: "SS",  zone: "MID_A", row: 3 },
      { slotIndex: 9, label: "SS",  zone: "MID_A", row: 3 },
      { slotIndex: 10, label: "ST", zone: "ATK",   row: 4 },
    ],
  },
  {
    id: "4-3-1-2",
    label: "4-3-1-2",
    slots: [
      { slotIndex: 0, label: "GK",  zone: "GK",    row: 0 },
      { slotIndex: 1, label: "LB",  zone: "DEF",   row: 1 },
      { slotIndex: 2, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 3, label: "CB",  zone: "DEF",   row: 1 },
      { slotIndex: 4, label: "RB",  zone: "DEF",   row: 1 },
      { slotIndex: 5, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 6, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 7, label: "CM",  zone: "MID",   row: 2 },
      { slotIndex: 8, label: "CAM", zone: "MID_A", row: 3 },
      { slotIndex: 9, label: "ST",  zone: "ATK",   row: 4 },
      { slotIndex: 10, label: "ST", zone: "ATK",   row: 4 },
    ],
  },
];

export function getFormation(id: FormationId): FormationConfig {
  return FORMATIONS.find((f) => f.id === id) ?? FORMATIONS[0];
}

// ── Remap algorithm ───────────────────────────────────────────────────────────
// Zone processing order — lower zones fill first so overflow flows upward
const ZONE_ORDER: Zone[] = ["GK", "DEF", "MID_D", "MID", "MID_A", "ATK"];

// Where overflow picks go when the target formation has fewer slots in a zone
const ZONE_OVERFLOW: Partial<Record<Zone, Zone>> = {
  MID_D: "MID",
  MID_A: "MID",
  ATK:   "MID_A",
};

/**
 * Remap current draft slots onto a new formation using zone matching.
 * - Picks in the same zone map in order (left-to-right within the zone).
 * - Overflow picks try the adjacent zone; if still no room, they are dropped.
 * - Picks that land in a different zone are marked pendingRemap = true.
 * - GK and all four DEF slots map cleanly across all four formations.
 */
export function remapSlots(
  currentSlots: DraftSlot[],
  targetFormation: FormationConfig
): DraftSlot[] {
  // Build empty result from target formation
  const result: DraftSlot[] = targetFormation.slots.map((s) => ({
    slotIndex: s.slotIndex,
    label: s.label,
    zone: s.zone,
    footballer: "",
    pendingRemap: false,
  }));

  for (const zone of ZONE_ORDER) {
    const sourcePicks = currentSlots.filter(
      (s) => s.zone === zone && s.footballer.trim() !== ""
    );
    if (sourcePicks.length === 0) continue;

    const targetSlots = result.filter((s) => s.zone === zone && s.footballer === "");
    const matchCount = Math.min(sourcePicks.length, targetSlots.length);

    for (let i = 0; i < matchCount; i++) {
      targetSlots[i].footballer = sourcePicks[i].footballer;
    }

    // Overflow: picks that didn't fit in this zone
    const overflowPicks = sourcePicks.slice(matchCount);
    if (overflowPicks.length === 0) continue;

    const overflowZone = ZONE_OVERFLOW[zone];
    const overflowTargets = overflowZone
      ? result.filter((s) => s.zone === overflowZone && s.footballer === "")
      : [];

    const overflowCount = Math.min(overflowPicks.length, overflowTargets.length);
    for (let i = 0; i < overflowCount; i++) {
      overflowTargets[i].footballer = overflowPicks[i].footballer;
      overflowTargets[i].pendingRemap = true;
    }
    // Any remaining overflow is silently dropped (cannot preserve across formations)
  }

  return result;
}
```

- [ ] **Step 2: Verify no TypeScript errors in this file**

```bash
cd c:/Users/dhruv/projects/Dream/xi
npx tsc --noEmit 2>&1 | grep "formations.ts"
```

Expected: no output (no errors in formations.ts).

---

## Task 4: Update `src-tauri/src/types.rs`

**Files:**
- Modify: `src-tauri/src/types.rs`

- [ ] **Step 1: Replace the file**

```rust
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
```

- [ ] **Step 2: Verify Rust compiles**

```bash
cd c:/Users/dhruv/projects/Dream/xi/src-tauri
cargo build 2>&1 | grep "^error"
```

Expected: errors only about callers that pass wrong args to `create_team` — that's expected. No errors inside `types.rs` itself.

---

## Task 5: Update `src-tauri/src/supabase.rs`

**Files:**
- Modify: `src-tauri/src/supabase.rs`

- [ ] **Step 1: Update `create_team` to accept and store formation**

Replace the `create_team` method signature and body:

```rust
pub async fn create_team(
    &self,
    session_id: &str,
    player_name: &str,
    team_number: i32,
    primary_formation: &str,
) -> Result<Team, String> {
    let id = uuid::Uuid::new_v4().to_string();
    let body = serde_json::json!({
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

    let mut rows: Vec<serde_json::Value> = resp.json().await.map_err(|e| e.to_string())?;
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
```

- [ ] **Step 2: Update `upsert_pick` to use slot_index**

Replace the `upsert_pick` method:

```rust
pub async fn upsert_pick(
    &self,
    team_id: &str,
    slot_index: i32,
    label: &str,
    footballer: &str,
) -> Result<(), String> {
    let body = serde_json::json!({
        "id": uuid::Uuid::new_v4().to_string(),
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
```

- [ ] **Step 3: Update `delete_pick` to use slot_index**

Replace the `delete_pick` method:

```rust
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
```

- [ ] **Step 4: Add `update_team_formation` method**

Add after `delete_team`:

```rust
pub async fn update_team_formation(
    &self,
    team_id: &str,
    alternate_formation: Option<&str>,
    active_formation: &str,
) -> Result<(), String> {
    let mut body = serde_json::json!({
        "active_formation": active_formation,
    });
    if let Some(alt) = alternate_formation {
        body["alternate_formation"] = serde_json::json!(alt);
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
```

- [ ] **Step 5: Verify Rust compiles**

```bash
cd c:/Users/dhruv/projects/Dream/xi/src-tauri
cargo build 2>&1 | grep "^error"
```

Expected: errors only in `lib.rs` callers, none in `supabase.rs`.

---

## Task 6: Update `src-tauri/src/lib.rs`

**Files:**
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Update `create_session` to pass primary_formation**

In `create_session`, change the loop:

```rust
for t in &input.teams {
    let team = sb
        .create_team(&session.id, &t.player_name, t.team_number, &t.primary_formation)
        .await?;
    teams.push(team);
}
```

- [ ] **Step 2: Update `upsert_pick` command**

Replace the `upsert_pick` command function:

```rust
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
```

- [ ] **Step 3: Add `update_team_formation` command**

Add after `upsert_pick`:

```rust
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
```

- [ ] **Step 4: Update `request_verdict` to extract label + formation from teamsData**

In `request_verdict`, replace the `teams` extraction block:

```rust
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
```

And update the `build_prompt` call:

```rust
let prompt = verdict::build_prompt(&session_name, &scenario, &constraints, &teams);
```

- [ ] **Step 5: Register `update_team_formation` in the invoke handler**

In `tauri::generate_handler![]`, add `update_team_formation`:

```rust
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
```

- [ ] **Step 6: Verify Rust compiles cleanly**

```bash
cd c:/Users/dhruv/projects/Dream/xi/src-tauri
cargo build 2>&1 | grep "^error"
```

Expected: errors about `build_prompt` signature mismatch (fixed in Task 13) and the `add_team` command which doesn't pass `primary_formation` yet. Note these — fix after Task 13.

---

## Task 7: Update `src/store/useGameStore.ts`

**Files:**
- Modify: `src/store/useGameStore.ts`

- [ ] **Step 1: Replace the file**

```typescript
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { Session, Team, VerdictReport, DraftSlot, FormationId } from "../types";
import { getFormation, remapSlots } from "../formations";

export interface TeamDraft {
  team: Team;
  slots: DraftSlot[];
  locked: boolean;
  primaryFormation: FormationId;
  alternateFormation: FormationId | null;
  activeFormation: FormationId;
}

interface GameState {
  currentSession: Session | null;
  constraints: string[];
  teamCount: 2 | 3;
  teamDrafts: TeamDraft[];
  activeTeamIndex: number;
  phase: "setup" | "draft" | "verdict";
  verdict: VerdictReport | null;
  verdictPrompt: string;
  isLoadingVerdict: boolean;
  timerEnabled: boolean;
  timerDuration: number;
  replayCompleted: boolean;

  setSession: (session: Session) => void;
  setConstraints: (tags: string[]) => void;
  setTeamCount: (n: 2 | 3) => void;
  initTeams: (teams: Team[]) => void;
  setActiveTeam: (index: number) => void;
  setPick: (teamIndex: number, slotIndex: number, footballer: string) => void;
  lockTeam: (teamIndex: number) => void;
  addTeam: (team: Team) => void;
  removeTeam: (teamId: string) => void;
  setAlternateFormation: (teamIndex: number, formationId: FormationId) => void;
  switchFormation: (teamIndex: number) => void;
  clearPendingSlot: (teamIndex: number, slotIndex: number) => void;
  setVerdict: (v: VerdictReport, prompt?: string) => void;
  setLoadingVerdict: (loading: boolean) => void;
  setPhase: (phase: "setup" | "draft" | "verdict") => void;
  setTimer: (enabled: boolean, duration: number) => void;
  setReplayCompleted: (v: boolean) => void;
  reset: () => void;
}

function emptySlots(formationId: FormationId = "4-3-3"): DraftSlot[] {
  return getFormation(formationId).slots.map((s) => ({
    slotIndex: s.slotIndex,
    label: s.label,
    zone: s.zone,
    footballer: "",
    pendingRemap: false,
  }));
}

export function slotsFromPicks(
  picks: { slot_index: number; position: string; player_name: string }[],
  formationId: FormationId = "4-3-3"
): DraftSlot[] {
  return getFormation(formationId).slots.map((s) => {
    const pick = picks.find((p) => p.slot_index === s.slotIndex);
    return {
      slotIndex: s.slotIndex,
      label: pick ? pick.position : s.label,
      zone: s.zone,
      footballer: pick?.player_name ?? "",
      pendingRemap: false,
    };
  });
}

export const useGameStore = create<GameState>((set) => ({
  currentSession: null,
  constraints: [],
  teamCount: 2,
  teamDrafts: [],
  activeTeamIndex: 0,
  phase: "setup",
  verdict: null,
  verdictPrompt: "",
  isLoadingVerdict: false,
  timerEnabled: false,
  timerDuration: 60,
  replayCompleted: false,

  setSession: (session) => set({ currentSession: session }),
  setConstraints: (tags) => set({ constraints: tags }),
  setTeamCount: (n) => set({ teamCount: n }),

  initTeams: (teams) =>
    set({
      teamDrafts: teams.map((team) => ({
        team,
        slots: emptySlots(team.activeFormation),
        locked: false,
        primaryFormation: team.primaryFormation,
        alternateFormation: team.alternateFormation,
        activeFormation: team.activeFormation,
      })),
    }),

  setActiveTeam: (index) => set({ activeTeamIndex: index }),

  setPick: (teamIndex, slotIndex, footballer) =>
    set((state) => ({
      teamDrafts: state.teamDrafts.map((d, i) => {
        if (i !== teamIndex) return d;
        return {
          ...d,
          slots: d.slots.map((s) =>
            s.slotIndex === slotIndex
              ? { ...s, footballer, pendingRemap: false }
              : s
          ),
        };
      }),
    })),

  lockTeam: (teamIndex) =>
    set((state) => ({
      teamDrafts: state.teamDrafts.map((d, i) =>
        i === teamIndex ? { ...d, locked: true } : d
      ),
    })),

  addTeam: (team) =>
    set((state) => ({
      teamDrafts: [
        ...state.teamDrafts,
        {
          team,
          slots: emptySlots(team.activeFormation),
          locked: false,
          primaryFormation: team.primaryFormation,
          alternateFormation: null,
          activeFormation: team.activeFormation,
        },
      ],
      teamCount: Math.min(state.teamDrafts.length + 1, 3) as 2 | 3,
    })),

  removeTeam: (teamId) =>
    set((state) => {
      const drafts = state.teamDrafts.filter((d) => d.team.id !== teamId);
      return {
        teamDrafts: drafts,
        teamCount: Math.max(drafts.length, 2) as 2 | 3,
      };
    }),

  setAlternateFormation: (teamIndex, formationId) =>
    set((state) => ({
      teamDrafts: state.teamDrafts.map((d, i) =>
        i === teamIndex ? { ...d, alternateFormation: formationId } : d
      ),
    })),

  switchFormation: (teamIndex) =>
    set((state) => ({
      teamDrafts: state.teamDrafts.map((d, i) => {
        if (i !== teamIndex || !d.alternateFormation) return d;
        const newFormationId =
          d.activeFormation === d.primaryFormation
            ? d.alternateFormation
            : d.primaryFormation;
        const newSlots = remapSlots(d.slots, getFormation(newFormationId));
        return { ...d, activeFormation: newFormationId, slots: newSlots };
      }),
    })),

  clearPendingSlot: (teamIndex, slotIndex) =>
    set((state) => ({
      teamDrafts: state.teamDrafts.map((d, i) => {
        if (i !== teamIndex) return d;
        return {
          ...d,
          slots: d.slots.map((s) =>
            s.slotIndex === slotIndex
              ? { ...s, footballer: "", pendingRemap: false }
              : s
          ),
        };
      }),
    })),

  setVerdict: (verdict, prompt = "") => set({ verdict, verdictPrompt: prompt }),
  setLoadingVerdict: (loading) => set({ isLoadingVerdict: loading }),
  setPhase: (phase) => set({ phase }),
  setTimer: (enabled, duration) =>
    set({ timerEnabled: enabled, timerDuration: duration }),
  setReplayCompleted: (v) => set({ replayCompleted: v }),

  reset: () =>
    set({
      currentSession: null,
      constraints: [],
      teamCount: 2,
      teamDrafts: [],
      activeTeamIndex: 0,
      phase: "setup",
      verdict: null,
      verdictPrompt: "",
      isLoadingVerdict: false,
      timerEnabled: false,
      timerDuration: 60,
      replayCompleted: false,
    }),
}));
```

- [ ] **Step 2: Verify TypeScript**

```bash
cd c:/Users/dhruv/projects/Dream/xi
npx tsc --noEmit 2>&1 | grep "useGameStore\|formations"
```

Expected: errors only in files that haven't been updated yet (DraftPage, PitchView, etc.), none inside the store file itself.

---

## Task 8: Update `src/components/session/StepPlayerNames.tsx`

**Files:**
- Modify: `src/components/session/StepPlayerNames.tsx`

- [ ] **Step 1: Replace the file**

```tsx
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import type { FormationId } from "@/types";
import { FORMATIONS } from "@/formations";

interface Props {
  sessionName: string;
  teamCount: 2 | 3;
  playerNames: string[];
  primaryFormations: FormationId[];
  onSessionName: (v: string) => void;
  onTeamCount: (n: 2 | 3) => void;
  onPlayerName: (i: number, v: string) => void;
  onPrimaryFormation: (i: number, id: FormationId) => void;
  onNext: () => void;
}

export default function StepPlayerNames({
  sessionName,
  teamCount,
  playerNames,
  primaryFormations,
  onSessionName,
  onTeamCount,
  onPlayerName,
  onPrimaryFormation,
  onNext,
}: Props) {
  const valid =
    sessionName.trim().length > 0 &&
    playerNames.slice(0, teamCount).every((n) => n.trim().length > 0);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="session-name">Session name</Label>
        <Input
          id="session-name"
          placeholder="e.g. Premier League legends"
          value={sessionName}
          onChange={(e) => onSessionName(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label>Number of teams</Label>
        <div className="flex gap-2">
          {([2, 3] as const).map((n) => (
            <Button
              key={n}
              variant={teamCount === n ? "default" : "outline"}
              onClick={() => onTeamCount(n)}
              type="button"
            >
              {n} Teams
            </Button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <Label>Players & formations</Label>
        {Array.from({ length: teamCount }, (_, i) => (
          <div key={i} className="space-y-2">
            <Input
              placeholder={`Player ${i + 1}`}
              value={playerNames[i] ?? ""}
              onChange={(e) => onPlayerName(i, e.target.value)}
            />
            <div className="flex gap-1 flex-wrap">
              {FORMATIONS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onPrimaryFormation(i, f.id)}
                  className={[
                    "px-2 py-1 text-xs rounded border transition-colors",
                    primaryFormations[i] === f.id
                      ? "bg-primary text-primary-foreground border-primary"
                      : "border-border text-muted-foreground hover:border-foreground hover:text-foreground",
                  ].join(" ")}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Button onClick={onNext} disabled={!valid} className="w-full">
        Next
      </Button>
    </div>
  );
}
```

---

## Task 9: Update `src/components/session/SessionWizard.tsx`

**Files:**
- Modify: `src/components/session/SessionWizard.tsx`

- [ ] **Step 1: Replace the file**

```tsx
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { useGameStore } from "@/store/useGameStore";
import StepPlayerNames from "./StepPlayerNames";
import StepConstraints from "./StepConstraints";
import StepScenario from "./StepScenario";
import type { Session, Team, FormationId } from "@/types";

const STEPS = ["Players", "Constraints", "Scenario"];

export default function SessionWizard() {
  const navigate = useNavigate();
  const { setSession, setConstraints, setTeamCount, initTeams, setPhase, setTimer } =
    useGameStore();

  const [step, setStep] = useState(0);
  const [sessionName, setSessionName] = useState("");
  const [teamCount, setTeamCountLocal] = useState<2 | 3>(2);
  const [playerNames, setPlayerNames] = useState(["", "", ""]);
  const [primaryFormations, setPrimaryFormations] = useState<FormationId[]>([
    "4-3-3", "4-3-3", "4-3-3",
  ]);
  const [tags, setTags] = useState<string[]>([]);
  const [scenario, setScenario] = useState("");
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [timerDuration, setTimerDuration] = useState(60);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handlePlayerName(i: number, v: string) {
    setPlayerNames((prev) => { const next = [...prev]; next[i] = v; return next; });
  }

  function handlePrimaryFormation(i: number, id: FormationId) {
    setPrimaryFormations((prev) => { const next = [...prev]; next[i] = id; return next; });
  }

  async function handleSubmit() {
    setLoading(true);
    setError(null);
    try {
      const teams = playerNames
        .slice(0, teamCount)
        .map((playerName, i) => ({
          playerName,
          teamNumber: i + 1,
          primaryFormation: primaryFormations[i] ?? "4-3-3",
        }));

      const result = await invoke<[Session, Team[]]>("create_session", {
        input: { name: sessionName, scenario, constraints: tags, teams },
      });

      const [session, createdTeams] = result;
      setSession(session);
      setConstraints(tags);
      setTeamCount(teamCount);
      initTeams(createdTeams);
      setTimer(timerEnabled, timerDuration);
      setPhase("draft");
      navigate("/draft");
    } catch (e) {
      setError(String(e));
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md w-full mx-auto">
      <div className="flex items-center gap-0 mb-8">
        {STEPS.map((label, i) => (
          <div key={i} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors ${
                  i <= step
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {i < step ? "✓" : i + 1}
              </div>
              <span className="text-xs mt-1 text-muted-foreground">{label}</span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`flex-1 h-px mx-2 mb-5 transition-colors ${i < step ? "bg-primary" : "bg-border"}`} />
            )}
          </div>
        ))}
      </div>

      {step === 0 && (
        <StepPlayerNames
          sessionName={sessionName}
          teamCount={teamCount}
          playerNames={playerNames}
          primaryFormations={primaryFormations}
          onSessionName={setSessionName}
          onTeamCount={setTeamCountLocal}
          onPlayerName={handlePlayerName}
          onPrimaryFormation={handlePrimaryFormation}
          onNext={() => setStep(1)}
        />
      )}
      {step === 1 && (
        <StepConstraints
          tags={tags}
          onTags={setTags}
          onNext={() => setStep(2)}
          onBack={() => setStep(0)}
        />
      )}
      {step === 2 && (
        <StepScenario
          scenario={scenario}
          timerEnabled={timerEnabled}
          timerDuration={timerDuration}
          onScenario={setScenario}
          onTimerEnabled={setTimerEnabled}
          onTimerDuration={setTimerDuration}
          onSubmit={handleSubmit}
          onBack={() => setStep(1)}
          loading={loading}
        />
      )}

      {error && <p className="mt-4 text-sm text-destructive text-center">{error}</p>}
    </div>
  );
}
```

---

## Task 10: Update `src/components/draft/PitchSlot.tsx`

**Files:**
- Modify: `src/components/draft/PitchSlot.tsx`

- [ ] **Step 1: Add `pendingRemap` prop and orange highlight**

```tsx
import { useState, useRef, useEffect } from "react";
import { AlertTriangle } from "lucide-react";

interface Props {
  positionLabel: string;
  footballer: string;
  locked: boolean;
  isDuplicate: boolean;
  pendingRemap?: boolean;
  onChange: (value: string) => void;
  onClearPending?: () => void;
}

export default function PitchSlot({
  positionLabel,
  footballer,
  locked,
  isDuplicate,
  pendingRemap = false,
  onChange,
  onClearPending,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(footballer);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setDraft(footballer); }, [footballer]);
  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  function handleOpen() {
    if (locked) return;
    setDraft(footballer);
    setEditing(true);
  }

  function handleCommit() {
    const trimmed = draft.trim();
    onChange(trimmed);
    setEditing(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") handleCommit();
    if (e.key === "Escape") setEditing(false);
  }

  const filled = footballer.trim().length > 0;

  const borderColor = isDuplicate
    ? "border-red-300 bg-red-500/80"
    : pendingRemap
    ? "border-orange-400 bg-orange-500/30"
    : filled
    ? "border-white bg-white/20"
    : "border-white/40 bg-white/10 border-dashed";

  return (
    <div className="flex flex-col items-center gap-1 relative">
      {editing ? (
        <div className="flex flex-col items-center gap-1">
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={handleCommit}
            onKeyDown={handleKeyDown}
            placeholder="Name..."
            className="w-20 text-center text-xs bg-white/90 border border-white/60 rounded px-1 py-0.5 outline-none text-gray-900 placeholder:text-gray-400"
          />
          <span className="text-[10px] font-bold text-white/70 uppercase tracking-wider">
            {positionLabel}
          </span>
        </div>
      ) : (
        <div className="relative">
          <button
            onClick={handleOpen}
            disabled={locked}
            title={pendingRemap ? "Position couldn't be remapped — reassign or clear" : undefined}
            className={[
              "w-12 h-12 rounded-full border-2 flex flex-col items-center justify-center transition-all",
              locked ? "cursor-default" : "cursor-pointer hover:scale-105",
              borderColor,
              "text-white",
            ].join(" ")}
          >
            {filled ? (
              <span className="text-[9px] font-semibold text-center leading-tight px-0.5 break-words max-w-full">
                {footballer.trim().split(" ").slice(-1)[0]}
              </span>
            ) : (
              <span className="text-[9px] font-bold opacity-60">{positionLabel}</span>
            )}
          </button>
          {pendingRemap && !locked && (
            <button
              onClick={(e) => { e.stopPropagation(); onClearPending?.(); }}
              className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-orange-500 flex items-center justify-center"
              title="Clear this slot"
            >
              <AlertTriangle size={9} className="text-white" />
            </button>
          )}
        </div>
      )}

      {filled && !editing && (
        <span
          className={[
            "text-[10px] font-medium text-center leading-tight max-w-[64px] truncate",
            isDuplicate ? "text-red-300" : pendingRemap ? "text-orange-300" : "text-white/90",
          ].join(" ")}
          title={footballer}
        >
          {footballer.trim()}
        </span>
      )}

      {isDuplicate && !editing && (
        <span className="text-[9px] text-red-300 font-semibold">duplicate</span>
      )}
      {pendingRemap && !isDuplicate && !editing && (
        <span className="text-[9px] text-orange-300 font-semibold">reassign</span>
      )}
    </div>
  );
}
```

---

## Task 11: Update `src/components/draft/PitchView.tsx`

**Files:**
- Modify: `src/components/draft/PitchView.tsx`

- [ ] **Step 1: Replace the file**

```tsx
import { useState, useEffect, useRef, useMemo } from "react";
import PitchSlot from "./PitchSlot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Lock, Trash2 } from "lucide-react";
import type { TeamDraft } from "@/store/useGameStore";
import type { DraftSlot, FormationId } from "@/types";
import { FORMATIONS } from "@/formations";

interface Props {
  teamDraft: TeamDraft;
  teamIndex: number;
  canRemove: boolean;
  duplicates: Set<string>;
  timerEnabled?: boolean;
  timerDuration?: number;
  onPick: (slotIndex: number, label: string, footballer: string) => void;
  onLock: () => void;
  onRemove: () => void;
  onTimerExpire?: () => void;
  onSwitchFormation?: () => void;
  onSetAlternateFormation?: (formationId: FormationId) => void;
  onClearPendingSlot?: (slotIndex: number) => void;
}

export default function PitchView({
  teamDraft,
  teamIndex,
  canRemove,
  duplicates,
  timerEnabled = false,
  timerDuration = 60,
  onPick,
  onLock,
  onRemove,
  onTimerExpire,
  onSwitchFormation,
  onSetAlternateFormation,
  onClearPendingSlot,
}: Props) {
  const { team, slots, locked, primaryFormation, alternateFormation, activeFormation } = teamDraft;
  const filled = slots.filter((s) => s.footballer.trim().length > 0).length;
  const complete = filled === 11;
  const hasPending = slots.some((s) => s.pendingRemap);

  const [timeLeft, setTimeLeft] = useState(timerDuration);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!timerEnabled || locked) return;
    setTimeLeft(timerDuration);
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) { onTimerExpire?.(); return timerDuration; }
        return t - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerEnabled, timerDuration, locked, filled]);

  const timerPct = timeLeft / timerDuration;
  const timerColor = timerPct > 0.5 ? "#4ade80" : timerPct > 0.25 ? "#facc15" : "#f87171";
  const circumference = 2 * Math.PI * 10;

  // Group slots by row (descending = attack at top, GK at bottom)
  const rowGroups = useMemo(() => {
    const map = new Map<number, DraftSlot[]>();
    for (const slot of slots) {
      const group = map.get(slot.row) ?? [];
      group.push(slot);
      map.set(slot.row, group);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => b - a)
      .map(([, rowSlots]) => rowSlots);
  }, [slots]);

  const alternateCandidates = FORMATIONS.filter((f) => f.id !== primaryFormation);

  return (
    <div className="flex flex-col gap-3 flex-1 min-w-[280px] max-w-[380px]">
      {/* Header */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <div>
            <h2 className="font-semibold text-sm">{team.playerName}</h2>
            <p className="text-xs text-muted-foreground">
              Team {teamIndex + 1} · {filled}/11
              {hasPending && <span className="text-orange-400 ml-1">· resolve ⚠</span>}
            </p>
          </div>
          {timerEnabled && !locked && (
            <div className="relative flex items-center justify-center w-8 h-8">
              <svg width="32" height="32" className="-rotate-90">
                <circle cx="16" cy="16" r="10" fill="none" stroke="#e5e7eb" strokeWidth="3" />
                <circle
                  cx="16" cy="16" r="10" fill="none"
                  stroke={timerColor} strokeWidth="3"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - timerPct)}
                  strokeLinecap="round"
                  style={{ transition: "stroke-dashoffset 1s linear, stroke 0.3s" }}
                />
              </svg>
              <span className="absolute text-[10px] font-bold" style={{ color: timerColor }}>
                {timeLeft}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1">
          {!locked && canRemove && (
            <Button
              size="icon" variant="ghost"
              className="h-7 w-7 text-muted-foreground hover:text-destructive"
              onClick={onRemove}
            >
              <Trash2 size={13} />
            </Button>
          )}
          {locked ? (
            <Badge variant="secondary" className="gap-1"><Lock size={11} /> Locked</Badge>
          ) : (
            <Button size="sm" variant="outline" onClick={onLock} disabled={!complete || hasPending}>
              Lock
            </Button>
          )}
        </div>
      </div>

      {/* Formation toggle */}
      {!locked && (
        <div className="flex items-center gap-2 px-1">
          <span className="text-xs text-muted-foreground">Formation:</span>
          {alternateFormation ? (
            <Button
              size="sm" variant="ghost"
              className="text-xs h-6 px-2 text-white/70 hover:text-white"
              onClick={onSwitchFormation}
            >
              {primaryFormation} ↔ {alternateFormation}
              {activeFormation !== primaryFormation && (
                <span className="ml-1 text-[10px] text-muted-foreground">(alt active)</span>
              )}
            </Button>
          ) : (
            <select
              className="text-xs bg-background border border-border rounded px-1 py-0.5 text-muted-foreground"
              value=""
              onChange={(e) => {
                if (e.target.value) onSetAlternateFormation?.(e.target.value as FormationId);
              }}
            >
              <option value="">+ Set alternate...</option>
              {alternateCandidates.map((f) => (
                <option key={f.id} value={f.id}>{f.label}</option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Pitch */}
      <div className="relative rounded-xl overflow-hidden" style={{ height: "520px" }}>
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(180deg, #2d7a2d 0%, #1e5c1e 50%, #2d7a2d 100%)" }}
        />
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 300 520" preserveAspectRatio="none">
          <rect x="10" y="10" width="280" height="500" fill="none" stroke="white" strokeWidth="1.5" opacity="0.4" />
          <line x1="10" y1="260" x2="290" y2="260" stroke="white" strokeWidth="1.5" opacity="0.4" />
          <circle cx="150" cy="260" r="45" fill="none" stroke="white" strokeWidth="1.5" opacity="0.4" />
          <circle cx="150" cy="260" r="2" fill="white" opacity="0.4" />
          <rect x="75" y="10" width="150" height="75" fill="none" stroke="white" strokeWidth="1.5" opacity="0.4" />
          <rect x="110" y="10" width="80" height="30" fill="none" stroke="white" strokeWidth="1.5" opacity="0.4" />
          <rect x="75" y="435" width="150" height="75" fill="none" stroke="white" strokeWidth="1.5" opacity="0.4" />
          <rect x="110" y="480" width="80" height="30" fill="none" stroke="white" strokeWidth="1.5" opacity="0.4" />
        </svg>

        <div className="absolute inset-0 flex flex-col justify-around items-center py-5 px-3">
          {rowGroups.map((rowSlots, ri) => (
            <div key={ri} className="flex justify-around w-full">
              {rowSlots.map((slot) => {
                const norm = slot.footballer.trim().toLowerCase();
                const isDuplicate = norm.length > 0 && duplicates.has(norm);
                return (
                  <PitchSlot
                    key={slot.slotIndex}
                    positionLabel={slot.label}
                    footballer={slot.footballer}
                    locked={locked}
                    isDuplicate={isDuplicate}
                    pendingRemap={slot.pendingRemap}
                    onChange={(v) => onPick(slot.slotIndex, slot.label, v)}
                    onClearPending={() => onClearPendingSlot?.(slot.slotIndex)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

---

## Task 12: Update `src/pages/DraftPage.tsx`

**Files:**
- Modify: `src/pages/DraftPage.tsx`

- [ ] **Step 1: Replace the file**

```tsx
import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useGameStore } from "@/store/useGameStore";
import PitchView from "@/components/draft/PitchView";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Loader2, Home, UserPlus } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { VerdictReport, Team, FormationId } from "@/types";

export default function DraftPage() {
  const navigate = useNavigate();
  const {
    currentSession, constraints, teamDrafts,
    isLoadingVerdict, timerEnabled, timerDuration,
    setPick, lockTeam, addTeam, removeTeam,
    setAlternateFormation, switchFormation, clearPendingSlot,
    setVerdict, setLoadingVerdict, setPhase, phase, reset,
  } = useGameStore();

  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [addPlayerOpen, setAddPlayerOpen] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState("");
  const [addingPlayer, setAddingPlayer] = useState(false);
  const unlistenRef = useRef<(() => void) | null>(null);

  useEffect(() => { if (phase !== "draft") navigate("/"); }, [phase, navigate]);

  if (!currentSession) return null;

  const allLocked = teamDrafts.length > 0 && teamDrafts.every((d) => d.locked);
  const allComplete = teamDrafts.length > 0 && teamDrafts.every((d) =>
    d.slots.every((s) => s.footballer.trim().length > 0)
  );
  const hasPendingRemap = teamDrafts.some((td) => td.slots.some((s) => s.pendingRemap));
  const verdictReady = (allLocked || allComplete) && !hasPendingRemap;
  const canAddTeam = teamDrafts.length < 3;

  const duplicates = (() => {
    const counts = new Map<string, number>();
    for (const td of teamDrafts) {
      for (const slot of td.slots) {
        const norm = slot.footballer.trim().toLowerCase();
        if (norm) counts.set(norm, (counts.get(norm) ?? 0) + 1);
      }
    }
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  })();

  function handleHomeClick() { setLeaveDialogOpen(true); }
  function handleLeaveConfirm() { setLeaveDialogOpen(false); reset(); navigate("/"); }

  async function handlePick(teamIndex: number, slotIndex: number, label: string, footballer: string) {
    setPick(teamIndex, slotIndex, footballer);
    const teamId = teamDrafts[teamIndex].team.id;
    try {
      await invoke("upsert_pick", { teamId, slotIndex, label, footballer });
    } catch (e) {
      console.error("Failed to save pick:", e);
    }
  }

  async function handleSetAlternateFormation(teamIndex: number, formationId: FormationId) {
    setAlternateFormation(teamIndex, formationId);
    const teamId = teamDrafts[teamIndex].team.id;
    const currentActive = teamDrafts[teamIndex].activeFormation;
    try {
      await invoke("update_team_formation", {
        input: { teamId, alternateFormation: formationId, activeFormation: currentActive },
      });
    } catch (e) {
      console.error("Failed to save alternate formation:", e);
    }
  }

  async function handleSwitchFormation(teamIndex: number) {
    const td = teamDrafts[teamIndex];
    if (!td.alternateFormation) return;
    const newActive = td.activeFormation === td.primaryFormation
      ? td.alternateFormation
      : td.primaryFormation;
    switchFormation(teamIndex);
    try {
      await invoke("update_team_formation", {
        input: { teamId: td.team.id, alternateFormation: td.alternateFormation, activeFormation: newActive },
      });
    } catch (e) {
      console.error("Failed to persist formation switch:", e);
    }
  }

  async function handleAddPlayer() {
    if (!newPlayerName.trim() || !currentSession) return;
    setAddingPlayer(true);
    try {
      const teamNumber = teamDrafts.length + 1;
      const team = await invoke<Team>("add_team", {
        sessionId: currentSession.id,
        playerName: newPlayerName.trim(),
        teamNumber,
        primaryFormation: "4-3-3",
      });
      addTeam(team);
      setNewPlayerName("");
      setAddPlayerOpen(false);
    } catch (e) {
      console.error("Failed to add player:", e);
    } finally {
      setAddingPlayer(false);
    }
  }

  function handleTimerExpire(teamIndex: number) {
    const td = teamDrafts[teamIndex];
    if (!td) return;
    const emptySlot = td.slots.find((s) => s.footballer.trim().length === 0);
    if (emptySlot) {
      handlePick(teamIndex, emptySlot.slotIndex, emptySlot.label, "—");
    }
  }

  async function handleRemoveTeam(teamId: string) {
    try {
      await invoke("remove_team", { teamId });
      removeTeam(teamId);
    } catch (e) {
      console.error("Failed to remove team:", e);
    }
  }

  async function handleGetVerdict() {
    if (!currentSession) return;
    setLoadingVerdict(true);
    unlistenRef.current = await listen<string>("verdict_token", () => {});

    const teamsData = teamDrafts.map((td) => ({
      playerName: td.team.playerName,
      teamId: td.team.id,
      primaryFormation: td.primaryFormation,
      alternateFormation: td.alternateFormation,
      activeFormation: td.activeFormation,
      picks: td.slots.map((s) => ({
        slotIndex: s.slotIndex,
        label: s.label,
        footballer: s.footballer,
      })),
    }));

    const promptLines = [
      `Session: ${currentSession.name}`,
      currentSession.scenario ? `Scenario: ${currentSession.scenario}` : "",
      constraints.length ? `Constraints: ${constraints.join(", ")}` : "",
      ...teamDrafts.flatMap((td) => [
        `\n--- ${td.team.playerName}'s XI (${td.activeFormation}) ---`,
        ...td.slots.map((s) => `  ${s.label}: ${s.footballer}`),
      ]),
    ].filter(Boolean).join("\n");

    navigate("/replay");

    try {
      const report = await invoke<VerdictReport>("request_verdict", {
        sessionId: currentSession.id,
        sessionName: currentSession.name,
        scenario: currentSession.scenario,
        constraints,
        teamsData,
      });
      unlistenRef.current?.();
      unlistenRef.current = null;
      setLoadingVerdict(false);
      setVerdict(report, promptLines);
      setPhase("verdict");
    } catch (e) {
      console.error(e);
      unlistenRef.current?.();
      unlistenRef.current = null;
      setLoadingVerdict(false);
      navigate("/verdict");
    }
  }

  const pitchProps = (td: typeof teamDrafts[number], i: number) => ({
    teamDraft: td,
    teamIndex: i,
    duplicates,
    timerEnabled,
    timerDuration,
    onPick: (slotIndex: number, label: string, footballer: string) =>
      handlePick(i, slotIndex, label, footballer),
    onLock: () => lockTeam(i),
    onRemove: () => handleRemoveTeam(td.team.id),
    onTimerExpire: () => handleTimerExpire(i),
    onSwitchFormation: () => handleSwitchFormation(i),
    onSetAlternateFormation: (f: FormationId) => handleSetAlternateFormation(i, f),
    onClearPendingSlot: (slotIndex: number) => {
      clearPendingSlot(i, slotIndex);
      handlePick(i, slotIndex, teamDrafts[i].slots.find(s => s.slotIndex === slotIndex)?.label ?? "", "");
    },
  });

  return (
    <div className="min-h-screen bg-background flex flex-col relative">
      {isLoadingVerdict && (
        <div className="absolute inset-0 z-50 bg-background/95 backdrop-blur-sm flex flex-col items-center justify-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">The judge is deliberating...</p>
        </div>
      )}

      <div className="border-b px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={handleHomeClick}
            className="font-bold tracking-tight text-lg hover:opacity-70 transition-opacity"
          >
            XI
          </button>
          <span className="text-muted-foreground">/</span>
          <span className="font-medium text-sm">{currentSession.name}</span>
        </div>
        <div className="flex items-center gap-2">
          {constraints.map((c) => (
            <Badge key={c} variant="outline" className="text-xs">{c}</Badge>
          ))}
          {canAddTeam && (
            <Button variant="outline" size="sm" onClick={() => setAddPlayerOpen(true)}>
              <UserPlus size={14} className="mr-1" /> Add Player
            </Button>
          )}
          {verdictReady && (
            <Button onClick={handleGetVerdict} disabled={isLoadingVerdict}>
              {isLoadingVerdict ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Judging...</>
              ) : (
                "Get Verdict"
              )}
            </Button>
          )}
          {hasPendingRemap && !verdictReady && (
            <span className="text-xs text-orange-400">Resolve ⚠ positions first</span>
          )}
        </div>
      </div>

      {currentSession.scenario && (
        <div className="px-6 py-2 bg-muted/40 border-b text-sm text-muted-foreground">
          {currentSession.scenario}
        </div>
      )}

      <div className="flex-1 p-6 overflow-auto">
        {teamDrafts.length >= 3 ? (
          <Tabs defaultValue="0" className="w-full">
            <TabsList className="mb-4">
              {teamDrafts.map((td, i) => (
                <TabsTrigger key={td.team.id} value={String(i)}>
                  {td.team.playerName}
                </TabsTrigger>
              ))}
            </TabsList>
            {teamDrafts.map((td, i) => (
              <TabsContent key={td.team.id} value={String(i)} className="flex justify-center">
                <PitchView canRemove={true} {...pitchProps(td, i)} />
              </TabsContent>
            ))}
          </Tabs>
        ) : (
          <div className="flex gap-6 justify-center">
            {teamDrafts.map((td, i) => (
              <PitchView key={td.team.id} canRemove={false} {...pitchProps(td, i)} />
            ))}
          </div>
        )}
      </div>

      <Dialog open={leaveDialogOpen} onOpenChange={setLeaveDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Leave session?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            Your picks are saved and this session can be resumed from the home screen.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeaveDialogOpen(false)}>Stay</Button>
            <Button onClick={handleLeaveConfirm}>
              <Home size={14} className="mr-1" /> Go home
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addPlayerOpen} onOpenChange={setAddPlayerOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add player</DialogTitle></DialogHeader>
          <Input
            placeholder="Player name"
            value={newPlayerName}
            onChange={(e) => setNewPlayerName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddPlayer()}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddPlayerOpen(false)}>Cancel</Button>
            <Button onClick={handleAddPlayer} disabled={!newPlayerName.trim() || addingPlayer}>
              {addingPlayer ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

- [ ] **Step 2: Fix `add_team` Rust command to accept primaryFormation**

In `src-tauri/src/lib.rs`, update the `add_team` command:

```rust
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
```

- [ ] **Step 3: Verify TypeScript compiles cleanly across the frontend**

```bash
cd c:/Users/dhruv/projects/Dream/xi
npx tsc --noEmit 2>&1 | grep -v "node_modules"
```

Expected: errors only in `ReplayPage.tsx` (uses old `Position` type) — addressed in Task 14.

---

## Task 13: Update `src-tauri/src/verdict.rs` — build_prompt

**Files:**
- Modify: `src-tauri/src/verdict.rs`

- [ ] **Step 1: Update `build_prompt` signature and body**

Replace `build_prompt`:

```rust
pub fn build_prompt(
    session_name: &str,
    scenario: &str,
    constraints: &[String],
    teams: &[(String, String, String, Vec<(String, String)>)],
    // (player_name, primary_formation, active_formation, picks: [(label, footballer)])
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
```

- [ ] **Step 2: Update VERDICT_SYSTEM to mention zone-based breakdown for mixed formations**

In the system prompt, update the Step 2 instruction to add one sentence:

Find this in `VERDICT_SYSTEM`:
```
## Step 2 — Position-by-Position Breakdown
Judge each position across ALL drafters. The "picks" object must include every drafter's choice for that position. Be decisive — pick exactly one winner per position. One clear sentence of reasoning; no hedging.
```

Replace with:
```
## Step 2 — Position-by-Position Breakdown
Judge each position across ALL drafters. The "picks" object must include every drafter's choice for that position. Be decisive — pick exactly one winner per position. One clear sentence of reasoning; no hedging.
When teams use different formations, group the breakdown by zone: Goalkeeper, Defence, Midfield, Attack. Each zone entry lists every player from every drafter in that zone, with one zone winner declared.
```

- [ ] **Step 3: Verify Rust compiles cleanly**

```bash
cd c:/Users/dhruv/projects/Dream/xi/src-tauri
cargo build 2>&1 | grep "^error"
```

Expected: no errors.

---

## Task 14: Update `src/pages/ReplayPage.tsx`

**Files:**
- Modify: `src/pages/ReplayPage.tsx`

- [ ] **Step 1: Replace coord system and remove Position type dependency**

Replace the top section (imports + coord maps + types) up to the `// ─── Page` comment:

```tsx
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { useGameStore } from "@/store/useGameStore";
import { Button } from "@/components/ui/button";
import { Loader2, SkipForward, RotateCcw, ChevronRight } from "lucide-react";
import type { MatchEvent, FormationId } from "@/types";
import type { TeamDraft } from "@/store/useGameStore";

// ─── Coordinate maps by formation (Team 0 / blue, GK at bottom y=480) ────────
// Team 1 coords are derived by y-mirror: y_T1 = 520 - y_T0
// New formations snap CDM/CAM/SS to nearby 4-3-3 positions.

const FORMATION_COORDS_T0: Record<FormationId, [number, number][]> = {
  "4-3-3": [
    [150, 480], // 0: GK
    [70,  415], // 1: LB
    [110, 405], // 2: CB
    [190, 405], // 3: CB
    [230, 415], // 4: RB
    [85,  295], // 5: CM
    [150, 280], // 6: CM
    [215, 295], // 7: CM
    [65,   85], // 8: LW
    [150,  65], // 9: ST
    [235,  85], // 10: RW
  ],
  "4-1-2-1-2": [
    [150, 480], // 0: GK
    [70,  415], // 1: LB
    [110, 405], // 2: CB
    [190, 405], // 3: CB
    [230, 415], // 4: RB
    [150, 340], // 5: CDM  (snaps to CM2 area)
    [85,  260], // 6: CM
    [215, 260], // 7: CM
    [150, 195], // 8: CAM
    [110,  65], // 9: ST
    [190,  65], // 10: ST
  ],
  "4-3-2-1": [
    [150, 480], // 0: GK
    [70,  415], // 1: LB
    [110, 405], // 2: CB
    [190, 405], // 3: CB
    [230, 415], // 4: RB
    [85,  295], // 5: CM
    [150, 280], // 6: CM
    [215, 295], // 7: CM
    [100, 175], // 8: SS  (snaps near LW)
    [200, 175], // 9: SS  (snaps near RW)
    [150,  65], // 10: ST
  ],
  "4-3-1-2": [
    [150, 480], // 0: GK
    [70,  415], // 1: LB
    [110, 405], // 2: CB
    [190, 405], // 3: CB
    [230, 415], // 4: RB
    [85,  295], // 5: CM
    [150, 280], // 6: CM
    [215, 295], // 7: CM
    [150, 195], // 8: CAM
    [110,  65], // 9: ST
    [190,  65], // 10: ST
  ],
};

function getSlotCoords(
  teamIdx: number,
  formationId: FormationId,
  slotIndex: number
): [number, number] {
  const table = FORMATION_COORDS_T0[formationId] ?? FORMATION_COORDS_T0["4-3-3"];
  const base = table[slotIndex] ?? [150, 260];
  if (teamIdx === 0) return base;
  return [base[0], 520 - base[1]];
}

const TEAM_COLORS = ["#60a5fa", "#fb923c"];
const REPLAY_DURATION_MS = 72_000;
const MIN_GAP_MS = 3_500;

// ─── Types ────────────────────────────────────────────────────────────────────

interface PlayerDotState {
  slotIndex: number;
  label: string;
  footballer: string;
  baseCoords: [number, number];
  teamIdx: number;
}

interface EventTiming {
  event: MatchEvent;
  startMs: number;
  teamIdx: number;
  coords: [number, number] | null;
  slotIndex: number | null;
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

function resolveGoalTarget(teamIdx: number): [number, number] {
  return teamIdx === 0 ? [150, 15] : [150, 505];
}
```

- [ ] **Step 2: Update `buildTimeline` to use slotIndex**

Replace `buildTimeline`:

```typescript
function buildTimeline(events: MatchEvent[], teamDrafts: TeamDraft[]): EventTiming[] {
  const sorted = [...events].sort((a, b) => a.minute - b.minute);

  const raw: EventTiming[] = sorted.map((event) => {
    const teamIdx = teamDrafts.findIndex(
      (td) => td.team.playerName.toLowerCase() === event.team.toLowerCase()
    );
    let coords: [number, number] | null = null;
    let slotIndex: number | null = null;

    if (teamIdx >= 0) {
      const td = teamDrafts[teamIdx];
      const slot = td.slots.find((s) => {
        const f = s.footballer.toLowerCase();
        const p = event.player.toLowerCase();
        return f.includes(p) || p.includes(f) || f.split(" ").pop() === p.split(" ").pop();
      });
      if (slot) {
        slotIndex = slot.slotIndex;
        coords = getSlotCoords(teamIdx, td.activeFormation, slot.slotIndex);
      }
    }
    return {
      event,
      startMs: Math.round((event.minute / 90) * REPLAY_DURATION_MS),
      teamIdx,
      coords,
      slotIndex,
    };
  });

  for (let i = 1; i < raw.length; i++) {
    if (raw[i].startMs < raw[i - 1].startMs + MIN_GAP_MS) {
      raw[i] = { ...raw[i], startMs: raw[i - 1].startMs + MIN_GAP_MS };
    }
  }

  return raw;
}
```

- [ ] **Step 3: Update `playerDots` useMemo and dot override key**

Replace the `playerDots` useMemo inside the component:

```typescript
const playerDots = useMemo<PlayerDotState[]>(() => {
  const dots: PlayerDotState[] = [];
  teamDrafts.forEach((td, teamIdx) => {
    td.slots.forEach((slot) => {
      dots.push({
        slotIndex: slot.slotIndex,
        label: slot.label,
        footballer: slot.footballer,
        baseCoords: getSlotCoords(teamIdx, td.activeFormation, slot.slotIndex),
        teamIdx,
      });
    });
  });
  return dots;
}, [teamDrafts]);
```

- [ ] **Step 4: Update `fireEvent` to use slotIndex-based dot keys and coords**

The dot override map key changes from `"teamIdx:position"` to `"teamIdx:slotIndex"`. Update `fireEvent`:

Replace every occurrence of `dotKey = position !== null ? \`${teamIdx}:${position}\`` with `dotKey = slotIndex !== null ? \`${teamIdx}:${slotIndex}\``.

Replace `getFormationCoords(teamIdx, position)` with:
```typescript
getSlotCoords(teamIdx, teamDrafts[teamIdx]?.activeFormation ?? "4-3-3", slotIndex!)
```

Replace the destructure at the top of `fireEvent`:
```typescript
const { event, teamIdx, slotIndex } = entry;
```
(remove `position` from the destructure)

Replace `dotKey`:
```typescript
const dotKey = slotIndex !== null ? `${teamIdx}:${slotIndex}` : null;
```

Replace any `getFormationCoords(defTeamIdx, "GK")` in the save handler with:
```typescript
getSlotCoords(defTeamIdx, teamDrafts[defTeamIdx]?.activeFormation ?? "4-3-3", 0)
```
(GK is always slot 0)

Replace `gkKey`:
```typescript
const gkKey = `${defTeamIdx}:0`;
```

- [ ] **Step 5: Update the player dots render to use slotIndex key**

Replace `key={\`dot-${dot.teamIdx}-${dot.position}\`}` with `key={\`dot-${dot.teamIdx}-${dot.slotIndex}\`}`.

Replace the override lookup key from `\`${dot.teamIdx}:${dot.position}\`` to `\`${dot.teamIdx}:${dot.slotIndex}\``.

- [ ] **Step 6: Verify full TypeScript clean compile**

```bash
cd c:/Users/dhruv/projects/Dream/xi
npx tsc --noEmit 2>&1 | grep -v "node_modules"
```

Expected: no output (zero errors).

- [ ] **Step 7: Commit**

```bash
cd c:/Users/dhruv/projects/Dream/xi
git add -A
git commit -m "feat: multi-formation system — 4-1-2-1-2, 4-3-2-1, 4-3-1-2 + slot-index picks + formation switching"
```

---

## Task 15: Smoke Test

- [ ] **Step 1: Start the app**

```bash
cd c:/Users/dhruv/projects/Dream/xi
pnpm tauri dev
```

- [ ] **Step 2: New session — formation picker visible**

Create a new session. On Step 1, verify formation buttons appear under each player name input. Select different formations for each player. Complete the wizard.

- [ ] **Step 3: Draft screen — formations render correctly**

Verify each pitch renders the correct number of rows for the selected formation. 4-1-2-1-2 should show 6 rows (GK, 4-back, CDM, 2xCM, CAM, 2xST). 4-3-3 should show 4 rows.

- [ ] **Step 4: Set alternate formation and switch**

On a 4-3-3 pitch, use the "Set alternate..." dropdown and pick 4-1-2-1-2. Add some picks. Click the toggle button. Verify:
- Pitch redraws with the new layout
- CB/CM picks that mapped cleanly appear white
- LW/RW picks appear orange with ⚠ badge

- [ ] **Step 5: Clear a pending slot**

Click the ⚠ badge on an orange slot. Verify it clears to empty.

- [ ] **Step 6: Get Verdict with mixed formations**

Fill all slots (no pending). Click Get Verdict. Verify the replay starts and the verdict prompt in the console/network includes the formation label in the team heading.

- [ ] **Step 7: Replay dot positions**

Watch the replay. For a 4-1-2-1-2 team, CDM dots should appear near the centre of the pitch (y≈340 for T0), not at the halfway line. For 4-3-2-1, SS dots should appear near y≈175.
