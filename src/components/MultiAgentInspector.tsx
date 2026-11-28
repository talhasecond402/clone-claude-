import React, { useState, useEffect, useMemo } from 'react';
import {
  Network,
  Play,
  Pause,
  RotateCcw,
  Download,
  FolderOpen,
  FileCode2,
  TerminalSquare,
  Blocks,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  MapPin,
  Eye,
  GitFork,
  ShieldAlert,
  Check,
  X,
  Activity,
  BarChart3,
  ListTree,
  Sparkles,
} from 'lucide-react';
import { AgentNode, AgentRun, AgentStep } from '../types';
import { api } from '../lib/api';

interface MultiAgentInspectorProps {
  runs: AgentRun[];
  selectedRunId: string | null;
  setSelectedRunId: (id: string | null) => void;
  workspacePath: string;
  onRefreshRuns: () => Promise<void>;
  onOpenFileInCode: (filePath: string) => void;
}

const ALL_ROSTER = [
  { key: 'orchestrator', label: 'Orchestrator', color: '#10b981' },
  { key: 'explorer', label: 'Workspace Explorer', color: '#14b8a6' },
  { key: 'rea_analyst', label: 'REA Analyst', color: '#22c55e' },
  { key: 'coder', label: 'Coder & Builder', color: '#84cc16' },
  { key: 'verifier', label: 'Terminal Verifier', color: '#06b6d4' },
  { key: 'reviewer', label: 'QA Reviewer', color: '#34d399' },
];

const PRESET_MISSIONS = [
  {
    title: 'REA Reverse-Engineering Full Audit',
    mission: 'Inspect /home/user/rea with morluto/rea MCP tools, map all 19 tool families and Electron/IPC boundaries, capture SHA-256 evidence, and write an audit report into /home/user/workspace.',
    target: '/home/user/rea',
  },
  {
    title: 'Verdant Architecture Self-Inspection',
    mission: 'Analyze /home/user/verdant-desktop server & Electron preload IPC boundaries using REA static analysis, check workspace files, and compile a technical summary.',
    target: '/home/user/verdant-desktop',
  },
  {
    title: 'Starter Workspace Code Audit',
    mission: 'Explore /home/user/workspace, open src/demo-app.js, inspect exports and routing logic, write a review markdown report, and verify via shell.',
    target: '/home/user/workspace',
  },
];

export const MultiAgentInspector: React.FC<MultiAgentInspectorProps> = ({
  runs,
  selectedRunId,
  setSelectedRunId,
  workspacePath,
  onRefreshRuns,
  onOpenFileInCode,
}) => {
  const [mission, setMission] = useState(PRESET_MISSIONS[0].mission);
  const [targetPath, setTargetPath] = useState(PRESET_MISSIONS[0].target);
  const [roster, setRoster] = useState<string[]>(ALL_ROSTER.map((r) => r.key));
  const [autonomyMode, setAutonomyMode] = useState<'autonomous' | 'ask_destructive'>('autonomous');
  const [launching, setLaunching] = useState(false);

  const [runDetail, setRunDetail] = useState<AgentRun | null>(null);
  const [nodes, setNodes] = useState<AgentNode[]>([]);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [followLatest, setFollowLatest] = useState(true);
  const [filterAgent, setFilterAgent] = useState<string>('all');
  const [filterAction, setFilterAction] = useState<string>('all');
  const [stepQuery, setStepQuery] = useState('');
  const [subView, setSubView] = useState<'topology' | 'feed' | 'timeline'>('topology');
  const [pendingStep, setPendingStep] = useState<AgentStep | null>(null);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);

  const activeRunId = selectedRunId || runs[0]?.id || null;

  // Load selected run details + subscribe to live SSE stream!
  useEffect(() => {
    if (!activeRunId) {
      setRunDetail(null);
      setNodes([]);
      setSteps([]);
      return;
    }

    let cancelled = false;
    api.getAgentRunDetail(activeRunId).then((d) => {
      if (cancelled) return;
      setRunDetail(d.run);
      setNodes(d.nodes || []);
      setSteps(d.steps || []);
      if (d.steps?.length) {
        setSelectedStepId(d.steps[d.steps.length - 1].id);
      }
      const waiting = (d.steps || []).find((s: AgentStep) => s.status === 'awaiting_approval');
      setPendingStep(waiting || null);
    }).catch(() => {});

    const es = new EventSource(`/api/agents/runs/${activeRunId}/stream`);

    const upsertNode = (node: AgentNode) => {
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.agent_key === node.agent_key);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...node };
          return copy;
        }
        return [...prev, node];
      });
    };

    const upsertStep = (step: AgentStep) => {
      setSteps((prev) => {
        const idx = prev.findIndex((s) => s.id === step.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = step;
          return copy;
        }
        return [...prev, step];
      });
      setFollowLatest((follow) => {
        if (follow) setSelectedStepId(step.id);
        return follow;
      });
    };

    es.addEventListener('agent_spawned', (e: any) => {
      const d = JSON.parse(e.data);
      if (d.node) upsertNode(d.node);
    });
    es.addEventListener('agent_updated', (e: any) => {
      const d = JSON.parse(e.data);
      setNodes((prev) => prev.map((n) => (n.agent_key === d.agent_key ? { ...n, ...d.patch } : n)));
    });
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
    es.addEventListener('run_paused', () => setRunDetail((r) => (r ? { ...r, status: 'paused' } : r)));
    es.addEventListener('run_resumed', () => setRunDetail((r) => (r ? { ...r, status: 'running' } : r)));
    es.addEventListener('run_completed', (e: any) => {
      const d = JSON.parse(e.data);
      setRunDetail((r) =>
        r
          ? {
              ...r,
              status: d.status || 'completed',
              summary: d.summary || r.summary,
              total_steps: d.totalSteps ?? r.total_steps,
              total_tokens: d.totalTokens ?? r.total_tokens,
            }
          : r,
      );
      setPendingStep(null);
      onRefreshRuns();
    });

    return () => {
      cancelled = true;
      es.close();
    };
  }, [activeRunId]);

  // Step-by-step replay timer
  useEffect(() => {
    if (replayIndex === null) return;
    if (replayIndex >= steps.length) {
      setReplayIndex(null);
      return;
    }
    setSelectedStepId(steps[replayIndex].id);
    const t = setTimeout(() => setReplayIndex((i) => (i !== null ? i + 1 : null)), 900);
    return () => clearTimeout(t);
  }, [replayIndex, steps]);

  const handleLaunch = async (customMission?: string, customTarget?: string, customTitle?: string) => {
    const m = (customMission ?? mission).trim();
    if (!m || launching) return;
    setLaunching(true);
    setFollowLatest(true);
    setReplayIndex(null);
    try {
      const run = await api.launchAgentRun({
        title: customTitle || m.slice(0, 68),
        mission: m,
        mode: 'agents',
        workspacePath,
        targetInspectPath: customTarget || targetPath,
        autonomyMode,
        roster,
      });
      await onRefreshRuns();
      setSelectedRunId(run.id);
    } finally {
      setLaunching(false);
    }
  };

  const handleExportTrace = () => {
    const payload = { run: runDetail, nodes, steps };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verdant-agent-trace-${runDetail?.id?.slice(0, 8) || 'run'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleSteps = useMemo(() => {
    const base = replayIndex !== null ? steps.slice(0, replayIndex + 1) : steps;
    return base.filter((s) => {
      if (filterAgent !== 'all' && s.agent_key !== filterAgent) return false;
      if (filterAction !== 'all' && s.action_type !== filterAction) return false;
      if (stepQuery.trim()) {
        const q = stepQuery.toLowerCase();
        return (
          s.title.toLowerCase().includes(q) ||
          s.target_location.toLowerCase().includes(q) ||
          s.opened_resource.toLowerCase().includes(q) ||
          s.reasoning.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [steps, replayIndex, filterAgent, filterAction, stepQuery]);

  const selectedStep =
    steps.find((s) => s.id === selectedStepId) ||
    visibleSteps[visibleSteps.length - 1] ||
    null;

  const actionMeta = (type: string) => {
    switch (type) {
      case 'open_file':
      case 'read_file':
        return { label: 'OPEN FILE', icon: <FileCode2 className="w-3 h-3" />, cls: 'bg-emerald-500/18 text-emerald-300 border-emerald-500/35' };
      case 'write_file':
      case 'edit_file':
        return { label: 'WRITE / DIFF', icon: <FileCode2 className="w-3 h-3" />, cls: 'bg-lime-500/18 text-lime-300 border-lime-500/35' };
      case 'navigate':
        return { label: 'NAVIGATE', icon: <FolderOpen className="w-3 h-3" />, cls: 'bg-teal-500/18 text-teal-300 border-teal-500/35' };
      case 'run_command':
        return { label: 'TERMINAL', icon: <TerminalSquare className="w-3 h-3" />, cls: 'bg-cyan-500/18 text-cyan-300 border-cyan-500/35' };
      case 'rea_inspect':
        return { label: 'REA MCP', icon: <Blocks className="w-3 h-3" />, cls: 'bg-green-500/20 text-green-300 border-green-500/40' };
      case 'delegate':
        return { label: 'DELEGATE', icon: <GitFork className="w-3 h-3" />, cls: 'bg-emerald-400/15 text-emerald-200 border-emerald-400/35' };
      case 'search':
        return { label: 'SEARCH', icon: <Search className="w-3 h-3" />, cls: 'bg-teal-500/18 text-teal-200 border-teal-500/35' };
      default:
        return { label: type.toUpperCase(), icon: <Activity className="w-3 h-3" />, cls: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25' };
    }
  };

  // Layout coordinates for Interactive SVG Topology Graph
  const orchestratorNode = nodes.find((n) => !n.parent_agent_key) || nodes[0];
  const subagentNodes = nodes.filter((n) => n.agent_key !== orchestratorNode?.agent_key);

  const renderPeekViewport = (step: AgentStep | null) => {
    if (!step) {
      return (
        <div className="h-full flex flex-col items-center justify-center text-xs v-text-muted p-6 text-center gap-2">
          <Eye className="w-8 h-8 opacity-30 text-emerald-400" />
          Launch a Multi-Agent Swarm or click any step to watch live what the agent opened!
        </div>
      );
    }

    const out = step.output_data || {};
    const nodeColor = nodes.find((n) => n.agent_key === step.agent_key)?.color || '#10b981';

    return (
      <div className="h-full flex flex-col overflow-hidden">
        {/* Peek Top Banner: WHO, WHERE, WHAT OPENED */}
        <div className="p-3.5 border-b v-border bg-emerald-950/25 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: nodeColor }} />
              <span className="text-xs font-semibold v-text truncate">
                Step #{step.step_index} · {step.title}
              </span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 shrink-0">
              {step.duration_ms}ms · {step.tokens} tok
            </span>
          </div>

          <div className="grid grid-cols-1 gap-1 text-[11px] font-mono">
            <div className="flex items-center gap-1.5 text-emerald-300 truncate">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              <span className="v-text-muted">Where:</span>
              <span className="truncate">{step.target_location || '—'}</span>
            </div>
            <div className="flex items-center gap-1.5 text-teal-300 truncate">
              <Eye className="w-3.5 h-3.5 shrink-0 text-teal-400" />
              <span className="v-text-muted">Opened:</span>
              <span className="truncate">{step.opened_resource || '—'}</span>
              {out.path && (
                <button
                  onClick={() => onOpenFileInCode(out.path)}
                  className="ml-auto text-[10px] px-2 py-0.5 rounded bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-200 shrink-0"
                >
                  Open in Code →
                </button>
              )}
            </div>
          </div>

          {step.reasoning && (
            <p className="text-[11px] v-text-sub italic border-l-2 border-emerald-500/50 pl-2">
              “{step.reasoning}”
            </p>
          )}
        </div>

        {/* Dynamic Live Content Renderer based on what the agent actually opened! */}
        <div className="flex-1 overflow-auto p-3.5 bg-[#060d0a] font-mono text-xs">
          {out.kind === 'file' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-emerald-400 border-b border-emerald-900/50 pb-1.5">
                <span>📄 {out.path} (Lines {out.startLine}–{out.endLine})</span>
                {out.sha256 && <span className="text-emerald-300/80">sha256:{out.sha256.slice(0, 14)}</span>}
              </div>
              <pre className="text-[11px] leading-5 text-emerald-100/90 whitespace-pre overflow-x-auto">
                {(out.excerpt || '').split('\n').map((line: string, idx: number) => (
                  <div key={idx} className="flex gap-3 hover:bg-emerald-500/10 px-1 rounded">
                    <span className="w-8 text-right text-emerald-500/40 select-none">{(out.startLine || 1) + idx}</span>
                    <span>{line}</span>
                  </div>
                ))}
              </pre>
            </div>
          )}

          {out.kind === 'diff' && (
            <div className="space-y-2">
              <div className="text-[11px] text-lime-300 border-b border-emerald-900/50 pb-1.5">
                ✏️ Unified Diff · {out.path} (+{out.added} / -{out.removed} lines · {out.bytes} bytes)
              </div>
              <pre className="text-[11px] leading-5 whitespace-pre overflow-x-auto">
                {(out.diff || '').split('\n').map((line: string, i: number) => (
                  <div
                    key={i}
                    className={
                      line.startsWith('+')
                        ? 'bg-emerald-500/18 text-emerald-300 px-1.5'
                        : line.startsWith('-')
                        ? 'bg-red-500/18 text-red-300 px-1.5'
                        : 'text-zinc-400 px-1.5'
                    }
                  >
                    {line}
                  </div>
                ))}
              </pre>
            </div>
          )}

          {out.kind === 'terminal' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-cyan-300 border-b border-emerald-900/50 pb-1.5">
                <span>$ {out.command}</span>
                <span className={out.exitCode === 0 ? 'text-emerald-400' : 'text-red-400'}>
                  exit {out.exitCode} ({out.durationMs}ms)
                </span>
              </div>
              <pre className="text-[11px] text-emerald-100/90 whitespace-pre-wrap">{out.stdout}</pre>
              {out.stderr && <pre className="text-[11px] text-red-300 whitespace-pre-wrap">{out.stderr}</pre>}
            </div>
          )}

          {out.kind === 'rea' && (
            <div className="space-y-3 text-[11px]">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/25">
                  <div className="text-emerald-500/70 text-[10px]">FILES SCANNED</div>
                  <div className="text-base font-bold text-emerald-300">{out.summary?.filesScanned}</div>
                </div>
                <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/25">
                  <div className="text-emerald-500/70 text-[10px]">BOUNDARIES</div>
                  <div className="text-base font-bold text-emerald-300">{out.summary?.boundariesDetected}</div>
                </div>
                <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-500/25">
                  <div className="text-emerald-500/70 text-[10px]">ENDPOINTS</div>
                  <div className="text-base font-bold text-emerald-300">{out.summary?.endpointsDiscovered}</div>
                </div>
              </div>
              <div>
                <div className="text-emerald-400 font-semibold mb-1">Discovered Electron / MCP / HTTP Boundaries</div>
                <div className="space-y-1">
                  {(out.boundaries || []).map((b: any, i: number) => (
                    <div key={i} className="p-1.5 rounded bg-emerald-950/40 border border-emerald-900/50">
                      <span className="text-emerald-300">{b.file}:{b.line}</span>{' '}
                      <span className="px-1 rounded bg-emerald-500/20 text-emerald-200 text-[10px]">{b.kind}</span>
                      <div className="text-emerald-100/70 truncate mt-0.5">{b.snippet}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {out.kind === 'directory' && (
            <div className="space-y-1.5 text-[11px]">
              <div className="text-teal-300 mb-2">📁 Directory Listing: {out.path}</div>
              {(out.entries || []).map((e: any, i: number) => (
                <div key={i} className="flex items-center justify-between py-1 px-2 rounded bg-emerald-950/30">
                  <span className="text-emerald-200">{e.type === 'directory' ? '📁' : '📄'} {e.name}</span>
                  <span className="text-emerald-500/60">{e.size ? `${e.size} B` : 'dir'}</span>
                </div>
              ))}
            </div>
          )}

          {out.kind === 'search' && (
            <div className="space-y-1.5 text-[11px]">
              <div className="text-teal-300 mb-2">🔍 Grep "{out.query}" ({out.count} matches)</div>
              {(out.matches || []).map((m: any, i: number) => (
                <div key={i} className="p-1.5 rounded bg-emerald-950/40 border border-emerald-900/40">
                  <div className="text-emerald-300">{m.relativePath}:{m.line}</div>
                  <div className="text-emerald-100/75 truncate">{m.preview}</div>
                </div>
              ))}
            </div>
          )}

          {!['file', 'diff', 'terminal', 'rea', 'directory', 'search'].includes(out.kind) && (
            <pre className="text-[11px] text-emerald-200/90 whitespace-pre-wrap">
              {JSON.stringify(out, null, 2)}
            </pre>
          )}
        </div>
      </div>
    );
  };

  const totalRunMs = Math.max(1, steps.reduce((a, s) => a + (s.duration_ms || 100), 0));

  return (
    <div className="flex-1 flex flex-col h-full v-canvas overflow-hidden">
      {/* Top Mission Control Header */}
      <header className="px-5 py-3 border-b v-border v-rail space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/18 text-emerald-400 flex items-center justify-center ring-1 ring-emerald-500/40">
              <Network className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold v-text flex items-center gap-2">
                Multi-Agent Live Step-by-Step Inspector
                {runDetail?.status === 'running' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono animate-pulse">
                    ● LIVE STREAMING
                  </span>
                )}
              </h1>
              <p className="text-[11px] v-text-muted">
                Watch every move of the Lead Orchestrator & Subagents — where they go, what they open, diffs, terminal output & REA evidence
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Run History Selector */}
            <select
              value={activeRunId || ''}
              onChange={(e) => setSelectedRunId(e.target.value || null)}
              className="text-xs px-2.5 py-1.5 rounded-lg v-surface border v-border v-text outline-none max-w-[240px]"
            >
              {runs.length === 0 && <option value="">No runs yet — launch one below</option>}
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  [{r.status.toUpperCase()}] {r.title} ({r.total_steps} steps)
                </option>
              ))}
            </select>

            {runDetail?.status === 'running' && (
              <button
                onClick={() => api.pauseRun(runDetail.id)}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/35 text-xs font-medium flex items-center gap-1"
              >
                <Pause className="w-3.5 h-3.5" /> Pause
              </button>
            )}
            {runDetail?.status === 'paused' && (
              <button
                onClick={() => api.resumeRun(runDetail.id)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium flex items-center gap-1"
              >
                <Play className="w-3.5 h-3.5" /> Resume
              </button>
            )}
            {steps.length > 0 && (
              <>
                <button
                  onClick={() => {
                    setFollowLatest(false);
                    setReplayIndex(0);
                  }}
                  title="Replay every step sequentially"
                  className="px-2.5 py-1.5 rounded-lg v-surface border v-border hover:border-emerald-500/40 text-xs v-text-sub flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-400" /> Replay
                </button>
                <button
                  onClick={handleExportTrace}
                  title="Export full trace JSON"
                  className="px-2.5 py-1.5 rounded-lg v-surface border v-border hover:border-emerald-500/40 text-xs v-text-sub flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" /> Export
                </button>
              </>
            )}
          </div>
        </div>

        {/* Mission Launcher Bar */}
        <div className="flex items-center gap-2 flex-wrap">
          <input
            value={mission}
            onChange={(e) => setMission(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleLaunch()}
            placeholder="Describe a mission for the Multi-Agent Swarm..."
            className="flex-1 min-w-[260px] px-3.5 py-2 rounded-xl v-surface border v-border focus:border-emerald-500 text-xs v-text outline-none"
          />
          <select
            value={targetPath}
            onChange={(e) => setTargetPath(e.target.value)}
            className="px-2.5 py-2 rounded-xl v-surface border v-border text-xs font-mono text-emerald-400 outline-none"
          >
            <option value="/home/user/rea">Target: /home/user/rea</option>
            <option value="/home/user/workspace">Target: /home/user/workspace</option>
            <option value="/home/user/verdant-desktop">Target: /home/user/verdant-desktop</option>
          </select>
          <select
            value={autonomyMode}
            onChange={(e) => setAutonomyMode(e.target.value as any)}
            className="px-2.5 py-2 rounded-xl v-surface border v-border text-xs v-text-sub outline-none"
          >
            <option value="autonomous">Autonomous</option>
            <option value="ask_destructive">Ask Before Writes</option>
          </select>
          <button
            onClick={() => handleLaunch()}
            disabled={launching}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {launching ? 'Spawning Swarm...' : 'Launch Multi-Agent Swarm'}
          </button>
        </div>

        {/* Roster Chips & Preset Buttons & Subview Switcher */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-semibold uppercase tracking-wider v-text-muted mr-1">Agents:</span>
            {ALL_ROSTER.map((r) => {
              const on = roster.includes(r.key);
              return (
                <button
                  key={r.key}
                  onClick={() => {
                    if (r.key === 'orchestrator') return;
                    setRoster((prev) => (prev.includes(r.key) ? prev.filter((x) => x !== r.key) : [...prev, r.key]));
                  }}
                  className={`px-2 py-0.5 rounded-full text-[11px] border flex items-center gap-1.5 transition ${
                    on
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'v-surface v-border v-text-muted opacity-60'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.color }} />
                  {r.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center p-0.5 rounded-lg v-surface border v-border text-[11px]">
              <button
                onClick={() => setSubView('topology')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 ${
                  subView === 'topology' ? 'bg-emerald-600 text-white' : 'v-text-sub hover:text-emerald-400'
                }`}
              >
                <Network className="w-3.5 h-3.5" /> Live Graph & Peek
              </button>
              <button
                onClick={() => setSubView('feed')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 ${
                  subView === 'feed' ? 'bg-emerald-600 text-white' : 'v-text-sub hover:text-emerald-400'
                }`}
              >
                <ListTree className="w-3.5 h-3.5" /> Every Step ({steps.length})
              </button>
              <button
                onClick={() => setSubView('timeline')}
                className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 ${
                  subView === 'timeline' ? 'bg-emerald-600 text-white' : 'v-text-sub hover:text-emerald-400'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" /> Gantt Timeline
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Approval Checkpoint Banner if any Subagent Paused for Permission */}
      {pendingStep && (
        <div className="px-5 py-3 bg-amber-500/12 border-b border-amber-500/40 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 text-xs">
            <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
            <div>
              <span className="font-semibold text-amber-300">Subagent `{pendingStep.agent_key}` requires approval: </span>
              <span className="v-text">{pendingStep.title}</span>
              <span className="ml-2 font-mono text-emerald-300 text-[11px]">({pendingStep.target_location})</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => api.approveStep(pendingStep.id, true, false)}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" /> Approve
            </button>
            <button
              onClick={() => api.approveStep(pendingStep.id, true, true)}
              className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-medium"
            >
              Approve All
            </button>
            <button
              onClick={() => api.approveStep(pendingStep.id, false, false)}
              className="px-3 py-1 rounded-lg bg-red-500/15 text-red-300 border border-red-500/35 text-xs font-medium flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Deny
            </button>
          </div>
        </div>
      )}

      {/* Main Content Body */}
      {!runDetail ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
            <Network className="w-8 h-8" />
          </div>
          <div className="space-y-1.5 max-w-lg">
            <h2 className="font-serif text-2xl font-medium v-text">Launch Your First Multi-Agent Swarm</h2>
            <p className="text-xs v-text-sub">
              Pick a preset mission below or enter your own above. You will watch the Lead Orchestrator spawn subagents in real time — tracking every directory visited, every file opened, every REA boundary found, every diff written, and every terminal command run.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 max-w-4xl w-full">
            {PRESET_MISSIONS.map((p) => (
              <button
                key={p.title}
                onClick={() => {
                  setMission(p.mission);
                  setTargetPath(p.target);
                  handleLaunch(p.mission, p.target, p.title);
                }}
                className="text-left p-4 rounded-2xl v-surface border v-border hover:border-emerald-500/60 transition space-y-1.5"
              >
                <div className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> {p.title}
                </div>
                <p className="text-[11px] v-text-sub line-clamp-3">{p.mission}</p>
                <div className="text-[10px] font-mono text-emerald-500/70 pt-1">Target: {p.target}</div>
              </button>
            ))}
          </div>
        </div>
      ) : subView === 'topology' ? (
        /* VIEW A: Interactive SVG Agent Topology + Step List + Live "What's Opening Now" Viewport */
        <div className="flex-1 flex overflow-hidden">
          {/* Left 56%: SVG Topology DAG + Live Granular Step Waterfall */}
          <div className="w-[56%] flex flex-col border-r v-border overflow-hidden">
            {/* Interactive SVG Topology Graph */}
            <div className="h-[260px] border-b v-border bg-[#07110d] relative overflow-hidden shrink-0">
              <div className="absolute top-2.5 left-3.5 z-10 flex items-center gap-2 text-[11px] font-mono text-emerald-400/90">
                <span>LIVE AGENT TOPOLOGY</span>
                <span className="text-emerald-500/60">· {nodes.length} agents · {steps.length} steps</span>
              </div>
              <button
                onClick={() => setFilterAgent('all')}
                className={`absolute top-2 right-3 z-10 text-[10px] px-2 py-0.5 rounded border ${
                  filterAgent === 'all'
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'v-surface v-border v-text-muted'
                }`}
              >
                Show All Agents
              </button>

              <svg viewBox="0 0 760 250" className="w-full h-full">
                {/* Edges from Orchestrator to each Subagent */}
                {orchestratorNode &&
                  subagentNodes.map((sub, i) => {
                    const count = Math.max(1, subagentNodes.length);
                    const x2 = ((i + 0.5) / count) * 700 + 30;
                    const y2 = 175;
                    const active = sub.status === 'running' || sub.status === 'waiting';
                    return (
                      <g key={`edge-${sub.agent_key}`}>
                        <path
                          d={`M 380 68 C 380 115, ${x2} 110, ${x2} ${y2 - 28}`}
                          fill="none"
                          stroke={active ? '#34d399' : '#1f4234'}
                          strokeWidth={active ? 2.4 : 1.5}
                          className={active ? 'agent-edge-active' : ''}
                        />
                        <circle cx={x2} cy={y2 - 28} r="3.5" fill={active ? '#34d399' : '#2a5946'} />
                      </g>
                    );
                  })}

                {/* Lead Orchestrator Node */}
                {orchestratorNode && (
                  <g
                    transform="translate(270, 20)"
                    className="cursor-pointer"
                    onClick={() => setFilterAgent(filterAgent === orchestratorNode.agent_key ? 'all' : orchestratorNode.agent_key)}
                  >
                    <rect
                      width="220"
                      height="50"
                      rx="12"
                      fill="#0e231a"
                      stroke={filterAgent === orchestratorNode.agent_key ? '#34d399' : '#10b981'}
                      strokeWidth={filterAgent === orchestratorNode.agent_key ? 2.5 : 1.6}
                    />
                    <circle cx="16" cy="18" r="4.5" fill={orchestratorNode.status === 'running' ? '#34d399' : '#10b981'} />
                    <text x="28" y="21" fill="#ecfdf5" fontSize="11.5" fontWeight="600">
                      {orchestratorNode.name}
                    </text>
                    <text x="14" y="38" fill="#86efac" fontSize="9.5" fontFamily="monospace">
                      {(orchestratorNode.current_action || 'Coordinating').slice(0, 32)}
                    </text>
                  </g>
                )}

                {/* Subagent Nodes */}
                {subagentNodes.map((sub, i) => {
                  const count = Math.max(1, subagentNodes.length);
                  const cx = ((i + 0.5) / count) * 700 + 30;
                  const boxW = Math.min(132, Math.floor(680 / count) - 8);
                  const x = cx - boxW / 2;
                  const y = 148;
                  const isRunning = sub.status === 'running' || sub.status === 'waiting';
                  const isFocused = filterAgent === sub.agent_key;

                  return (
                    <g
                      key={sub.agent_key}
                      transform={`translate(${x}, ${y})`}
                      className="cursor-pointer"
                      onClick={() => setFilterAgent(isFocused ? 'all' : sub.agent_key)}
                    >
                      {isRunning && (
                        <rect
                          x="-4"
                          y="-4"
                          width={boxW + 8}
                          height="76"
                          rx="14"
                          fill="none"
                          stroke={sub.color}
                          strokeWidth="1.5"
                          opacity="0.55"
                        />
                      )}
                      <rect
                        width={boxW}
                        height="68"
                        rx="11"
                        fill="#0c1c15"
                        stroke={isFocused ? '#6ee7b7' : isRunning ? sub.color : '#1f3b2e'}
                        strokeWidth={isFocused || isRunning ? 2 : 1.3}
                      />
                      <circle cx="13" cy="17" r="4" fill={sub.color} />
                      <text x="23" y="20" fill="#ecfdf5" fontSize="10.5" fontWeight="600">
                        {sub.name.slice(0, 15)}
                      </text>
                      <text x="10" y="36" fill="#98b7a8" fontSize="8.5" fontFamily="monospace">
                        {(sub.current_action || sub.role).slice(0, 19)}
                      </text>
                      <text x="10" y="52" fill="#34d399" fontSize="8" fontFamily="monospace">
                        {sub.status.toUpperCase()}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Granular Live Step Waterfall below Graph */}
            <div className="px-3.5 py-2 border-b v-border v-rail flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-semibold text-emerald-400">
                Live Step Stream ({visibleSteps.length}) {filterAgent !== 'all' ? `· Filtered: ${filterAgent}` : ''}
              </span>
              <label className="flex items-center gap-1.5 text-[11px] v-text-sub cursor-pointer">
                <input
                  type="checkbox"
                  checked={followLatest}
                  onChange={(e) => setFollowLatest(e.target.checked)}
                  className="accent-emerald-500"
                />
                Auto-follow active step
              </label>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {visibleSteps.map((s) => {
                const meta = actionMeta(s.action_type);
                const selected = selectedStep?.id === s.id;
                const agColor = nodes.find((n) => n.agent_key === s.agent_key)?.color || '#10b981';

                return (
                  <div
                    key={s.id}
                    onClick={() => {
                      setFollowLatest(false);
                      setSelectedStepId(s.id);
                    }}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      selected
                        ? 'bg-emerald-500/15 border-emerald-500/60 shadow-sm'
                        : 'v-surface v-border hover:border-emerald-500/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[10px] v-text-muted">#{s.step_index}</span>
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: agColor }} />
                        <span className="text-[11px] font-semibold v-text">{s.agent_key}</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-mono ${meta.cls}`}>
                          {meta.icon} {meta.label}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono v-text-muted shrink-0 flex items-center gap-1">
                        {s.status === 'completed' ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        ) : s.status === 'error' ? (
                          <AlertTriangle className="w-3 h-3 text-red-400" />
                        ) : (
                          <Clock className="w-3 h-3 text-amber-400 animate-spin" />
                        )}
                        {s.duration_ms}ms
                      </span>
                    </div>

                    <div className="text-xs font-medium v-text mt-1">{s.title}</div>

                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[10.5px] font-mono">
                      {s.target_location && (
                        <span className="text-emerald-400/90 truncate max-w-full">
                          📍 {s.target_location}
                        </span>
                      )}
                      {s.opened_resource && (
                        <span className="text-teal-300/85 truncate max-w-full">
                          📂 {s.opened_resource}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 44%: Live "What's Opening Now" Peek Viewport */}
          <div className="w-[44%] flex flex-col overflow-hidden">
            <div className="px-3.5 py-2 border-b v-border v-rail flex items-center justify-between text-[11px] shrink-0">
              <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> Live "What's Opening Now" Inspector
              </span>
              {selectedStep?.routed_via && (
                <span className="font-mono text-[10px] v-text-muted truncate max-w-[200px]">
                  {selectedStep.routed_via}
                </span>
              )}
            </div>
            <div className="flex-1 overflow-hidden">{renderPeekViewport(selectedStep)}</div>
          </div>
        </div>
      ) : subView === 'feed' ? (
        /* VIEW B: Full Filterable Audit Log of Every Single Step */
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-5 py-2.5 border-b v-border flex items-center gap-2.5 flex-wrap">
            <input
              value={stepQuery}
              onChange={(e) => setStepQuery(e.target.value)}
              placeholder="Search steps, file paths, commands, reasoning..."
              className="w-72 px-3 py-1.5 rounded-lg v-surface border v-border text-xs v-text outline-none"
            />
            <select
              value={filterAgent}
              onChange={(e) => setFilterAgent(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg v-surface border v-border text-xs v-text outline-none"
            >
              <option value="all">All Agents</option>
              {nodes.map((n) => (
                <option key={n.agent_key} value={n.agent_key}>{n.name}</option>
              ))}
            </select>
            <select
              value={filterAction}
              onChange={(e) => setFilterAction(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg v-surface border v-border text-xs v-text outline-none"
            >
              <option value="all">All Action Types</option>
              {['plan', 'delegate', 'navigate', 'open_file', 'write_file', 'search', 'rea_inspect', 'run_command', 'think', 'complete'].map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
            {visibleSteps.map((s) => {
              const meta = actionMeta(s.action_type);
              return (
                <div key={s.id} className="p-4 rounded-2xl v-surface border v-border space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-emerald-400 font-bold">#{s.step_index}</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-xs font-semibold">{s.agent_key}</span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono ${meta.cls}`}>
                        {meta.icon} {meta.label}
                      </span>
                      <span className="text-xs font-semibold v-text">{s.title}</span>
                    </div>
                    <span className="text-[11px] font-mono v-text-muted">
                      {s.duration_ms}ms · {s.tokens} tokens · {s.routed_via}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs font-mono">
                    <div className="p-2 rounded-lg v-elevated">
                      <span className="v-text-muted">Where: </span>
                      <span className="text-emerald-300">{s.target_location || '—'}</span>
                    </div>
                    <div className="p-2 rounded-lg v-elevated">
                      <span className="v-text-muted">Opened: </span>
                      <span className="text-teal-300">{s.opened_resource || '—'}</span>
                    </div>
                  </div>
                  {s.reasoning && <p className="text-xs v-text-sub">{s.reasoning}</p>}
                  <button
                    onClick={() => {
                      setSelectedStepId(s.id);
                      setSubView('topology');
                    }}
                    className="text-[11px] text-emerald-400 hover:underline font-medium"
                  >
                    Inspect live opened content in viewport →
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* VIEW C: Parallel Execution Gantt / Swimlane Timeline */
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl v-surface border v-border">
              <div className="text-[10px] uppercase v-text-muted">Total Steps</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{steps.length}</div>
            </div>
            <div className="p-4 rounded-2xl v-surface border v-border">
              <div className="text-[10px] uppercase v-text-muted">Subagents Spawned</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{nodes.length}</div>
            </div>
            <div className="p-4 rounded-2xl v-surface border v-border">
              <div className="text-[10px] uppercase v-text-muted">Total Execution Time</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{totalRunMs} ms</div>
            </div>
            <div className="p-4 rounded-2xl v-surface border v-border">
              <div className="text-[10px] uppercase v-text-muted">Est. Tokens</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{runDetail.total_tokens || 0}</div>
            </div>
          </div>

          <div className="p-5 rounded-2xl v-surface border v-border space-y-4">
            <h3 className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
              Agent Execution Swimlanes
            </h3>
            {nodes.map((node) => {
              const agentSteps = steps.filter((s) => s.agent_key === node.agent_key);
              const agentMs = agentSteps.reduce((a, s) => a + (s.duration_ms || 100), 0);
              const pct = Math.max(8, Math.round((agentMs / totalRunMs) * 100));
              return (
                <div key={node.agent_key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: node.color }} />
                      <span className="font-semibold v-text">{node.name}</span>
                      <span className="text-[11px] v-text-muted">({agentSteps.length} steps)</span>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-400">{agentMs}ms</span>
                  </div>
                  <div className="h-7 rounded-lg v-elevated p-1 flex items-center gap-1 overflow-hidden">
                    {agentSteps.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setSelectedStepId(s.id);
                          setSubView('topology');
                        }}
                        title={`#${s.step_index} ${s.title} (${s.duration_ms}ms)`}
                        style={{
                          width: `${Math.max(10, Math.round(((s.duration_ms || 100) / Math.max(1, agentMs)) * pct))}%`,
                          backgroundColor: node.color,
                        }}
                        className="h-full rounded px-1.5 text-[10px] font-mono text-emerald-950 font-semibold truncate hover:brightness-110 transition"
                      >
                        #{s.step_index} {s.action_type}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {runDetail.summary && (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs v-text leading-relaxed">
              <strong className="text-emerald-400">Final Orchestrator Summary:</strong> {runDetail.summary}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
