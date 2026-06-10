# Multi-Formation System — Design Spec
**Date:** 2026-04-04  
**Status:** Approved

---

## Overview

Add four formations (4-3-3 existing + three new), a primary/alternate selection flow, and a mid-draft formation switch with zone-based pick remapping.

New formations:
- **4-1-2-1-2** "The Diamond": GK, RB, CB, CB, LB, CDM, CM, CM, CAM, ST, ST
- **4-3-2-1** "The Christmas Tree": GK, RB, CB, CB, LB, CM, CM, CM, SS, SS, ST
- **4-3-1-2**: GK, RB, CB, CB, LB, CM, CM, CM, CAM, ST, ST

---

## 1. Core Data Model

### Position labels are display-only

Position labels (GK, CB, ST, CDM, CAM, SS) are display metadata only. Two slots in the same formation can share the same label (two ST slots, two CB slots). The unique discriminator for a pick is **slot_index** (0–10), not the label string.

### FormationSlot (client)

```ts
interface FormationSlot {
  slotIndex: number;       // 0-10, unique within formation
  label: string;           // display: "GK" | "CB" | "ST" | "CDM" | "CAM" | "SS" | "CM" | "LB" | "RB" | "LW" | "RW"
  zone: Zone;              // for remap logic
  row: number;             // for pitch rendering (0=GK end, ascending toward attack)
}

type Zone = "GK" | "DEF" | "MID_D" | "MID" | "MID_A" | "ATK";
type FormationId = "4-3-3" | "4-1-2-1-2" | "4-3-2-1" | "4-3-1-2";

interface FormationConfig {
  id: FormationId;
  label: string;           // display name e.g. "4-3-3"
  slots: FormationSlot[];  // always 11 entries
}
```

### DraftSlot (store)

```ts
interface DraftSlot {
  slotIndex: number;
  label: string;
  zone: Zone;
  footballer: string;
  pendingRemap: boolean;   // true = orange highlight, blocks verdict
}
```

### TeamDraft (store additions)

```ts
interface TeamDraft {
  team: Team;
  slots: DraftSlot[];           // 11 slots for active formation
  locked: boolean;
  primaryFormation: FormationId;
  alternateFormation: FormationId | null;
  activeFormation: FormationId;
}
```

---

## 2. Formation Configs (`src/formations.ts`)

All four formations defined as `FormationConfig` objects. Slot ordering within each formation: GK first, then DEF left-to-right (LB, CB, CB, RB), then MID bottom-to-top, then ATK.

### 4-3-3 (existing)
| slotIndex | label | zone | row |
|-----------|-------|------|-----|
| 0 | GK | GK | 0 |
| 1 | LB | DEF | 1 |
| 2 | CB | DEF | 1 |
| 3 | CB | DEF | 1 |
| 4 | RB | DEF | 1 |
| 5 | CM | MID | 2 |
| 6 | CM | MID | 2 |
| 7 | CM | MID | 2 |
| 8 | LW | ATK | 3 |
| 9 | ST | ATK | 3 |
| 10 | RW | ATK | 3 |

### 4-1-2-1-2
| slotIndex | label | zone | row |
|-----------|-------|------|-----|
| 0 | GK | GK | 0 |
| 1 | LB | DEF | 1 |
| 2 | CB | DEF | 1 |
| 3 | CB | DEF | 1 |
| 4 | RB | DEF | 1 |
| 5 | CDM | MID_D | 2 |
| 6 | CM | MID | 3 |
| 7 | CM | MID | 3 |
| 8 | CAM | MID_A | 4 |
| 9 | ST | ATK | 5 |
| 10 | ST | ATK | 5 |

### 4-3-2-1
| slotIndex | label | zone | row |
|-----------|-------|------|-----|
| 0 | GK | GK | 0 |
| 1 | LB | DEF | 1 |
| 2 | CB | DEF | 1 |
| 3 | CB | DEF | 1 |
| 4 | RB | DEF | 1 |
| 5 | CM | MID | 2 |
| 6 | CM | MID | 2 |
| 7 | CM | MID | 2 |
| 8 | SS | MID_A | 3 |
| 9 | SS | MID_A | 3 |
| 10 | ST | ATK | 4 |

### 4-3-1-2
| slotIndex | label | zone | row |
|-----------|-------|------|-----|
| 0 | GK | GK | 0 |
| 1 | LB | DEF | 1 |
| 2 | CB | DEF | 1 |
| 3 | CB | DEF | 1 |
| 4 | RB | DEF | 1 |
| 5 | CM | MID | 2 |
| 6 | CM | MID | 2 |
| 7 | CM | MID | 2 |
| 8 | CAM | MID_A | 3 |
| 9 | ST | ATK | 4 |
| 10 | ST | ATK | 4 |

---

## 3. Zone-Based Remap Algorithm

Runs when a team switches active formation. Operates on the current `DraftSlot[]` and the target `FormationConfig`.

```
remapSlots(currentSlots, targetFormation):
  result = targetFormation.slots.map(slot => emptyDraftSlot(slot))

  for each zone in [GK, DEF, MID_D, MID, MID_A, ATK]:
    sourcePicks = currentSlots.filter(s => s.zone === zone && s.footballer !== "")
    targetSlots = result.filter(s => s.zone === zone)

    for i in 0..min(sourcePicks.length, targetSlots.length):
      targetSlots[i].footballer = sourcePicks[i].footballer
      targetSlots[i].pendingRemap = false

    for i in targetSlots.length..sourcePicks.length:
      // no target slot for this zone — find first empty slot in adjacent zone
      // if still no match: drop the pick (cannot preserve, show toast)

  return result
```

**Zone adjacency for overflow:**
- MID_D overflow → MID
- MID_A overflow → MID
- ATK overflow → MID_A, then MID

**GK always maps cleanly** (slot 0 in all formations).  
**DEF always maps cleanly** (all four formations have identical 4-defender rows).  
**Worst case:** switching 4-3-3 → 4-1-2-1-2 moves LW and RW (ATK zone) to ST slots. One LW/RW pick is lost (show toast: "LW/RW couldn't be remapped — slot cleared"). This is acceptable.

Picks with `pendingRemap: true` render orange and block the "Get Verdict" button.

---

## 4. Database Schema Changes

```sql
-- picks table: add slot_index, drop old position-based unique constraint
ALTER TABLE picks ADD COLUMN slot_index integer;
ALTER TABLE picks DROP CONSTRAINT picks_team_id_position_key;
ALTER TABLE picks ADD CONSTRAINT picks_team_id_slot_key UNIQUE (team_id, slot_index);
-- position column remains as display label (nullable for old rows)

-- teams table: formation columns
ALTER TABLE teams ADD COLUMN primary_formation text NOT NULL DEFAULT '4-3-3';
ALTER TABLE teams ADD COLUMN alternate_formation text;
ALTER TABLE teams ADD COLUMN active_formation text NOT NULL DEFAULT '4-3-3';
```

Existing picks rows (pre-migration) map position string → slot_index via the 4-3-3 config:
```
GK→0, LB→1, CB1→2, CB2→3, RB→4, CM1→5, CM2→6, CM3→7, LW→8, ST→9, RW→10
```
A one-time migration script handles this.

---

## 5. Supabase Client (Rust) Changes

### `supabase.rs`

- `upsert_pick`: takes `slot_index: i32` + `label: String` + `footballer: String` instead of just `position + footballer`.
- `delete_pick`: uses `team_id` + `slot_index`.
- `create_team`: accepts `primary_formation`, `alternate_formation`, `active_formation`.
- `update_team_formation`: new method — `PATCH teams?id=eq.{id}` with `{active_formation, alternate_formation}`.
- `get_session_full`: picks rows now include `slot_index`; load picks by slot_index into `slotsFromPicks`.

### `types.rs`

- `CreateSessionInput.teams` gains `primary_formation: String`.
- New `UpdateFormationInput { team_id, alternate_formation, active_formation }`.

### `lib.rs`

- `upsert_pick` command: add `slot_index: i32`, `label: String` params.
- New `update_team_formation` command.

---

## 6. UI Changes

### `StepPlayerNames.tsx`

Each player row gets a formation selector below the name input:

```
[ Name input          ]
[ 4-3-3 | 4-1-2-1-2 | 4-3-2-1 | 4-3-1-2 ]  ← segmented button group
```

Default: 4-3-3. Selection stored in wizard state, passed to `create_session`.

### `PitchView.tsx`

`ROWS` is no longer hardcoded. Derived dynamically:

```ts
const rows = groupBy(formation.slots, s => s.row);
// render rows from high row number (attack) down to 0 (GK)
```

Each slot renders a `PitchSlot` with `pendingRemap` prop for the orange highlight state.

### `PitchSlot.tsx`

Add `pendingRemap?: boolean` prop. When true:
- Circle border: orange (`#f97316`)
- ⚠ icon overlaid bottom-right of the circle
- Tooltip: "Position couldn't be remapped — reassign or clear"

### `DraftPage.tsx`

Each team's pitch header gets a formation toggle control:

```
[ 4-3-3 ↔ 4-1-2-1-2 ]   ← toggle button, appears after alternate is set
[ Set alternate ▾ ]       ← dropdown shown before alternate is chosen
```

- "Set alternate" dropdown shows the 3 formations not selected as primary.
- On selection: `update_team_formation` called → alternate saved to DB.
- Toggle click: runs remap → updates store → calls `update_team_formation` with new `active_formation`.
- `pendingRemap` slots in any team block "Get Verdict" (tooltip explains why).

### `useGameStore.ts`

New actions:
- `setAlternateFormation(teamIndex, formationId)` — saves to store + DB
- `switchFormation(teamIndex)` — runs remap, updates `activeFormation`, syncs DB
- `confirmRemap(teamIndex, slotIndex)` — clears `pendingRemap` on a slot (user clicks to accept)
- `clearPendingSlot(teamIndex, slotIndex)` — wipes footballer + clears `pendingRemap`

`slotsFromPicks` updated to accept formation config + slot_index keyed picks.

---

## 7. Verdict Prompt Changes (`verdict.rs`)

Formation info appended to each team header in `build_prompt`:

```
--- Dhruv's XI (4-3-3 / alt: 4-1-2-1-2) ---
  GK:  De Gea
  LB:  Robertson
  ...
```

If formations differ between teams, the system prompt instructs the model to judge by zone (Defence / Midfield / Attack) rather than exact position label for the position breakdown section. The updated `VERDICT_SYSTEM` adds:

> "When teams use different formations, group the positionBreakdown by zone (Goalkeeper, Defence, Midfield, Attack) rather than exact position labels. Each zone entry should list all players from all drafters in that zone."

---

## 8. Replay Changes (`ReplayPage.tsx`)

No new coordinate maps. New zone labels snap to nearest 4-3-3 coordinate:

```ts
const LABEL_TO_COORDS_FALLBACK: Record<string, [number, number]> = {
  CDM: [150, 300],   // CM2 position
  CAM: [150, 200],   // slightly above CM2
  SS:  [100, 150],   // alternates: first SS→LW coords, second SS→RW coords
};
```

`getFormationCoords` is updated to accept `label` + `slotIndex` and fall back to the lookup table when no direct 4-3-3 position matches.

---

## 9. Files Changed

| File | Change |
|------|--------|
| `src/types.ts` | Add `FormationSlot`, `FormationId`, `Zone`, update `DraftSlot`, `TeamDraft` |
| `src/formations.ts` | New — all 4 `FormationConfig` objects + remap algorithm |
| `src/store/useGameStore.ts` | Formation fields on `TeamDraft`, new actions, updated slot init |
| `src/components/session/StepPlayerNames.tsx` | Formation selector per player |
| `src/components/draft/PitchView.tsx` | Dynamic row rendering from formation config |
| `src/components/draft/PitchSlot.tsx` | `pendingRemap` orange highlight |
| `src/pages/DraftPage.tsx` | Formation toggle button + alternate picker per team |
| `src/pages/ReplayPage.tsx` | Fallback coord lookup for new labels |
| `src-tauri/src/lib.rs` | Updated `upsert_pick`, new `update_team_formation` command |
| `src-tauri/src/supabase.rs` | `slot_index` in picks, formation columns in teams |
| `src-tauri/src/types.rs` | Updated input structs |
| `src-tauri/src/verdict.rs` | Formation in prompt, zone-based breakdown instruction |
| `supabase_schema.sql` | Migration: `slot_index`, formation columns on teams |

---

## 10. Out of Scope

- Formation animations (dots don't animate between formation shapes on switch)
- More than 2 formation slots per team (primary + one alternate only)
- Custom formations (user-defined)
- Formation stats or historical win rates per formation
