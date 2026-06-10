import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { useGameStore } from "@/store/useGameStore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Trophy, Home, Send, Loader2, AlertTriangle, Play } from "lucide-react";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const TACTICAL_LABELS = ["Defence", "Midfield", "Attack", "Overall"];

function TacticalAnalysis({ text }: { text: string }) {
  // Split on "Label:" patterns, keeping the label with its content
  const sections: { label: string; body: string }[] = [];
  let remaining = text;

  for (const label of TACTICAL_LABELS) {
    const idx = remaining.indexOf(`${label}:`);
    if (idx === -1) continue;
    // Everything before this label goes into the previous section's body (trim leading text)
    const before = remaining.slice(0, idx).trim();
    if (sections.length > 0) {
      sections[sections.length - 1].body = before;
    }
    remaining = remaining.slice(idx + label.length + 1).trimStart();
    sections.push({ label, body: "" });
  }
  // Remainder belongs to the last section
  if (sections.length > 0) {
    sections[sections.length - 1].body = remaining.trim();
  }

  // Fallback: no labels found, render as plain text
  if (sections.length === 0) {
    return <p className="text-sm leading-relaxed">{text}</p>;
  }

  return (
    <div className="space-y-3">
      {sections.map((s, i) => (
        <div key={s.label}>
          {i > 0 && <Separator className="mb-3" />}
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
            {s.label}
          </p>
          <p className="text-sm leading-relaxed">{s.body}</p>
        </div>
      ))}
    </div>
  );
}

export default function VerdictPage() {
  const navigate = useNavigate();
  const { verdict, verdictPrompt, teamDrafts, currentSession, reset, phase, setReplayCompleted } = useGameStore();

  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (phase === "setup") navigate("/");
  }, [phase, navigate]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory]);

  if (!verdict || !currentSession) return null;

  const winnerTeam = teamDrafts.find(
    (td) => td.team.teamNumber === verdict.winnerTeamNumber
  );

  async function handleArgue() {
    const text = chatInput.trim();
    if (!text || chatLoading) return;

    const newHistory: ChatMessage[] = [...chatHistory, { role: "user", content: text }];
    setChatHistory(newHistory);
    setChatInput("");
    setChatLoading(true);

    try {
      const reply = await invoke<string>("argue_verdict", {
        prompt: verdictPrompt,
        verdictJson: JSON.stringify(verdict),
        history: newHistory.map((m) => ({ role: m.role, content: m.content })),
      });
      setChatHistory([...newHistory, { role: "assistant", content: reply }]);
    } catch (e) {
      setChatHistory([
        ...newHistory,
        { role: "assistant", content: "Failed to get a response. Try again." },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="border-b px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="font-bold tracking-tight">XI</h1>
          <span className="text-muted-foreground">/</span>
          <span className="font-medium text-sm">{currentSession.name}</span>
          <Badge variant="secondary" className="gap-1">
            <Trophy size={12} />
            Verdict
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setReplayCompleted(false);
              navigate("/replay");
            }}
          >
            <Play size={14} className="mr-1" />
            Replay
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              reset();
              navigate("/");
            }}
          >
            <Home size={14} className="mr-1" />
            Home
          </Button>
        </div>
      </div>

      <div className="flex-1 p-6 max-w-3xl mx-auto w-full space-y-6">
        {/* Compliance notes */}
        {verdict.complianceNotes && verdict.complianceNotes.length > 0 && (
          <Card className="border-yellow-500/40">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-muted-foreground uppercase tracking-wider flex items-center gap-2">
                <AlertTriangle size={14} className="text-yellow-500" />
                Compliance Issues
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {verdict.complianceNotes.map((note, i) => (
                <div key={i} className="text-sm space-y-0.5">
                  <p>
                    <span className="font-medium">{note.drafter}</span>
                    {" — "}
                    <span className="text-destructive">{note.player}</span>
                    {": "}
                    <span className="text-muted-foreground">{note.issue}</span>
                  </p>
                  <p className="text-xs text-muted-foreground pl-2">
                    Suggested replacement: <span className="font-medium text-foreground">{note.suggestion}</span>
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Winner / Rankings */}
        <Card className="border-primary/40">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Trophy size={18} className="text-yellow-500" />
              Winner: {winnerTeam?.team.playerName ?? verdict.winnerPlayerName}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Scoreline */}
            <div className="flex gap-6 items-end">
              {Object.entries(verdict.predictedScoreline).map(([drafter, score]) => {
                const isWinner = drafter === verdict.winnerPlayerName;
                return (
                  <div key={drafter} className="text-center">
                    <p className={["text-3xl font-bold", isWinner ? "text-yellow-500" : ""].join(" ")}>
                      {score}
                    </p>
                    <p className={["text-xs mt-0.5", isWinner ? "font-semibold text-foreground" : "text-muted-foreground"].join(" ")}>
                      {drafter}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Rankings (3+ teams) */}
            {verdict.rankings && verdict.rankings.length > 2 && (
              <>
                <Separator />
                <div className="space-y-1.5">
                  {verdict.rankings
                    .slice()
                    .sort((a, b) => a.rank - b.rank)
                    .map((r) => {
                      const medal = r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : "🥉";
                      const label = r.rank === 1 ? "Winner" : r.rank === 2 ? "Runner-up" : "Third place";
                      return (
                        <div key={r.drafter} className="flex items-center gap-3 text-sm">
                          <span className="text-base">{medal}</span>
                          <span className="font-medium">{r.drafter}</span>
                          <span className="text-muted-foreground text-xs">— {label}</span>
                        </div>
                      );
                    })}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Match narrative */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground uppercase tracking-wider">
              Match Narrative
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed">{verdict.matchNarrative}</p>
          </CardContent>
        </Card>

        {/* Tactical analysis */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground uppercase tracking-wider">
              Tactical Analysis
            </CardTitle>
          </CardHeader>
          <CardContent>
            <TacticalAnalysis text={verdict.tacticalAnalysis} />
          </CardContent>
        </Card>

        {/* Position breakdown */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground uppercase tracking-wider">
              Position Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {verdict.positionBreakdown.map((item, i) => (
              <div key={i}>
                {i > 0 && <Separator className="mb-4" />}
                <div className="flex items-start gap-3">
                  <span className="text-xs font-mono text-muted-foreground w-8 pt-0.5 shrink-0">
                    {item.position}
                  </span>
                  <div className="flex-1 space-y-1">
                    <div className="flex gap-3 flex-wrap">
                      {Object.entries(item.picks).map(([player, footballer]) => (
                        <span key={player} className="text-sm">
                          <span className="text-muted-foreground">{player}:</span>{" "}
                          <span className={item.winner === player ? "font-semibold" : ""}>
                            {footballer}
                          </span>
                          {item.winner === player && (
                            <span className="text-yellow-500 ml-1">★</span>
                          )}
                        </span>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">{item.reasoning}</p>
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Argue with the judge */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground uppercase tracking-wider">
              Argue with the Judge
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {chatHistory.length === 0 && (
              <p className="text-xs text-muted-foreground">
                Challenge the verdict. The judge will defend or revise its ruling.
              </p>
            )}

            {chatHistory.length > 0 && (
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {chatHistory.map((msg, i) => (
                  <div
                    key={i}
                    className={[
                      "rounded-lg px-3 py-2 text-sm leading-relaxed",
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground ml-8"
                        : "bg-muted mr-8",
                    ].join(" ")}
                  >
                    {msg.content}
                  </div>
                ))}
                {chatLoading && (
                  <div className="bg-muted rounded-lg px-3 py-2 mr-8 flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 size={12} className="animate-spin" />
                    The judge is thinking...
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>
            )}

            <div className="flex gap-2">
              <input
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground"
                placeholder="e.g. Messi at his peak beats Ronaldo at RW, reconsider..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleArgue()}
                disabled={chatLoading}
              />
              <Button
                size="sm"
                onClick={handleArgue}
                disabled={!chatInput.trim() || chatLoading}
              >
                {chatLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
