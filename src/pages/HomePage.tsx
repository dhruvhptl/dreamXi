import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Plus, Trophy, Play, Eye } from "lucide-react";
import { useGameStore, slotsFromPicks } from "@/store/useGameStore";
import type { Session, Team, FormationId } from "@/types";

interface PickRow {
  slot_index: number;
  position: string;
  player_name: string;
}

interface TeamRow {
  id: string;
  session_id: string;
  player_name: string;
  team_number: number;
  primary_formation: string;
  alternate_formation: string | null;
  active_formation: string;
  picks: PickRow[];
}

interface SessionRow {
  id: string;
  name: string;
  scenario: string;
  created_at: string;
  session_constraints: { constraint_tag: string }[];
  teams: TeamRow[];
  verdicts: { winner_team_id: string; report_json: { winnerPlayerName: string } }[];
}

export default function HomePage() {
  const navigate = useNavigate();
  const reset = useGameStore((s) => s.reset);
  const [sessions, setSessions] = useState<SessionRow[]>([]);

  useEffect(() => {
    invoke<SessionRow[]>("get_sessions")
      .then(setSessions)
      .catch(() => {});
  }, []);

  function handleNew() {
    reset();
    navigate("/new");
  }

  function handleViewVerdict(s: SessionRow) {
    const session: Session = {
      id: s.id,
      name: s.name,
      scenario: s.scenario,
      createdAt: s.created_at,
    };

    const constraints = (s.session_constraints ?? []).map((c) => c.constraint_tag);

    const teamDrafts = s.teams
      .sort((a, b) => a.team_number - b.team_number)
      .map((teamRow) => {
        const activeFormation = (teamRow.active_formation ?? "4-3-3") as FormationId;
        const primaryFormation = (teamRow.primary_formation ?? "4-3-3") as FormationId;
        const alternateFormation = (teamRow.alternate_formation ?? null) as FormationId | null;
        return {
          team: {
            id: teamRow.id,
            sessionId: teamRow.session_id,
            playerName: teamRow.player_name,
            teamNumber: teamRow.team_number,
            primaryFormation,
            alternateFormation,
            activeFormation,
          },
          slots: slotsFromPicks(teamRow.picks ?? [], activeFormation),
          locked: true,
          primaryFormation,
          alternateFormation,
          activeFormation,
        };
      });

    const verdict = s.verdicts[0].report_json as import("@/types").VerdictReport;

    useGameStore.setState({
      currentSession: session,
      constraints,
      teamCount: Math.max(s.teams.length, 2) as 2 | 3,
      teamDrafts,
      phase: "verdict",
      activeTeamIndex: 0,
      verdict,
      isLoadingVerdict: false,
    });

    navigate("/verdict");
  }

  function handleResume(s: SessionRow) {
    const session: Session = {
      id: s.id,
      name: s.name,
      scenario: s.scenario,
      createdAt: s.created_at,
    };

    const teams: Team[] = s.teams
      .sort((a, b) => a.team_number - b.team_number)
      .map((t) => ({
        id: t.id,
        sessionId: t.session_id,
        playerName: t.player_name,
        teamNumber: t.team_number,
        primaryFormation: (t.primary_formation ?? "4-3-3") as FormationId,
        alternateFormation: (t.alternate_formation ?? null) as FormationId | null,
        activeFormation: (t.active_formation ?? "4-3-3") as FormationId,
      }));

    const constraints = (s.session_constraints ?? []).map((c) => c.constraint_tag);

    const teamDrafts = s.teams
      .sort((a, b) => a.team_number - b.team_number)
      .map((teamRow) => {
        const activeFormation = (teamRow.active_formation ?? "4-3-3") as FormationId;
        const primaryFormation = (teamRow.primary_formation ?? "4-3-3") as FormationId;
        const alternateFormation = (teamRow.alternate_formation ?? null) as FormationId | null;
        return {
          team: {
            id: teamRow.id,
            sessionId: teamRow.session_id,
            playerName: teamRow.player_name,
            teamNumber: teamRow.team_number,
            primaryFormation,
            alternateFormation,
            activeFormation,
          },
          slots: slotsFromPicks(teamRow.picks ?? [], activeFormation),
          locked: false,
          primaryFormation,
          alternateFormation,
          activeFormation,
        };
      });

    useGameStore.setState({
      currentSession: session,
      constraints,
      teamCount: Math.max(teams.length, 2) as 2 | 3,
      teamDrafts,
      phase: "draft",
      activeTeamIndex: 0,
      verdict: null,
      isLoadingVerdict: false,
    });

    navigate("/draft");
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b px-6 py-4 flex items-center justify-between">
        <h1 className="font-bold text-xl tracking-tight">XI</h1>
        <Button onClick={handleNew}>
          <Plus size={16} className="mr-1" />
          New Session
        </Button>
      </div>

      <div className="p-6">
        {sessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center">
            <div className="text-6xl font-bold">XI</div>
            <p className="text-muted-foreground max-w-sm">
              Draft your all-time XI against your friends. Start a session to
              pick players and get an AI verdict.
            </p>
            <Button size="lg" onClick={handleNew}>
              <Plus size={18} className="mr-2" />
              Start your first session
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 max-w-2xl">
            {sessions.map((s) => {
              const completed = s.verdicts.length > 0;
              return (
                <Card key={s.id} className="transition-colors">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between">
                      <CardTitle className="text-base">{s.name}</CardTitle>
                      {completed ? (
                        <Badge variant="secondary" className="gap-1">
                          <Trophy size={11} />
                          {s.verdicts[0].report_json.winnerPlayerName}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          In progress
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {s.scenario && (
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {s.scenario}
                      </p>
                    )}
                    <div className="flex items-center justify-between">
                      <div className="flex gap-2 flex-wrap">
                        {s.teams.map((t) => (
                          <Badge key={t.id} variant="outline">
                            {t.player_name}
                          </Badge>
                        ))}
                      </div>
                      {completed ? (
                        <Button size="sm" variant="outline" onClick={() => handleViewVerdict(s)}>
                          <Eye size={13} className="mr-1" />
                          View Verdict
                        </Button>
                      ) : (
                        <Button size="sm" onClick={() => handleResume(s)}>
                          <Play size={13} className="mr-1" />
                          Resume
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {new Date(s.created_at).toLocaleDateString()}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
