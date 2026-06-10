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
