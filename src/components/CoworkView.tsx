import React, { useState, useEffect } from 'react';
import {
  Briefcase,
  Play,
  Plus,
  FolderOpen,
  ShieldAlert,
  CheckCircle2,
  Clock,
  FileCode2,
  Trash2,
  Network,
  Check,
  X,
  CalendarClock,
  Sparkles,
} from 'lucide-react';
import { AgentStep, CoworkTask } from '../types';
import { api } from '../lib/api';

interface CoworkViewProps {
  tasks: CoworkTask[];
  workspacePath: string;
  setWorkspacePath: (p: string) => void;
  onRefresh: () => Promise<void>;
  onInspectRun: (runId: string) => void;
  onOpenFileInCode: (filePath: string) => void;
}

export const CoworkView: React.FC<CoworkViewProps> = ({
  tasks,
  workspacePath,
  setWorkspacePath,
  onRefresh,
  onInspectRun,
  onOpenFileInCode,
}) => {
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [autonomy, setAutonomy] = useState<'ask_destructive' | 'ask_all' | 'autonomous'>('ask_destructive');
  const [schedule, setSchedule] = useState('On demand');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(tasks[0]?.id || null);
  const [creating, setCreating] = useState(false);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [liveSteps, setLiveSteps] = useState<AgentStep[]>([]);
  const [pendingStep, setPendingStep] = useState<AgentStep | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId) || tasks[0] || null;

  useEffect(() => {
    const runId = activeRunId || selectedTask?.agent_run_id;
    if (!runId) {
      setLiveSteps([]);
      setPendingStep(null);
      return;
    }

    let cancelled = false;
    api.getAgentRunDetail(runId).then((d) => {
      if (cancelled) return;
      setLiveSteps(d.steps || []);
      const waiting = (d.steps || []).find((s: AgentStep) => s.status === 'awaiting_approval');
      setPendingStep(waiting || null);
    }).catch(() => {});

    const es = new EventSource(`/api/agents/runs/${runId}/stream`);
    const upsertStep = (step: AgentStep) => {
      setLiveSteps((prev) => {
        const idx = prev.findIndex((s) => s.id === step.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = step;
          return copy;
        }
        return [...prev, step];
      });
    };

    es.addEventListener('step_started', (e: any) => {
      const d = JSON.parse(e.data);
      if (d.step) upsertStep(d.step);
    });
    es.addEventListener('step_completed', (e: any) => {
      const d = JSON.parse(e.data);
      if (d.step) {
        upsertStep(d.step);
        setPendingStep((cur) => (cur?.id === d.step.id ? null : cur));
      }
    });
    es.addEventListener('approval_required', (e: any) => {
      const d = JSON.parse(e.data);
      if (d.step) {
        upsertStep(d.step);
        setPendingStep(d.step);
      }
    });
    es.addEventListener('run_completed', () => {
      setPendingStep(null);
      onRefresh();
    });

    return () => {
      cancelled = true;
      es.close();
    };
  }, [activeRunId, selectedTask?.agent_run_id]);

  const handleCreateAndRun = async (runNow = true) => {
    if (!goal.trim()) return;
    setCreating(true);
    setErrorMsg(null);
    try {
      const created = await api.createCoworkTask({
        title: title.trim() || goal.trim().slice(0, 52),
        goal: goal.trim(),
        workspace_path: workspacePath,
        autonomy_mode: autonomy,
        schedule_label: schedule,
      });
      setTitle('');
      setGoal('');
      setSelectedTaskId(created.id);
      if (runNow) {
        setRunningTaskId(created.id);
        try {
          const res = await api.runCoworkTask(created.id, autonomy);
          setActiveRunId(res.run.id);
        } finally {
          setRunningTaskId(null);
        }
      }
      await onRefresh();
    } catch (e: any) {
      setErrorMsg(e.message || 'Could not start Cowork task');
    } finally {
      setCreating(false);
    }
  };

  const handleRunExisting = async (task: CoworkTask) => {
    if (runningTaskId) return;
    setSelectedTaskId(task.id);
    setRunningTaskId(task.id);
    setErrorMsg(null);
    try {
      const res = await api.runCoworkTask(task.id, task.autonomy_mode);
      setActiveRunId(res.run.id);
      await onRefresh();
    } catch (e: any) {
      setErrorMsg(e.message || 'Could not run Cowork task');
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleApprove = async (approved: boolean, approveAll = false) => {
    if (!pendingStep) return;
    await api.approveStep(pendingStep.id, approved, approveAll);
    setPendingStep(null);
  };

  const pickFolderNative = async () => {
    const desktop = (window as any).verdantDesktop;
    if (desktop?.pickDirectory) {
      const dir = await desktop.pickDirectory();
      if (dir) setWorkspacePath(dir);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full v-canvas overflow-hidden">
      {/* Cowork Header Bar */}
      <header className="px-6 py-3 border-b v-border flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
            <Briefcase className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold v-text">Claude Cowork · Autonomous Workspace Tasks</h1>
            <p className="text-[11px] v-text-muted">
              Grant folder access, run multi-step deliverables with approval checkpoints, and inspect every file touched
            </p>
          </div>
        </div>

        {/* Workspace Folder Selector */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] v-text-muted">Mounted Folder:</span>
          <select
            value={workspacePath}
            onChange={(e) => setWorkspacePath(e.target.value)}
            className="text-xs font-mono px-2.5 py-1.5 rounded-lg v-surface border v-border text-emerald-700 dark:text-emerald-400 outline-none"
          >
            <option value="/home/user/workspace">/home/user/workspace</option>
            <option value="/home/user/rea">/home/user/rea (morluto/rea)</option>
            <option value="/home/user/verdant-desktop">/home/user/verdant-desktop</option>
          </select>
          {(window as any).verdantDesktop?.isElectron && (
            <button onClick={pickFolderNative} className="p-1.5 rounded-lg v-surface border v-border hover:border-emerald-500/40">
              <FolderOpen className="w-4 h-4 text-emerald-400" />
            </button>
          )}
        </div>
      </header>

      {/* Main Split */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Column: Task Creator + Task Queue */}
        <div className="w-[380px] border-r v-border v-rail flex flex-col overflow-hidden">
          <div className="p-4 border-b v-border space-y-2.5">
            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Assign New Cowork Task
            </div>
            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title (optional)"
              className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500"
            />
            <textarea
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={3}
              placeholder="Describe the autonomous goal... e.g. Audit /home/user/rea Electron boundaries and write an executive summary into /home/user/workspace"
              className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500 resize-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={autonomy}
                onChange={(e) => setAutonomy(e.target.value as any)}
                className="px-2.5 py-1.5 rounded-lg v-surface border v-border text-[11px] v-text outline-none"
              >
                <option value="ask_destructive">Checkpoint: Ask Before Writes</option>
                <option value="ask_all">Checkpoint: Ask Every Write</option>
                <option value="autonomous">Full Autonomous</option>
              </select>
              <select
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg v-surface border v-border text-[11px] v-text outline-none"
              >
                <option value="On demand">Run: On demand</option>
                <option value="Hourly">Schedule: Hourly</option>
                <option value="Daily 09:00">Schedule: Daily 09:00</option>
                <option value="Weekly Mon">Schedule: Weekly</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => handleCreateAndRun(true)}
                disabled={creating || !goal.trim()}
                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5" /> Start Cowork Task
              </button>
              <button
                onClick={() => handleCreateAndRun(false)}
                disabled={creating || !goal.trim()}
                className="px-3 py-2 rounded-xl v-surface border v-border hover:border-emerald-500/40 text-xs v-text-sub flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Queue
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider v-text-muted px-1">
              Tasks & Scheduled Runs ({tasks.length})
            </div>
            {tasks.map((t) => {
              const active = selectedTask?.id === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => {
                    setSelectedTaskId(t.id);
                    setActiveRunId(t.agent_run_id || null);
                  }}
                  className={`p-3 rounded-xl border cursor-pointer transition ${
                    active
                      ? 'bg-emerald-500/14 border-emerald-500/50'
                      : 'v-surface v-border hover:border-emerald-500/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold v-text">{t.title}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-mono uppercase shrink-0 ${
                        t.status === 'completed'
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400'
                          : t.status === 'running'
                          ? 'bg-amber-500/20 text-amber-300 animate-pulse'
                          : 'v-elevated v-text-muted'
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <p className="text-[11px] v-text-sub line-clamp-2 mt-1">{t.goal}</p>
                  <div className="flex items-center justify-between mt-2.5 text-[10px] v-text-muted">
                    <span className="flex items-center gap-1 font-mono">
                      <CalendarClock className="w-3 h-3 text-emerald-400" /> {t.schedule_label || 'On demand'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        disabled={runningTaskId === t.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRunExisting(t);
                        }}
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1 disabled:opacity-50"
                      >
                        <Play className="w-2.5 h-2.5" /> {runningTaskId === t.id ? 'Running...' : 'Run'}
                      </button>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          await api.deleteCoworkTask(t.id);
                          await onRefresh();
                        }}
                        className="p-1 rounded hover:bg-red-500/20 hover:text-red-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Active Cowork Execution Surface */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {!selectedTask ? (
            <div className="h-full flex items-center justify-center text-sm v-text-muted">
              Select or create a Cowork task on the left.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-serif text-2xl font-medium v-text">{selectedTask.title}</h2>
                  <p className="text-xs v-text-sub mt-1 max-w-2xl">{selectedTask.goal}</p>
                  <div className="flex items-center gap-3 mt-2 text-[11px] font-mono v-text-muted">
                    <span>📁 {selectedTask.workspace_path}</span>
                    <span>🛡️ {selectedTask.autonomy_mode}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    disabled={runningTaskId === selectedTask.id}
                    onClick={() => handleRunExisting(selectedTask)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" /> {runningTaskId === selectedTask.id ? 'Running...' : 'Run Now'}
                  </button>
                  {(activeRunId || selectedTask.agent_run_id) && (
                    <button
                      onClick={() => onInspectRun((activeRunId || selectedTask.agent_run_id)!)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-400 border border-emerald-500/35 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Network className="w-3.5 h-3.5" /> Open in Multi-Agent Inspector
                    </button>
                  )}
                </div>
              </div>

              {/* Human-in-the-Loop Approval Checkpoint */}
              {pendingStep && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-400/45 space-y-3">
                  <div className="flex items-center gap-2 text-amber-300 font-semibold text-xs">
                    <ShieldAlert className="w-4 h-4" />
                    Approval Required Before Writing to Workspace
                  </div>
                  <div className="text-xs v-text">
                    <strong>{pendingStep.title}</strong>
                    <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
                      Target: {pendingStep.target_location}
                    </div>
                    <p className="text-[11px] v-text-sub mt-1">{pendingStep.reasoning}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleApprove(true, false)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve Action
                    </button>
                    <button
                      onClick={() => handleApprove(true, true)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40 text-xs font-medium"
                    >
                      Approve All in Run
                    </button>
                    <button
                      onClick={() => handleApprove(false, false)}
                      className="px-3.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/35 text-xs font-medium flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Deny
                    </button>
                  </div>
                </div>
              )}

              {/* Plan Checklist & Touched Deliverables Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl v-surface border v-border space-y-2.5">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Autonomous Execution Plan</div>
                  {(selectedTask.plan || []).map((step, i) => (
                    <div key={step.id || i} className="flex items-center gap-2.5 text-xs py-1">
                      {step.status === 'done' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 v-text-muted shrink-0" />
                      )}
                      <span className={step.status === 'done' ? 'v-text' : 'v-text-sub'}>{step.title}</span>
                    </div>
                  ))}
                </div>

                <div className="p-4 rounded-2xl v-surface border v-border space-y-2.5">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Deliverables & Touched Files ({(selectedTask.files_touched || []).length})
                  </div>
                  {(selectedTask.files_touched || []).length === 0 ? (
                    <p className="text-xs v-text-muted">Click "Run Now" to generate verified files in the workspace.</p>
                  ) : (
                    (selectedTask.files_touched || []).map((f, idx) => (
                      <button
                        key={idx}
                        onClick={() => onOpenFileInCode(f.path)}
                        className="w-full text-left p-2.5 rounded-xl v-elevated border v-border hover:border-emerald-500/40 flex items-center justify-between gap-2 transition"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileCode2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="text-xs font-mono v-text truncate">{f.path}</span>
                        </div>
                        <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 shrink-0">
                          +{f.added || 0} / -{f.removed || 0}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Live Granular Step Stream */}
              <div className="p-4 rounded-2xl v-surface border v-border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Live Cowork Activity Trace ({liveSteps.length} steps)
                  </span>
                  {(activeRunId || selectedTask.agent_run_id) && (
                    <button
                      onClick={() => onInspectRun((activeRunId || selectedTask.agent_run_id)!)}
                      className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      View full graph & opened files →
                    </button>
                  )}
                </div>

                {liveSteps.length === 0 ? (
                  <p className="text-xs v-text-muted py-4 text-center">
                    No execution trace yet. Click <strong>Run Now</strong> to watch Cowork work autonomously.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                    {liveSteps.map((s) => (
                      <div key={s.id} className="p-2.5 rounded-xl v-elevated border v-border flex items-start justify-between gap-3 text-xs">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                              #{s.step_index} · {s.agent_key}
                            </span>
                            <span className="font-medium v-text truncate">{s.title}</span>
                          </div>
                          {s.target_location && (
                            <div className="text-[11px] font-mono v-text-muted truncate">
                              📍 {s.target_location}
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] font-mono v-text-muted shrink-0">
                          {s.status === 'completed' ? `${s.duration_ms}ms` : s.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
