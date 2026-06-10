import { create } from "zustand";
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
