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
