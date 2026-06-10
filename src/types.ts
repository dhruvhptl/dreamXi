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
