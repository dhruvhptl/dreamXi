import { useState, useEffect, useRef, useMemo } from "react";
import PitchSlot from "./PitchSlot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Lock, Trash2 } from "lucide-react";
import type { TeamDraft } from "@/store/useGameStore";
import type { DraftSlot, FormationId } from "@/types";
import { FORMATIONS, getFormation } from "@/formations";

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

  // Group slots by row number, descending (attack at top, GK at bottom)
  // Row comes from the formation config since DraftSlot doesn't carry it
  const rowGroups = useMemo(() => {
    const formation = getFormation(activeFormation);
    const rowBySlot = new Map(formation.slots.map((s) => [s.slotIndex, s.row]));
    const map = new Map<number, DraftSlot[]>();
    for (const slot of slots) {
      const row = rowBySlot.get(slot.slotIndex) ?? 0;
      const group = map.get(row) ?? [];
      group.push(slot);
      map.set(row, group);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => b - a)
      .map(([, rowSlots]) => rowSlots);
  }, [slots, activeFormation]);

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
