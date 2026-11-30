import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  CircleStop,
  Clock,
  Coins,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAction, useMutation, useQuery } from "@/lib/api";
import { api } from "@/lib/api.gen";

const STATUS_STYLE: Record<string, string> = {
  running: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  "waiting-approval": "bg-amber-500/10 text-amber-600 border-amber-500/30",
  done: "bg-green-500/10 text-green-600 border-green-500/30",
  stopped: "bg-zinc-500/10 text-zinc-500 border-zinc-500/30",
  failed: "bg-red-500/10 text-red-600 border-red-500/30",
};

function shortId(id: string): string {
  return id.split(":").pop() ?? id;
}

export function RelayPage() {
  const projects = useQuery(api.projects.list) ?? [];
  const runs = useQuery(api.relay.listRuns, { limit: 20 }) ?? [];
  const models = useQuery(api.relay.listModels) ?? [];
  const startRun = useMutation(api.relay.startRun);
  const runRelay = useAction(api.relay.runRelay);
  const stopRun = useMutation(api.relay.stopRun);
  const approveScope = useMutation(api.relay.approveScope);
  const denyScope = useMutation(api.relay.denyScope);

  const [goal, setGoal] = useState("");
  const [projectId, setProjectId] = useState<string>("none");
  const [hopCap, setHopCap] = useState("10");
  const [costCap, setCostCap] = useState("2.00");
  const [starting, setStarting] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const detail = useQuery(
    api.relay.getRun,
    selectedRunId ? { runId: selectedRunId } : "skip",
  );

  const selectedRun = detail?.run;
  const hops = detail?.hops ?? [];
  const artifacts = detail?.artifacts ?? [];

  const kickOff = async (runId: string) => {
    // The relay loop runs server-side and persists every hop as it goes.
    // Fire it without awaiting: the run view below polls the run record
    // (SSE change events re-fetch it), so a dropped connection loses
    // nothing — the run keeps going and the UI catches up.
    runRelay({ runId }).catch(err => {
      toast.error(
        `Relay loop error: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  };

  const handleStart = async () => {
    if (!goal.trim()) {
      toast.error("Describe the goal first.");
      return;
    }
    setStarting(true);
    try {
      const runId = await startRun({
        goal: goal.trim(),
        projectId: projectId === "none" ? undefined : projectId,
        hopCap: Number.parseInt(hopCap, 10) || 10,
        costCap: Number.parseFloat(costCap) || 2,
      });
      setGoal("");
      setSelectedRunId(runId);
      toast.success("Relay run started");
      await kickOff(runId);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to start relay run",
      );
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async (runId: string) => {
    try {
      await stopRun({ runId });
      toast.success("Run stopped");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to stop run");
    }
  };

  const handleApprove = async (runId: string, scope: string) => {
    try {
      await approveScope({ runId, scope });
      toast.success(`Scope "${scope}" approved for this run`);
      await kickOff(runId);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to approve scope",
      );
    }
  };

  const handleDeny = async (runId: string) => {
    try {
      await denyScope({ runId });
      toast.success("Scope denied — run stopped");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to deny scope");
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <ArrowRightLeft className="h-6 w-6" />
          Relay
        </h1>
        <p className="text-muted-foreground">
          Give CodeForge one goal. Models hand it between each other until it is
          done — no copy-paste. Short, time-boxed passes: max 10 hops, $2.00 per
          run, 30 minutes.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" /> Start a relay run
          </CardTitle>
          <CardDescription>
            Free tier runs on free models only. Pro and Power unlock the ChatGPT
            and Grok judges. Runs start read-only — write, exec, git-push and
            deploy pause for your approval.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="relay-goal">Goal</Label>
            <Textarea
              id="relay-goal"
              value={goal}
              onChange={e => setGoal(e.target.value)}
              placeholder="e.g. Find why the login form rejects valid passwords and propose the fix"
              rows={3}
            />
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="flex min-w-44 flex-1 flex-col gap-2">
              <Label>Project (optional)</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Standalone run" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Standalone run</SelectItem>
                  {projects.map((p: any) => (
                    <SelectItem key={p._id} value={p._id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex w-28 flex-col gap-2">
              <Label htmlFor="relay-hops">Max hops</Label>
              <Input
                id="relay-hops"
                type="number"
                min={1}
                max={10}
                value={hopCap}
                onChange={e => setHopCap(e.target.value)}
              />
            </div>
            <div className="flex w-32 flex-col gap-2">
              <Label htmlFor="relay-cost">Cost cap ($)</Label>
              <Input
                id="relay-cost"
                type="number"
                min={0.01}
                step={0.5}
                value={costCap}
                onChange={e => setCostCap(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Button onClick={handleStart} disabled={starting || !goal.trim()}>
              {starting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Play className="mr-2 h-4 w-4" />
              )}
              Start relay
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Runs</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {runs.length === 0 && (
              <p className="text-sm text-muted-foreground">No runs yet.</p>
            )}
            {runs.map((r: any) => (
              <button
                key={r._id}
                type="button"
                onClick={() => setSelectedRunId(r._id)}
                className={`rounded-md border p-3 text-left text-sm transition-colors ${
                  selectedRunId === r._id
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <span className="mb-1 flex items-center justify-between gap-2">
                  <Badge
                    variant="outline"
                    className={STATUS_STYLE[r.status] ?? ""}
                  >
                    {r.status}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {r.hopCount}/{r.hopCap} hops · $
                    {Number(r.costSoFar ?? 0).toFixed(2)}
                  </span>
                </span>
                <span className="line-clamp-2 block">{r.goal}</span>
              </button>
            ))}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          {selectedRun ? (
            <>
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">
                        {selectedRun.goal}
                      </CardTitle>
                      <CardDescription>
                        Run {shortId(selectedRun._id)}
                        {selectedRun.stopReason
                          ? ` · ended: ${selectedRun.stopReason}`
                          : ""}
                      </CardDescription>
                    </div>
                    <Badge
                      variant="outline"
                      className={STATUS_STYLE[selectedRun.status] ?? ""}
                    >
                      {selectedRun.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Coins className="h-3 w-3" /> Cost
                      </span>
                      <span>
                        ${Number(selectedRun.costSoFar ?? 0).toFixed(4)} / $
                        {Number(selectedRun.costCap ?? 0).toFixed(2)}
                      </span>
                    </div>
                    <Progress
                      value={Math.min(
                        100,
                        (Number(selectedRun.costSoFar ?? 0) /
                          Math.max(0.01, Number(selectedRun.costCap ?? 1))) *
                          100,
                      )}
                    />
                    <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {selectedRun.hopCount}/{selectedRun.hopCap} hops · working
                      model {selectedRun.workingModelId ?? "—"}
                    </p>
                  </div>

                  {selectedRun.status === "waiting-approval" &&
                    selectedRun.approvalPending && (
                      <div className="flex flex-col gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
                        <p className="flex items-center gap-2 text-sm font-medium">
                          <ShieldAlert className="h-4 w-4 text-amber-600" />
                          Approval needed: scope “
                          {selectedRun.approvalPending.scope}”
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {selectedRun.approvalPending.reason} This grant is for
                          this run only.
                        </p>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() =>
                              handleApprove(
                                selectedRun._id,
                                selectedRun.approvalPending.scope,
                              )
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDeny(selectedRun._id)}
                          >
                            Deny — stop run
                          </Button>
                        </div>
                      </div>
                    )}

                  {(selectedRun.status === "running" ||
                    selectedRun.status === "waiting-approval") && (
                    <div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleStop(selectedRun._id)}
                      >
                        <CircleStop className="mr-2 h-4 w-4" /> Stop run
                      </Button>
                    </div>
                  )}

                  {selectedRun.status === "done" && selectedRun.output && (
                    <div className="rounded-md border border-green-500/30 bg-green-500/5 p-3">
                      <p className="mb-1 flex items-center gap-2 text-sm font-medium">
                        <CheckCircle2 className="h-4 w-4 text-green-600" />{" "}
                        Final output
                      </p>
                      <pre className="whitespace-pre-wrap text-sm">
                        {selectedRun.output}
                      </pre>
                    </div>
                  )}

                  {selectedRun.status === "failed" && (
                    <div className="rounded-md border border-red-500/30 bg-red-500/5 p-3 text-sm">
                      <p className="flex items-center gap-2 font-medium">
                        <XCircle className="h-4 w-4 text-red-600" /> Run ended:{" "}
                        {selectedRun.stopReason ?? "failed"}
                      </p>
                      {selectedRun.stopReason ===
                        "no model can answer this" && (
                        <p className="mt-1 text-muted-foreground">
                          No registered model has the needed capability with an
                          available key on this plan. Check the model list below
                          — a judge needs a real paid API key, and a ChatGPT or
                          Grok subscription is not an API key.
                        </p>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Hops ({hops.length})
                  </CardTitle>
                  <CardDescription>
                    Every model turn, in order — who was asked what, what it
                    cost.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {hops.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      No hops yet — the run is starting.
                    </p>
                  )}
                  {hops.map((h: any) => (
                    <div key={h._id} className="rounded-md border p-3">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">
                          Hop {h.hopNumber} · {h.modelId} ({h.role})
                        </span>
                        <span>
                          {h.decision} · {h.tokensIn ?? 0} in /{" "}
                          {h.tokensOut ?? 0} out · $
                          {Number(h.costUsd ?? 0).toFixed(4)}
                          {h.unpriced ? " · unpriced" : ""}
                        </span>
                      </div>
                      <p className="line-clamp-3 whitespace-pre-wrap text-sm">
                        {h.output}
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>

              {artifacts.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      Artifacts ({artifacts.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    {artifacts.map((a: any) => (
                      <pre
                        key={a._id}
                        className="overflow-x-auto rounded-md border bg-muted/50 p-3 text-sm whitespace-pre-wrap"
                      >
                        {a.content}
                      </pre>
                    ))}
                  </CardContent>
                </Card>
              )}
            </>
          ) : (
            <Card>
              <CardContent className="pt-6 text-sm text-muted-foreground">
                Pick a run on the left to see its hops, cost, and output.
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Models</CardTitle>
              <CardDescription>
                The relay registry — what the router can pick, and what is
                blocking the rest.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {models.map((m: any) => (
                <div
                  key={m.modelId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium">
                      {m.name}{" "}
                      <Badge variant="outline" className="ml-1">
                        {m.role}
                      </Badge>
                      {m.routable ? (
                        <Badge
                          variant="outline"
                          className="ml-1 bg-green-500/10 text-green-600"
                        >
                          routable
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="ml-1 bg-zinc-500/10 text-zinc-500"
                        >
                          not routable
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {m.capabilities.join(", ")} ·{" "}
                      {m.inputCostPer1M === 0 && m.outputCostPer1M === 0
                        ? "free"
                        : `$${m.inputCostPer1M}/$${m.outputCostPer1M} per 1M tokens in/out`}
                    </p>
                    {m.blockedReason && (
                      <p className="mt-1 flex items-start gap-1 text-xs text-amber-600">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                        {m.blockedReason}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
