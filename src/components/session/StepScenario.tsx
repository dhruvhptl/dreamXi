import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

interface Props {
  scenario: string;
  timerEnabled: boolean;
  timerDuration: number;
  onScenario: (v: string) => void;
  onTimerEnabled: (v: boolean) => void;
  onTimerDuration: (v: number) => void;
  onSubmit: () => void;
  onBack: () => void;
  loading: boolean;
}

const TIMER_OPTIONS = [30, 60, 90];

export default function StepScenario({
  scenario,
  timerEnabled,
  timerDuration,
  onScenario,
  onTimerEnabled,
  onTimerDuration,
  onSubmit,
  onBack,
  loading,
}: Props) {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="scenario">Scenario</Label>
        <p className="text-sm text-muted-foreground">
          Describe the theme or rules for this draft. The AI will use this when
          judging the matchup.
        </p>
        <Textarea
          id="scenario"
          placeholder="e.g. Pick your best Premier League XI — no player can appear in more than one team's final XI..."
          value={scenario}
          onChange={(e) => onScenario(e.target.value)}
          rows={4}
        />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <Label>Pick timer</Label>
            <p className="text-sm text-muted-foreground">
              Countdown per pick. Skip slot when time runs out.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={timerEnabled}
            onClick={() => onTimerEnabled(!timerEnabled)}
            className={[
              "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
              timerEnabled ? "bg-primary" : "bg-muted",
            ].join(" ")}
          >
            <span
              className={[
                "inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform",
                timerEnabled ? "translate-x-6" : "translate-x-1",
              ].join(" ")}
            />
          </button>
        </div>

        {timerEnabled && (
          <div className="flex gap-2">
            {TIMER_OPTIONS.map((s) => (
              <Button
                key={s}
                type="button"
                size="sm"
                variant={timerDuration === s ? "default" : "outline"}
                onClick={() => onTimerDuration(s)}
              >
                {s}s
              </Button>
            ))}
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <Button variant="outline" onClick={onBack} className="flex-1" disabled={loading}>
          Back
        </Button>
        <Button onClick={onSubmit} className="flex-1" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Creating...
            </>
          ) : (
            "Create Session"
          )}
        </Button>
      </div>
    </div>
  );
}
