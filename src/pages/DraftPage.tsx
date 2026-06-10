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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Loader2, Home, UserPlus } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { VerdictReport, Team, FormationId } from "@/types";

export default function DraftPage() {
  const navigate = useNavigate();
  const {
    currentSession,
    constraints,
    teamDrafts,
    isLoadingVerdict,
    timerEnabled,
    timerDuration,
    setPick,
    lockTeam,
    addTeam,
    removeTeam,
    setAlternateFormation,
    switchFormation,
    clearPendingSlot,
    setVerdict,
    setLoadingVerdict,
    setPhase,
    phase,
    reset,
  } = useGameStore();

  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [addPlayerOpen, setAddPlayerOpen] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState("");
  const [addingPlayer, setAddingPlayer] = useState(false);
  const unlistenRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (phase !== "draft") navigate("/");
  }, [phase, navigate]);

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
    const td = teamDrafts[teamIndex];
    try {
      await invoke("update_team_formation", {
        input: {
          teamId: td.team.id,
          alternateFormation: formationId,
          activeFormation: td.activeFormation,
        },
      });
    } catch (e) {
      console.error("Failed to save alternate formation:", e);
    }
  }

  async function handleSwitchFormation(teamIndex: number) {
    const td = teamDrafts[teamIndex];
    if (!td.alternateFormation) return;
    const newActive =
      td.activeFormation === td.primaryFormation
        ? td.alternateFormation
        : td.primaryFormation;
    switchFormation(teamIndex);
    try {
      await invoke("update_team_formation", {
        input: {
          teamId: td.team.id,
          alternateFormation: td.alternateFormation,
          activeFormation: newActive,
        },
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

  const pitchProps = (td: (typeof teamDrafts)[number], i: number) => ({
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
      const slot = teamDrafts[i].slots.find((s) => s.slotIndex === slotIndex);
      if (slot) handlePick(i, slotIndex, slot.label, "");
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
              <UserPlus size={14} className="mr-1" />
              Add Player
            </Button>
          )}
          {hasPendingRemap && (
            <span className="text-xs text-orange-400">Resolve ⚠ positions first</span>
          )}
          {verdictReady && (
            <Button onClick={handleGetVerdict} disabled={isLoadingVerdict}>
              {isLoadingVerdict ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Judging...
                </>
              ) : (
                "Get Verdict"
              )}
            </Button>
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
          <DialogHeader>
            <DialogTitle>Leave session?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Your picks are saved and this session can be resumed from the home screen.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLeaveDialogOpen(false)}>Stay</Button>
            <Button onClick={handleLeaveConfirm}>
              <Home size={14} className="mr-1" />
              Go home
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addPlayerOpen} onOpenChange={setAddPlayerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add player</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Player name"
            value={newPlayerName}
            onChange={(e) => setNewPlayerName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddPlayer()}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddPlayerOpen(false)}>Cancel</Button>
            <Button
              onClick={handleAddPlayer}
              disabled={!newPlayerName.trim() || addingPlayer}
            >
              {addingPlayer ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
