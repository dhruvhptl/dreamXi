import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { useGameStore } from "@/store/useGameStore";
import { Button } from "@/components/ui/button";
import { Loader2, SkipForward, RotateCcw, ChevronRight } from "lucide-react";
import type { MatchEvent, FormationId } from "@/types";
import type { TeamDraft } from "@/store/useGameStore";

// ─── Coordinate maps ────────────────────────────────────────────────────────
// Team 0 (blue)  — GK at bottom (y=480), attacks upward   → scores in TOP goal    (y≈15)
// Team 1 (orange)— GK at top   (y=40),  attacks downward  → scores in BOTTOM goal (y≈505)
// Team 1 coords are computed as y_T1 = 520 − y_T0. X is identical.
// Each array is indexed by slotIndex 0–10.

const FORMATION_COORDS_T0: Record<FormationId, [number, number][]> = {
  "4-3-3":     [[150,480],[70,415],[110,405],[190,405],[230,415],[85,295],[150,280],[215,295],[65,85],[150,65],[235,85]],
  "4-1-2-1-2": [[150,480],[70,415],[110,405],[190,405],[230,415],[150,340],[85,260],[215,260],[150,195],[110,65],[190,65]],
  "4-3-2-1":   [[150,480],[70,415],[110,405],[190,405],[230,415],[85,295],[150,280],[215,295],[100,175],[200,175],[150,65]],
  "4-3-1-2":   [[150,480],[70,415],[110,405],[190,405],[230,415],[85,295],[150,280],[215,295],[150,195],[110,65],[190,65]],
};

function getSlotCoords(teamIdx: number, formationId: FormationId, slotIndex: number): [number, number] {
  const table = FORMATION_COORDS_T0[formationId] ?? FORMATION_COORDS_T0["4-3-3"];
  const base = table[slotIndex] ?? [150, 260];
  if (teamIdx === 0) return base;
  return [base[0], 520 - base[1]];
}

const TEAM_COLORS = ["#60a5fa", "#fb923c"];

const REPLAY_DURATION_MS = 72_000;
const MIN_GAP_MS = 3_500;

// ─── Types ───────────────────────────────────────────────────────────────────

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

// ─── Pure helpers ────────────────────────────────────────────────────────────

function resolveGoalTarget(teamIdx: number): [number, number] {
  return teamIdx === 0 ? [150, 15] : [150, 505];
}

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
    return { event, startMs: Math.round((event.minute / 90) * REPLAY_DURATION_MS), teamIdx, coords, slotIndex };
  });

  for (let i = 1; i < raw.length; i++) {
    if (raw[i].startMs < raw[i - 1].startMs + MIN_GAP_MS) {
      raw[i] = { ...raw[i], startMs: raw[i - 1].startMs + MIN_GAP_MS };
    }
  }

  return raw;
}

// ─── Static SVG pitch markings ───────────────────────────────────────────────

function PitchMarkings() {
  return (
    <>
      <rect x="10" y="10" width="280" height="500" fill="none" stroke="white" strokeWidth="1.5" opacity="0.35" />
      <line x1="10" y1="260" x2="290" y2="260" stroke="white" strokeWidth="1.5" opacity="0.35" />
      <circle cx="150" cy="260" r="45" fill="none" stroke="white" strokeWidth="1.5" opacity="0.35" />
      <circle cx="150" cy="260" r="2" fill="white" opacity="0.35" />
      <rect x="75" y="10" width="150" height="75" fill="none" stroke="white" strokeWidth="1.5" opacity="0.35" />
      <rect x="110" y="10" width="80" height="30" fill="none" stroke="white" strokeWidth="1.5" opacity="0.35" />
      <rect x="75" y="435" width="150" height="75" fill="none" stroke="white" strokeWidth="1.5" opacity="0.35" />
      <rect x="110" y="480" width="80" height="30" fill="none" stroke="white" strokeWidth="1.5" opacity="0.35" />
    </>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function ReplayPage() {
  const navigate = useNavigate();
  const { verdict, teamDrafts, phase, replayCompleted, setReplayCompleted, isLoadingVerdict } = useGameStore();

  useEffect(() => {
    if (phase === "setup") { navigate("/"); return; }
    if (!isLoadingVerdict && !verdict?.matchEvents?.length) { navigate("/verdict"); return; }
    if (replayCompleted) { navigate("/verdict"); return; }
  }, [phase, verdict, replayCompleted, isLoadingVerdict, navigate]);

  const timeline = useMemo(
    () => (verdict?.matchEvents ? buildTimeline(verdict.matchEvents, teamDrafts) : []),
    [verdict, teamDrafts]
  );

  const team0Name = teamDrafts[0]?.team.playerName ?? "Team 1";
  const team1Name = teamDrafts[1]?.team.playerName ?? "Team 2";

  const playerDots = useMemo<PlayerDotState[]>(() => {
    const dots: PlayerDotState[] = [];
    teamDrafts.forEach((td, teamIdx) => {
      td.slots.forEach((slot) => {
        const baseCoords = getSlotCoords(teamIdx, td.activeFormation, slot.slotIndex);
        dots.push({ slotIndex: slot.slotIndex, label: slot.label, footballer: slot.footballer, baseCoords, teamIdx });
      });
    });
    return dots;
  }, [teamDrafts]);

  // ── Scores ──
  const [score, setScore] = useState<[number, number]>([0, 0]);

  // ── Ball ──
  // framer-motion animates from current rendered position to the new `animate` target automatically.
  // We use a simple state update — no key trick needed.
  const [ballPos, setBallPos] = useState<[number, number]>([150, 260]);

  // ── Event ticker ──
  const [activeEvent, setActiveEvent] = useState<MatchEvent | null>(null);
  const [activeEventKey, setActiveEventKey] = useState(0);

  // ── Goal flash + text ──
  const [goalFlash, setGoalFlash] = useState<{ teamIdx: number; key: number } | null>(null);
  const [goalText, setGoalText] = useState<{ key: number } | null>(null);

  // ── Pulse ring ──
  const [pulsePos, setPulsePos] = useState<[number, number] | null>(null);
  const [pulseKey, setPulseKey] = useState(0);

  // ── Dot overrides: "teamIdx:position" → animated coords ──
  const [dotOverrides, setDotOverrides] = useState<Map<string, [number, number]>>(new Map());

  // ── Replay control ──
  const [replayKey, setReplayKey] = useState(0);
  const [replayEnded, setReplayEnded] = useState(false);

  // ── rAF engine refs ──
  const startTimeRef = useRef<number>(0);
  const firedUpToRef = useRef<number>(-1);
  const frameRef = useRef<number>(0);

  function speakEvent(description: string) {
    invoke<string>("generate_commentary", { eventDescription: description })
      .then((text) => invoke<number[]>("speak_commentary", { text }))
      .then((bytes) => {
        const blob = new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" });
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.play().catch((e) => console.error("[voice] play failed:", e));
        audio.onended = () => URL.revokeObjectURL(url);
      })
      .catch((e) => console.error("[voice] commentary failed:", e));
  }

  const skip = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    setReplayCompleted(true);
    navigate("/verdict");
  }, [navigate, setReplayCompleted]);

  const watchAgain = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    setScore([0, 0]);
    setBallPos([150, 260]);
    setActiveEvent(null);
    setGoalFlash(null);
    setGoalText(null);
    setPulsePos(null);
    setDotOverrides(new Map());
    setReplayEnded(false);
    setReplayKey((k) => k + 1);
  }, []);

  const fireEvent = useCallback((entry: EventTiming) => {
    const { event, teamIdx, slotIndex } = entry;

    setActiveEvent(event);
    setActiveEventKey((k) => k + 1);
    speakEvent(event.description);

    const dotKey = slotIndex !== null ? `${teamIdx}:${slotIndex}` : null;
    const td = teamDrafts[teamIdx];

    // Helper: move a dot to an override position
    const moveDot = (key: string, target: [number, number]) =>
      setDotOverrides((prev) => { const m = new Map(prev); m.set(key, target); return m; });
    const resetDot = (key: string) =>
      setDotOverrides((prev) => { const m = new Map(prev); m.delete(key); return m; });

    if (event.type === "goal") {
      const goalTarget = resolveGoalTarget(teamIdx);

      if (dotKey && slotIndex !== null && td) {
        const from = getSlotCoords(teamIdx, td.activeFormation, slotIndex);
        // Scorer makes a run 60% of the way toward goal
        const runTarget: [number, number] = [
          Math.round(from[0] + (goalTarget[0] - from[0]) * 0.6),
          Math.round(from[1] + (goalTarget[1] - from[1]) * 0.6),
        ];
        moveDot(dotKey, runTarget);

        // Ball tracks the run
        setTimeout(() => setBallPos(runTarget), 150);

        // Ball fires into net
        setTimeout(() => {
          setBallPos(goalTarget);
          setScore((prev) => { const n: [number, number] = [...prev] as [number, number]; if (teamIdx === 0) n[0]++; else n[1]++; return n; });
          setPulsePos(runTarget);
          setPulseKey((k) => k + 1);
          setGoalFlash({ teamIdx, key: Date.now() });
          setGoalText({ key: Date.now() });
        }, 550);

        // Scorer returns to formation
        setTimeout(() => resetDot(dotKey), 2200);
      } else {
        // Fallback: no player found
        setTimeout(() => {
          setBallPos(goalTarget);
          setScore((prev) => { const n: [number, number] = [...prev] as [number, number]; if (teamIdx === 0) n[0]++; else n[1]++; return n; });
          setGoalFlash({ teamIdx, key: Date.now() });
          setGoalText({ key: Date.now() });
        }, 500);
      }

    } else if (event.type === "save") {
      const defTeamIdx = 1 - teamIdx;
      const defTd = teamDrafts[defTeamIdx];
      // GK is always slotIndex 0
      const gkKey = `${defTeamIdx}:0`;
      const gkBase = defTd
        ? getSlotCoords(defTeamIdx, defTd.activeFormation, 0)
        : ([150, defTeamIdx === 0 ? 480 : 40] as [number, number]);
      // Ball travels toward the attacking goal
      setBallPos(gkBase);

      // GK dives laterally 350ms later
      const slideX = Math.max(50, Math.min(250, gkBase[0] + (event.minute % 2 === 0 ? 42 : -42)));
      const gkDiveTarget: [number, number] = [slideX, gkBase[1]];
      setTimeout(() => {
        moveDot(gkKey, gkDiveTarget);
        setPulsePos(gkDiveTarget);
        setPulseKey((k) => k + 1);
      }, 350);

      // Ball rebounds to midfield, GK recovers
      setTimeout(() => {
        setBallPos([150, 260]);
        resetDot(gkKey);
      }, 1100);

    } else if (event.type === "chance") {
      const goalTarget = resolveGoalTarget(teamIdx);

      if (dotKey && slotIndex !== null && td) {
        const from = getSlotCoords(teamIdx, td.activeFormation, slotIndex);
        const runTarget: [number, number] = [
          Math.round(from[0] + (goalTarget[0] - from[0]) * 0.45),
          Math.round(from[1] + (goalTarget[1] - from[1]) * 0.45),
        ];
        moveDot(dotKey, runTarget);
        setBallPos(runTarget);
        setPulsePos(runTarget);
        setPulseKey((k) => k + 1);

        // Shot goes wide / over — ball returns to midfield, player returns
        setTimeout(() => {
          setBallPos([150, 260]);
          resetDot(dotKey);
        }, 1300);
      } else {
        setTimeout(() => setBallPos([150, 260]), 1200);
      }

    } else {
      // tackle
      if (dotKey && slotIndex !== null && td) {
        const from = getSlotCoords(teamIdx, td.activeFormation, slotIndex);
        // Tackler lunges 30% toward center of pitch
        const lungeTarget: [number, number] = [
          Math.round(from[0] + (150 - from[0]) * 0.3),
          Math.round(from[1] + (260 - from[1]) * 0.3),
        ];
        moveDot(dotKey, lungeTarget);
        setBallPos(lungeTarget);
        setPulsePos(lungeTarget);
        setPulseKey((k) => k + 1);

        setTimeout(() => {
          setBallPos([150, 260]);
          resetDot(dotKey);
        }, 1300);
      } else {
        setTimeout(() => setBallPos([150, 260]), 1200);
      }
    }
  }, [teamDrafts]);

  useEffect(() => {
    if (!timeline.length) return;

    startTimeRef.current = performance.now();
    firedUpToRef.current = -1;

    function tick() {
      const elapsed = performance.now() - startTimeRef.current;

      const nextIdx = firedUpToRef.current + 1;
      if (nextIdx < timeline.length && elapsed >= timeline[nextIdx].startMs) {
        firedUpToRef.current = nextIdx;
        fireEvent(timeline[nextIdx]);
      }

      if (elapsed >= REPLAY_DURATION_MS + 3000) {
        setReplayEnded(true);
        return;
      }

      frameRef.current = requestAnimationFrame(tick);
    }

    frameRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameRef.current);
  }, [timeline, fireEvent, replayKey]);

  // ── Loading state (verdict still generating) ──────────────────────────────
  if (isLoadingVerdict && !verdict?.matchEvents?.length) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: "#0a1628" }}>
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-white/40 mx-auto mb-3" />
          <p className="text-sm text-white/30">Building the match...</p>
        </div>
      </div>
    );
  }

  if (!verdict?.matchEvents?.length) return null;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden"
      style={{ background: "#0a1628" }}
    >
      {/* Skip */}
      {!replayEnded && (
        <Button
          variant="outline"
          size="sm"
          className="absolute top-4 right-4 z-20 text-white/70 border-white/20 hover:text-white hover:border-white/50"
          onClick={skip}
        >
          Skip <SkipForward size={14} className="ml-1" />
        </Button>
      )}

      {/* End-of-replay overlay */}
      <AnimatePresence>
        {replayEnded && (
          <motion.div
            className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4"
            style={{ background: "rgba(10,22,40,0.85)", backdropFilter: "blur(4px)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4 }}
          >
            <p className="text-white/60 text-sm mb-2">Full time</p>
            <Button
              variant="outline"
              className="text-white border-white/30 hover:border-white/60 gap-2"
              onClick={watchAgain}
            >
              <RotateCcw size={14} />
              Watch Again
            </Button>
            <Button
              className="gap-2"
              onClick={() => { setReplayCompleted(true); navigate("/verdict"); }}
            >
              See Verdict
              <ChevronRight size={14} />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scoreboard */}
      <div className="flex items-center gap-8 mb-5 z-10">
        <div className="text-center w-24">
          <div className="text-xs font-medium mb-1" style={{ color: TEAM_COLORS[0] }}>{team0Name}</div>
          <motion.div
            key={score[0]}
            initial={{ scale: 1.6, color: TEAM_COLORS[0] }}
            animate={{ scale: 1, color: "#ffffff" }}
            transition={{ duration: 0.4 }}
            className="text-4xl font-bold text-white tabular-nums"
          >
            {score[0]}
          </motion.div>
        </div>

        <div className="text-white/30 text-2xl font-light">–</div>

        <div className="text-center w-24">
          <div className="text-xs font-medium mb-1" style={{ color: TEAM_COLORS[1] }}>{team1Name}</div>
          <motion.div
            key={score[1]}
            initial={{ scale: 1.6, color: TEAM_COLORS[1] }}
            animate={{ scale: 1, color: "#ffffff" }}
            transition={{ duration: 0.4 }}
            className="text-4xl font-bold text-white tabular-nums"
          >
            {score[1]}
          </motion.div>
        </div>
      </div>

      {/* Pitch */}
      <div className="relative rounded-xl overflow-hidden shadow-2xl" style={{ width: 300, height: 520 }}>
        {/* Grass */}
        <div
          className="absolute inset-0"
          style={{ background: "linear-gradient(180deg, #2d7a2d 0%, #1e5c1e 50%, #2d7a2d 100%)" }}
        />

        <svg className="absolute inset-0" width={300} height={520} viewBox="0 0 300 520">
          <PitchMarkings />

          {/* Player dots — motion.g translates the whole group (dot + label) */}
          {playerDots.map((dot) => {
            const override = dotOverrides.get(`${dot.teamIdx}:${dot.slotIndex}`);
            const dx = override ? override[0] - dot.baseCoords[0] : 0;
            const dy = override ? override[1] - dot.baseCoords[1] : 0;
            return (
              <motion.g
                key={`dot-${dot.teamIdx}-${dot.slotIndex}`}
                animate={{ x: dx, y: dy }}
                transition={{ duration: 0.45, ease: "easeInOut" }}
              >
                <circle
                  cx={dot.baseCoords[0]}
                  cy={dot.baseCoords[1]}
                  r={9}
                  fill={TEAM_COLORS[dot.teamIdx]}
                  fillOpacity={0.9}
                  stroke="white"
                  strokeWidth={1.5}
                />
                <text
                  x={dot.baseCoords[0]}
                  y={dot.baseCoords[1] + 20}
                  textAnchor="middle"
                  fontSize={7}
                  fill="white"
                  fillOpacity={0.8}
                  fontFamily="sans-serif"
                >
                  {dot.footballer.split(" ").pop()?.slice(0, 8) ?? ""}
                </text>
              </motion.g>
            );
          })}

          {/* Pulse ring for active player / GK save */}
          <AnimatePresence>
            {pulsePos && (
              <motion.circle
                key={pulseKey}
                cx={pulsePos[0]}
                cy={pulsePos[1]}
                r={9}
                fill="none"
                stroke="white"
                strokeWidth={2}
                initial={{ r: 9, opacity: 0.9 }}
                animate={{ r: 22, opacity: 0 }}
                exit={{}}
                transition={{ duration: 0.6, ease: "easeOut" }}
              />
            )}
          </AnimatePresence>

          {/* Ball — framer-motion tracks cx/cy continuously, no key needed */}
          <motion.circle
            cx={ballPos[0]}
            cy={ballPos[1]}
            animate={{ cx: ballPos[0], cy: ballPos[1] }}
            transition={{ duration: 0.5, ease: "easeInOut" }}
            r={5}
            fill="white"
            stroke="#ccc"
            strokeWidth={1}
          />
        </svg>

        {/* Goal flash overlay */}
        <AnimatePresence>
          {goalFlash && (
            <motion.div
              key={goalFlash.key}
              className="absolute inset-0 pointer-events-none"
              style={{ backgroundColor: TEAM_COLORS[goalFlash.teamIdx] }}
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.45, 0] }}
              transition={{ duration: 1.4, times: [0, 0.2, 1] }}
            />
          )}
        </AnimatePresence>
      </div>

      {/* GOAL! text */}
      <AnimatePresence>
        {goalText && (
          <motion.div
            key={goalText.key}
            className="absolute pointer-events-none z-30 text-white font-black"
            style={{ fontSize: 72, textShadow: "0 0 40px rgba(255,255,255,0.6)" }}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: [0, 1.3, 1], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 1.8, times: [0, 0.2, 0.5, 1] }}
            onAnimationComplete={() => setGoalText(null)}
          >
            GOAL!
          </motion.div>
        )}
      </AnimatePresence>

      {/* Event ticker */}
      <div className="mt-5 h-14 flex flex-col items-center justify-center z-10 px-6 max-w-sm w-full">
        <AnimatePresence mode="wait">
          {activeEvent && (
            <motion.div
              key={activeEventKey}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
              className="text-center"
            >
              <div className="flex items-center justify-center gap-2 mb-1">
                <span
                  className="text-xs font-bold px-2 py-0.5 rounded"
                  style={{
                    backgroundColor:
                      TEAM_COLORS[teamDrafts.findIndex(
                        (td) => td.team.playerName.toLowerCase() === activeEvent.team.toLowerCase()
                      )] ?? "#888",
                    color: "white",
                  }}
                >
                  {activeEvent.minute}'
                </span>
                <span className="text-xs font-semibold text-white/80 uppercase tracking-wider">
                  {activeEvent.type}
                </span>
              </div>
              <p className="text-xs text-white/60 leading-snug">{activeEvent.description}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
