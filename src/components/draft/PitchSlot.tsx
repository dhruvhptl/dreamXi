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
