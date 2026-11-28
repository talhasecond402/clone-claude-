import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  Globe,
  ZoomIn,
  ZoomOut,
  Maximize2,
  LayoutGrid,
  Plus,
  Coins,
  Bot,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import { AgentNode, AgentRun, AgentStep, CustomSubagent } from '../types';
import { api } from '../lib/api';
import { CustomAgentModal } from './CustomAgentModal';

interface MultiAgentInspectorProps {
  runs: AgentRun[];
  selectedRunId: string | null;
  setSelectedRunId: (id: string | null) => void;
  workspacePath: string;
  customSubagents: CustomSubagent[];
  onRefreshRuns: () => Promise<void>;
  onOpenFileInCode: (filePath: string) => void;
}

const BUILTIN_ROSTER = [
  { key: 'orchestrator', label: 'Orchestrator', color: '#10b981' },
  { key: 'explorer', label: 'Explorer', color: '#14b8a6' },
  { key: 'browser_agent', label: 'Web Browser', color: '#0ea5e9' },
  { key: 'rea_analyst', label: 'REA Analyst', color: '#22c55e' },
  { key: 'coder', label: 'Coder', color: '#84cc16' },
  { key: 'verifier', label: 'Verifier', color: '#06b6d4' },
  { key: 'reviewer', label: 'Reviewer', color: '#34d399' },
];

const PRESET_MISSIONS = [
  {
    title: 'Full REA + Live Web Browser Audit',
    mission: 'Visit https://rea.tools/ with the Web Browser Agent, inspect /home/user/rea with morluto/rea static analyzer, map Electron/MCP boundaries, write an executive audit report, and verify via terminal.',
    target: '/home/user/rea',
    url: 'https://rea.tools/',
  },
  {
    title: 'FreeLLMAPI Docs + Verdant Self-Audit',
    mission: 'Browse https://github.com/tashfeenahmed/freellmapi with the Web Browser Agent, analyze /home/user/verdant-desktop API & Electron IPC boundaries with REA, and write a summary report.',
    target: '/home/user/verdant-desktop',
    url: 'https://github.com/tashfeenahmed/freellmapi',
  },
  {
    title: 'Workspace Codebase Deep Inspection',
    mission: 'Explore /home/user/workspace, open src/demo-app.js, visit https://rea.tools/, generate a review markdown report, and run shell verification.',
    target: '/home/user/workspace',
    url: 'https://rea.tools/',
  },
];

export const MultiAgentInspector: React.FC<MultiAgentInspectorProps> = ({
  runs,
  selectedRunId,
  setSelectedRunId,
  workspacePath,
  customSubagents,
  onRefreshRuns,
  onOpenFileInCode,
}) => {
  const [mission, setMission] = useState(PRESET_MISSIONS[0].mission);
  const [targetPath, setTargetPath] = useState(PRESET_MISSIONS[0].target);
  const [browseUrl, setBrowseUrl] = useState(PRESET_MISSIONS[0].url);
  const [roster, setRoster] = useState<string[]>(BUILTIN_ROSTER.map((r) => r.key));
  const [selectedCustomKeys, setSelectedCustomKeys] = useState<string[]>([]);
  const [autonomyMode, setAutonomyMode] = useState<'autonomous' | 'ask_destructive'>('autonomous');
  const [launching, setLaunching] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);

  const [runDetail, setRunDetail] = useState<AgentRun | null>(null);
  const [nodes, setNodes] = useState<AgentNode[]>([]);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [followLatest, setFollowLatest] = useState(true);
  const [filterAgent, setFilterAgent] = useState<string>('all');
  const [filterAction, setFilterAction] = useState<string>('all');
  const [stepQuery, setStepQuery] = useState('');
  const [subView, setSubView] = useState<'topology' | 'matrix' | 'feed' | 'timeline'>('topology');
  const [browserTab, setBrowserTab] = useState<'visual' | 'links' | 'text'>('visual');
  const [pendingStep, setPendingStep] = useState<AgentStep | null>(null);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);

  // Interactive Zoomable, Pannable, Draggable Canvas State!
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [nodePositions, setNodePositions] = useState<Record<string, { x: number; y: number }>>({});
  const dragState = useRef<{ kind: 'node' | 'pan' | null; key?: string; startX: number; startY: number; origX: number; origY: number }>({
    kind: null, startX: 0, startY: 0, origX: 0, origY: 0,
  });

  const activeRunId = selectedRunId || runs[0]?.id || null;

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
      setNodePositions({});
      if (d.steps?.length) setSelectedStepId(d.steps[d.steps.length - 1].id);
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
      if (d.totals) {
        setRunDetail((r) => (r ? {
          ...r,
          total_steps: d.totals.totalSteps ?? r.total_steps,
          total_tokens: d.totals.totalTokens ?? r.total_tokens,
          estimated_cost_usd: d.totals.estimatedCostUsd ?? r.estimated_cost_usd,
        } : r));
      }
    });
    es.addEventListener('approval_required', (e: any) => {
      const d = JSON.parse(e.data);
      if (d.step) { upsertStep(d.step); setPendingStep(d.step); }
    });
    es.addEventListener('run_paused', () => setRunDetail((r) => (r ? { ...r, status: 'paused' } : r)));
    es.addEventListener('run_resumed', () => setRunDetail((r) => (r ? { ...r, status: 'running' } : r)));
    es.addEventListener('run_completed', (e: any) => {
      const d = JSON.parse(e.data);
      setRunDetail((r) => (r ? {
        ...r,
        status: d.status || 'completed',
        summary: d.summary || r.summary,
        total_steps: d.totalSteps ?? r.total_steps,
        total_tokens: d.totalTokens ?? r.total_tokens,
        estimated_cost_usd: d.estimatedCostUsd ?? r.estimated_cost_usd,
      } : r));
      setPendingStep(null);
      onRefreshRuns();
    });

    return () => { cancelled = true; es.close(); };
  }, [activeRunId]);

  useEffect(() => {
    if (replayIndex === null) return;
    if (replayIndex >= steps.length) { setReplayIndex(null); return; }
    setSelectedStepId(steps[replayIndex].id);
    const t = setTimeout(() => setReplayIndex((i) => (i !== null ? i + 1 : null)), 850);
    return () => clearTimeout(t);
  }, [replayIndex, steps]);

  const handleLaunch = async (customMission?: string, customTarget?: string, customTitle?: string, customUrl?: string) => {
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
        browseUrl: customUrl ?? browseUrl,
        autonomyMode,
        roster,
        customAgentKeys: selectedCustomKeys,
      });
      await onRefreshRuns();
      setSelectedRunId(run.id);
    } finally {
      setLaunching(false);
    }
  };

  const handleExportTrace = () => {
    const blob = new Blob([JSON.stringify({ run: runDetail, nodes, steps }, null, 2)], { type: 'application/json' });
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

  const selectedStep = steps.find((s) => s.id === selectedStepId) || visibleSteps[visibleSteps.length - 1] || null;

  const actionMeta = (type: string) => {
    switch (type) {
      case 'open_file':
      case 'read_file':
        return { label: 'OPEN FILE', icon: <FileCode2 className="w-3 h-3" />, cls: 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-400 border-emerald-500/35' };
      case 'write_file':
      case 'edit_file':
        return { label: 'WRITE / DIFF', icon: <FileCode2 className="w-3 h-3" />, cls: 'bg-lime-500/18 text-emerald-700 dark:text-lime-400 border-lime-500/35' };
      case 'navigate':
        return { label: 'NAVIGATE', icon: <FolderOpen className="w-3 h-3" />, cls: 'bg-teal-500/18 text-teal-700 dark:text-teal-400 border-teal-500/35' };
      case 'web_fetch':
        return { label: 'WEB BROWSER', icon: <Globe className="w-3 h-3" />, cls: 'bg-sky-500/18 text-sky-700 dark:text-sky-400 border-sky-500/40' };
      case 'run_command':
        return { label: 'TERMINAL', icon: <TerminalSquare className="w-3 h-3" />, cls: 'bg-cyan-500/18 text-sky-700 dark:text-cyan-400 border-cyan-500/35' };
      case 'rea_inspect':
        return { label: 'REA MCP', icon: <Blocks className="w-3 h-3" />, cls: 'bg-green-500/20 text-emerald-700 dark:text-green-400 border-green-500/40' };
      case 'delegate':
        return { label: 'DELEGATE', icon: <GitFork className="w-3 h-3" />, cls: 'bg-emerald-400/15 text-emerald-800 dark:text-emerald-300 border-emerald-400/35' };
      case 'search':
        return { label: 'SEARCH', icon: <Search className="w-3 h-3" />, cls: 'bg-teal-500/18 text-teal-200 border-teal-500/35' };
      default:
        return { label: type.toUpperCase(), icon: <Activity className="w-3 h-3" />, cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25' };
    }
  };

  // Compute default & dragged coordinates for every node on the zoomable SVG canvas
  const orchestratorNode = nodes.find((n) => !n.parent_agent_key) || nodes[0];
  const subagentNodes = nodes.filter((n) => n.agent_key !== orchestratorNode?.agent_key);

  const getNodeCoords = (node: AgentNode, indexIfSub = 0) => {
    if (nodePositions[node.agent_key]) return nodePositions[node.agent_key];
    if (!node.parent_agent_key) return { x: 270, y: 18 };
    const count = Math.max(1, subagentNodes.length);
    const cols = Math.min(count, 4);
    const row = Math.floor(indexIfSub / cols);
    const col = indexIfSub % cols;
    const spacing = Math.min(176, Math.floor(720 / cols));
    const startX = (760 - (cols - 1) * spacing - 146) / 2;
    return { x: startX + col * spacing, y: 126 + row * 94 };
  };

  const handleSvgMouseMove = (e: React.MouseEvent) => {
    const ds = dragState.current;
    if (!ds.kind) return;
    const dx = (e.clientX - ds.startX) / zoom;
    const dy = (e.clientY - ds.startY) / zoom;
    if (ds.kind === 'node' && ds.key) {
      setNodePositions((prev) => ({ ...prev, [ds.key!]: { x: ds.origX + dx, y: ds.origY + dy } }));
    } else if (ds.kind === 'pan') {
      setPan({ x: ds.origX + (e.clientX - ds.startX), y: ds.origY + (e.clientY - ds.startY) });
    }
  };

  const handleSvgMouseUp = () => {
    dragState.current = { kind: null, startX: 0, startY: 0, origX: 0, origY: 0 };
  };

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
        {/* Peek Header: WHO, WHERE, WHAT OPENED */}
        <div className="p-3.5 border-b v-border v-rail space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: nodeColor }} />
              <span className="text-xs font-semibold v-text truncate">Step #{step.step_index} · {step.title}</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 shrink-0">
              {step.duration_ms}ms · {step.tokens} tok
            </span>
          </div>

          <div className="grid grid-cols-1 gap-1 text-[11px] font-mono">
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 truncate">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              <span className="v-text-muted">Where:</span>
              <span className="truncate">{step.target_location || '—'}</span>
            </div>
            <div className="flex items-center gap-1.5 text-teal-700 dark:text-teal-400 truncate">
              <Eye className="w-3.5 h-3.5 shrink-0 text-teal-400" />
              <span className="v-text-muted">Opened:</span>
              <span className="truncate">{step.opened_resource || '—'}</span>
              {out.path && (
                <button
                  onClick={() => onOpenFileInCode(out.path)}
                  className="ml-auto text-[10px] px-2 py-0.5 rounded bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-800 dark:text-emerald-300 shrink-0"
                >
                  Open in Code →
                </button>
              )}
            </div>
          </div>

          {step.reasoning && (
            <p className="text-[11px] v-text-sub italic border-l-2 border-emerald-500/50 pl-2">“{step.reasoning}”</p>
          )}
        </div>

        {/* Dynamic Live Content Renderer */}
        <div className="flex-1 overflow-auto bg-[#1e1e1c] font-mono text-xs">
          {/* LIVE MINI-BROWSER RENDERER (UPGRADE 2!) */}
          {out.kind === 'browser' ? (
            <div className="h-full flex flex-col">
              {/* Browser URL Chrome */}
              <div className="px-3 py-2 bg-[#262624] border-b border-white/10 flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-400/70" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400/70" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                </div>
                <div className="flex-1 px-2.5 py-1 rounded-md bg-[#1a1a18] border border-white/15 text-[11px] text-sky-700 dark:text-sky-400 flex items-center gap-1.5 truncate">
                  <Globe className="w-3 h-3 shrink-0 text-emerald-400" />
                  <span className="truncate">{out.finalUrl || out.url}</span>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px]">
                  HTTP {out.status} · {out.latencyMs}ms
                </span>
                <a
                  href={out.finalUrl || out.url}
                  target="_blank"
                  rel="noreferrer"
                  className="p-1 rounded hover:bg-emerald-500/15 text-emerald-400"
                  title="Open in new tab"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* Browser View Sub-Tabs */}
              <div className="px-3 py-1.5 bg-[#222220] border-b border-white/10 flex items-center justify-between text-[11px] shrink-0">
                <span className="text-emerald-800 dark:text-emerald-300 truncate font-sans font-medium">{out.title}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {(['visual', 'links', 'text'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setBrowserTab(t)}
                      className={`px-2 py-0.5 rounded capitalize text-[10px] ${
                        browserTab === t ? 'bg-sky-600 text-white' : 'text-emerald-400/70 hover:text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {t === 'links' ? `Links (${(out.links || []).length})` : t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-auto">
                {browserTab === 'visual' && (
                  <iframe
                    title={out.title || 'Web Preview'}
                    sandbox=""
                    srcDoc={out.htmlSnapshot || ''}
                    className="w-full h-full border-0 bg-white"
                  />
                )}
                {browserTab === 'links' && (
                  <div className="p-3 space-y-1.5 text-[11px]">
                    {(out.links || []).map((l: any, i: number) => (
                      <div key={i} className="p-2 rounded-lg bg-[#252522] border border-white/10 flex items-center justify-between gap-2">
                        <span className="text-emerald-800 dark:text-emerald-300 font-sans truncate">{l.text}</span>
                        <span className="text-sky-700 dark:text-sky-400 truncate max-w-[55%]">{l.href}</span>
                      </div>
                    ))}
                  </div>
                )}
                {browserTab === 'text' && (
                  <div className="p-3.5 space-y-3 text-[11px]">
                    {out.headings?.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-emerald-400 font-semibold">Headings Outline</div>
                        {out.headings.map((h: any, i: number) => (
                          <div key={i} className="text-emerald-800 dark:text-emerald-300/90" style={{ paddingLeft: `${(h.level - 1) * 10}px` }}>
                            H{h.level}: {h.text}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="text-zinc-100/85 whitespace-pre-wrap font-sans leading-relaxed border-t border-white/10 pt-2">
                      {out.textExcerpt}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-3.5">
              {out.kind === 'file' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-emerald-400 border-b border-white/10 pb-1.5">
                    <span>📄 {out.path} (Lines {out.startLine}–{out.endLine})</span>
                    {out.sha256 && <span className="text-emerald-700 dark:text-emerald-400/80">sha256:{out.sha256.slice(0, 14)}</span>}
                  </div>
                  <pre className="text-[11px] leading-5 text-zinc-100/90 whitespace-pre overflow-x-auto">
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
                  <div className="text-[11px] text-emerald-700 dark:text-lime-400 border-b border-white/10 pb-1.5">
                    ✏️ Unified Diff · {out.path} (+{out.added} / -{out.removed} lines · {out.bytes} bytes)
                  </div>
                  <pre className="text-[11px] leading-5 whitespace-pre overflow-x-auto">
                    {(out.diff || '').split('\n').map((line: string, i: number) => (
                      <div key={i} className={line.startsWith('+') ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-400 px-1.5' : line.startsWith('-') ? 'bg-red-500/18 text-red-300 px-1.5' : 'text-zinc-400 px-1.5'}>
                        {line}
                      </div>
                    ))}
                  </pre>
                </div>
              )}

              {out.kind === 'terminal' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-sky-700 dark:text-cyan-400 border-b border-white/10 pb-1.5">
                    <span>$ {out.command}</span>
                    <span className={out.exitCode === 0 ? 'text-emerald-400' : 'text-red-400'}>exit {out.exitCode} ({out.durationMs}ms)</span>
                  </div>
                  <pre className="text-[11px] text-zinc-100/90 whitespace-pre-wrap">{out.stdout}</pre>
                  {out.stderr && <pre className="text-[11px] text-red-300 whitespace-pre-wrap">{out.stderr}</pre>}
                </div>
              )}

              {out.kind === 'rea' && (
                <div className="space-y-3 text-[11px]">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2 rounded-lg bg-[#2a2a27] border border-emerald-500/25">
                      <div className="text-emerald-500/70 text-[10px]">FILES SCANNED</div>
                      <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">{out.summary?.filesScanned}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[#2a2a27] border border-emerald-500/25">
                      <div className="text-emerald-500/70 text-[10px]">BOUNDARIES</div>
                      <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">{out.summary?.boundariesDetected}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[#2a2a27] border border-emerald-500/25">
                      <div className="text-emerald-500/70 text-[10px]">ENDPOINTS</div>
                      <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">{out.summary?.endpointsDiscovered}</div>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {(out.boundaries || []).map((b: any, i: number) => (
                      <div key={i} className="p-1.5 rounded bg-[#252522] border border-white/10">
                        <span className="text-emerald-700 dark:text-emerald-400">{b.file}:{b.line}</span>{' '}
                        <span className="px-1 rounded bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[10px]">{b.kind}</span>
                        <div className="text-zinc-100/70 truncate mt-0.5">{b.snippet}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {out.kind === 'directory' && (
                <div className="space-y-1.5 text-[11px]">
                  <div className="text-teal-700 dark:text-teal-400 mb-2">📁 Directory Listing: {out.path}</div>
                  {(out.entries || []).map((e: any, i: number) => (
                    <div key={i} className="flex items-center justify-between py-1 px-2 rounded bg-[#252522]">
                      <span className="text-emerald-800 dark:text-emerald-300">{e.type === 'directory' ? '📁' : '📄'} {e.name}</span>
                      <span className="text-emerald-500/60">{e.size ? `${e.size} B` : 'dir'}</span>
                    </div>
                  ))}
                </div>
              )}

              {out.kind === 'search' && (
                <div className="space-y-1.5 text-[11px]">
                  <div className="text-teal-700 dark:text-teal-400 mb-2">🔍 Grep "{out.query}" ({out.count} matches)</div>
                  {(out.matches || []).map((m: any, i: number) => (
                    <div key={i} className="p-1.5 rounded bg-[#252522] border border-white/10">
                      <div className="text-emerald-700 dark:text-emerald-400">{m.relativePath}:{m.line}</div>
                      <div className="text-zinc-100/75 truncate">{m.preview}</div>
                    </div>
                  ))}
                </div>
              )}

              {!['file', 'diff', 'terminal', 'rea', 'directory', 'search'].includes(out.kind) && (
                <pre className="text-[11px] text-emerald-800 dark:text-emerald-300/90 whitespace-pre-wrap">{JSON.stringify(out, null, 2)}</pre>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const totalRunMs = Math.max(1, steps.reduce((a, s) => a + (s.duration_ms || 100), 0));
  const totalTokens = runDetail?.total_tokens || steps.reduce((a, s) => a + (s.tokens || 0), 0);
  const estCost = Number(runDetail?.estimated_cost_usd || 0);

  return (
    <div className="flex-1 flex flex-col h-full v-canvas overflow-hidden">
      {/* Top Mission Control Header */}
      <header className="px-5 py-2.5 border-b v-border v-rail space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/18 text-emerald-400 flex items-center justify-center ring-1 ring-emerald-500/40">
              <Network className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold v-text flex items-center gap-2">
                Multi-Agent Mission Control
                {runDetail?.status === 'running' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px] font-mono animate-pulse">
                    ● LIVE STREAMING
                  </span>
                )}
              </h1>
              <p className="text-[11px] v-text-muted">
                Draggable canvas, live Web Browser Preview subagent, Side-by-Side Matrix, Custom Subagents & Cost Telemetry
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={activeRunId || ''}
              onChange={(e) => setSelectedRunId(e.target.value || null)}
              className="text-xs px-2.5 py-1.5 rounded-lg v-surface border v-border v-text outline-none max-w-[230px]"
            >
              {runs.length === 0 && <option value="">No runs yet</option>}
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  [{r.status.toUpperCase()}] {r.title} ({r.total_steps})
                </option>
              ))}
            </select>

            {runDetail?.status === 'running' && (
              <button onClick={() => api.pauseRun(runDetail.id)} className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/35 text-xs font-medium flex items-center gap-1">
                <Pause className="w-3.5 h-3.5" /> Pause
              </button>
            )}
            {runDetail?.status === 'paused' && (
              <button onClick={() => api.resumeRun(runDetail.id)} className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium flex items-center gap-1">
                <Play className="w-3.5 h-3.5" /> Resume
              </button>
            )}
            {steps.length > 0 && (
              <>
                <button
                  onClick={() => { setFollowLatest(false); setReplayIndex(0); }}
                  className="px-2.5 py-1.5 rounded-lg v-surface border v-border hover:border-emerald-500/40 text-xs v-text-sub flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-400" /> Replay
                </button>
                <button
                  onClick={handleExportTrace}
                  className="px-2.5 py-1.5 rounded-lg v-surface border v-border hover:border-emerald-500/40 text-xs v-text-sub flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" /> Export
                </button>
              </>
            )}
          </div>
        </div>

        {/* Mission Launcher + Live Browser URL Input */}
        <div className="flex items-center gap-2 flex-wrap">
          <input
            value={mission}
            onChange={(e) => setMission(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleLaunch()}
            placeholder="Describe a mission for the Multi-Agent Swarm..."
            className="flex-1 min-w-[220px] px-3 py-1.5 rounded-xl v-surface border v-border focus:border-emerald-500 text-xs v-text outline-none"
          />
          <div className="relative flex items-center">
            <Globe className="w-3.5 h-3.5 text-sky-400 absolute left-2.5" />
            <input
              value={browseUrl}
              onChange={(e) => setBrowseUrl(e.target.value)}
              placeholder="https://rea.tools/"
              title="Target URL for Web Browser Subagent"
              className="w-48 pl-8 pr-2.5 py-1.5 rounded-xl v-surface border v-border focus:border-sky-400 text-xs font-mono text-sky-700 dark:text-sky-400 outline-none"
            />
          </div>
          <select
            value={targetPath}
            onChange={(e) => setTargetPath(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl v-surface border v-border text-xs font-mono text-emerald-400 outline-none"
          >
            <option value="/home/user/rea">/home/user/rea</option>
            <option value="/home/user/workspace">/home/user/workspace</option>
            <option value="/home/user/verdant-desktop">/home/user/verdant-desktop</option>
          </select>
          <select
            value={autonomyMode}
            onChange={(e) => setAutonomyMode(e.target.value as any)}
            className="px-2 py-1.5 rounded-xl v-surface border v-border text-xs v-text-sub outline-none"
          >
            <option value="autonomous">Autonomous</option>
            <option value="ask_destructive">Ask Writes</option>
          </select>
          <button
            onClick={() => handleLaunch()}
            disabled={launching}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" /> {launching ? 'Spawning...' : 'Launch Swarm'}
          </button>
        </div>

        {/* Roster Chips + Custom Subagent Builder + View Switcher */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            {BUILTIN_ROSTER.map((r) => {
              const on = roster.includes(r.key);
              return (
                <button
                  key={r.key}
                  onClick={() => {
                    if (r.key === 'orchestrator') return;
                    setRoster((prev) => (prev.includes(r.key) ? prev.filter((x) => x !== r.key) : [...prev, r.key]));
                  }}
                  className={`px-2 py-0.5 rounded-full text-[10.5px] border flex items-center gap-1 transition ${
                    on ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-400' : 'v-surface v-border v-text-muted opacity-55'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: r.color }} />
                  {r.label}
                </button>
              );
            })}

            {customSubagents.map((ca) => {
              const on = selectedCustomKeys.includes(ca.agent_key);
              return (
                <span
                  key={ca.id}
                  onClick={() =>
                    setSelectedCustomKeys((prev) =>
                      prev.includes(ca.agent_key) ? prev.filter((k) => k !== ca.agent_key) : [...prev, ca.agent_key],
                    )
                  }
                  className={`cursor-pointer px-2 py-0.5 rounded-full text-[10.5px] border inline-flex items-center gap-1 transition ${
                    on ? 'bg-purple-500/20 border-purple-400/50 text-purple-200' : 'v-surface v-border v-text-sub'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: ca.color }} />
                  {ca.name}
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await api.deleteCustomSubagent(ca.id);
                      setSelectedCustomKeys((p) => p.filter((k) => k !== ca.agent_key));
                      await onRefreshRuns();
                    }}
                    className="ml-0.5 hover:text-red-400"
                    title="Delete custom subagent"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </span>
              );
            })}

            <button
              onClick={() => setBuilderOpen(true)}
              className="px-2 py-0.5 rounded-full text-[10.5px] border border-dashed border-emerald-500/50 text-emerald-400 hover:bg-emerald-500/15 flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Build Subagent
            </button>
          </div>

          <div className="flex items-center p-0.5 rounded-lg v-surface border v-border text-[11px]">
            {([
              ['topology', 'Canvas & Peek', <Network className="w-3.5 h-3.5" />],
              ['matrix', 'Split Matrix', <LayoutGrid className="w-3.5 h-3.5" />],
              ['feed', `Steps (${steps.length})`, <ListTree className="w-3.5 h-3.5" />],
              ['timeline', 'Gantt', <BarChart3 className="w-3.5 h-3.5" />],
            ] as const).map(([id, label, icon]) => (
              <button
                key={id}
                onClick={() => setSubView(id)}
                className={`px-2 py-1 rounded-md font-medium flex items-center gap-1 ${
                  subView === id ? 'bg-emerald-600 text-white' : 'v-text-sub hover:text-emerald-400'
                }`}
              >
                {icon} {label}
              </button>
            ))}
          </div>
        </div>

        {/* LIVE TOKEN & COST TELEMETRY HUD */}
        {runDetail && (
          <div className="flex items-center gap-3 flex-wrap pt-0.5 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded-md v-surface border v-border text-emerald-700 dark:text-emerald-400">
              Agents: <strong>{nodes.length}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-md v-surface border v-border text-emerald-700 dark:text-emerald-400">
              Steps: <strong>{steps.length}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-md v-surface border v-border text-teal-700 dark:text-teal-400">
              Tokens: <strong>{totalTokens.toLocaleString()}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
              <Coins className="w-3 h-3" />
              {estCost === 0 ? '$0.0000 (FREE)' : `$${estCost.toFixed(5)} USD`}
            </span>
            <span className="px-2 py-0.5 rounded-md v-surface border v-border v-text-muted">
              Elapsed: {totalRunMs}ms
            </span>
            {runDetail.routed_via && (
              <span className="ml-auto text-[10.5px] text-emerald-400/90 truncate max-w-[260px]">
                Route: {runDetail.routed_via}
              </span>
            )}
          </div>
        )}
      </header>

      {/* Human-in-the-Loop Approval Banner */}
      {pendingStep && (
        <div className="px-5 py-2.5 bg-amber-500/12 border-b border-amber-500/40 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 text-xs">
            <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="font-semibold text-amber-300">Subagent `{pendingStep.agent_key}` asks permission:</span>
            <span className="v-text">{pendingStep.title}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => api.approveStep(pendingStep.id, true, false)} className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Approve
            </button>
            <button onClick={() => api.approveStep(pendingStep.id, true, true)} className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40 text-xs">
              Approve All
            </button>
            <button onClick={() => api.approveStep(pendingStep.id, false, false)} className="px-3 py-1 rounded-lg bg-red-500/15 text-red-300 border border-red-500/35 text-xs flex items-center gap-1">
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
            <h2 className="font-serif text-2xl font-medium v-text">Launch Multi-Agent Swarm</h2>
            <p className="text-xs v-text-sub">
              Watch Orchestrator, Explorer, Web Browser Preview Agent, REA Analyst, Coder, Verifier & Custom Subagents work live with draggable canvas, split panes, and full cost/token telemetry.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 max-w-4xl w-full">
            {PRESET_MISSIONS.map((p) => (
              <button
                key={p.title}
                onClick={() => {
                  setMission(p.mission);
                  setTargetPath(p.target);
                  setBrowseUrl(p.url);
                  handleLaunch(p.mission, p.target, p.title, p.url);
                }}
                className="text-left p-4 rounded-2xl v-surface border v-border hover:border-emerald-500/60 transition space-y-1.5"
              >
                <div className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> {p.title}
                </div>
                <p className="text-[11px] v-text-sub line-clamp-3">{p.mission}</p>
                <div className="text-[10px] font-mono text-sky-400 pt-1 truncate">🌐 {p.url}</div>
              </button>
            ))}
          </div>
        </div>
      ) : subView === 'topology' ? (
        /* VIEW A: Zoomable Draggable Canvas + Live Step Stream + Live Browser/Code/Diff Peek */
        <div className="flex-1 flex overflow-hidden">
          <div className="w-[55%] flex flex-col border-r v-border overflow-hidden">
            {/* Zoomable, Pannable, Draggable SVG Topology Canvas */}
            <div
              className="h-[295px] border-b v-border v-rail relative overflow-hidden shrink-0 select-none"
              onWheel={(e) => {
                e.preventDefault();
                setZoom((z) => Math.min(2, Math.max(0.55, Number((z - e.deltaY * 0.0008).toFixed(2)))));
              }}
            >
              <div className="absolute top-2 left-3 z-10 flex items-center gap-2 text-[10.5px] font-mono text-emerald-400/90 pointer-events-none">
                <span>DRAGGABLE CANVAS ({Math.round(zoom * 100)}%)</span>
                <span className="text-emerald-500/55">· Drag nodes or pan</span>
              </div>

              <div className="absolute top-2 right-2.5 z-10 flex items-center gap-1">
                <button onClick={() => setZoom((z) => Math.min(2, +(z + 0.15).toFixed(2)))} title="Zoom In" className="p-1 rounded v-surface border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20">
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.15).toFixed(2)))} title="Zoom Out" className="p-1 rounded v-surface border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20">
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); setNodePositions({}); setFilterAgent('all'); }}
                  title="Reset Layout & Zoom"
                  className="p-1 rounded v-surface border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <svg
                viewBox="0 0 760 310"
                className="w-full h-full cursor-grab active:cursor-grabbing"
                onMouseDown={(e) => {
                  if ((e.target as HTMLElement).tagName === 'svg' || (e.target as HTMLElement).dataset.bg === '1') {
                    dragState.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
                  }
                }}
                onMouseMove={handleSvgMouseMove}
                onMouseUp={handleSvgMouseUp}
                onMouseLeave={handleSvgMouseUp}
              >
                <defs>
                  <pattern id="emeraldGrid" width="28" height="28" patternUnits="userSpaceOnUse">
                    <path d="M 28 0 L 0 0 0 28" fill="none" stroke="currentColor" strokeOpacity="0.08" strokeWidth="0.8" />
                  </pattern>
                </defs>
                <rect data-bg="1" width="100%" height="100%" fill="url(#emeraldGrid)" />

                <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                  {/* Dynamic Bezier Handoff Edges */}
                  {orchestratorNode &&
                    subagentNodes.map((sub, i) => {
                      const p1 = getNodeCoords(orchestratorNode);
                      const p2 = getNodeCoords(sub, i);
                      const x1 = p1.x + 110;
                      const y1 = p1.y + 52;
                      const x2 = p2.x + 73;
                      const y2 = p2.y;
                      const midY = (y1 + y2) / 2;
                      const active = sub.status === 'running' || sub.status === 'waiting';
                      return (
                        <g key={`edge-${sub.agent_key}`}>
                          <path
                            d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                            fill="none"
                            stroke={active ? sub.color : 'var(--border-strong)'}
                            strokeWidth={active ? 2.4 : 1.5}
                            className={active ? 'agent-edge-active' : ''}
                          />
                          <circle cx={x2} cy={y2} r="3.5" fill={active ? sub.color : 'var(--border-strong)'} />
                        </g>
                      );
                    })}

                  {/* Draggable Orchestrator Node */}
                  {orchestratorNode && (() => {
                    const pos = getNodeCoords(orchestratorNode);
                    const focused = filterAgent === orchestratorNode.agent_key;
                    return (
                      <g
                        transform={`translate(${pos.x}, ${pos.y})`}
                        className="cursor-move"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          dragState.current = { kind: 'node', key: orchestratorNode.agent_key, startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
                        }}
                        onClick={() => setFilterAgent(focused ? 'all' : orchestratorNode.agent_key)}
                      >
                        <rect width="220" height="52" rx="12" fill="var(--bg-surface)" stroke={focused ? '#6ee7b7' : '#10b981'} strokeWidth={focused ? 2.6 : 1.7} />
                        <circle cx="16" cy="18" r="4.5" fill="#34d399" />
                        <text x="28" y="21" fill="var(--text-primary)" fontSize="11.5" fontWeight="600">{orchestratorNode.name}</text>
                        <text x="14" y="39" fill="#059669" fontSize="9.2" fontFamily="monospace">{(orchestratorNode.current_action || 'Coordinating').slice(0, 32)}</text>
                      </g>
                    );
                  })()}

                  {/* Draggable Subagent Nodes */}
                  {subagentNodes.map((sub, i) => {
                    const pos = getNodeCoords(sub, i);
                    const isRunning = sub.status === 'running' || sub.status === 'waiting';
                    const isFocused = filterAgent === sub.agent_key;
                    const countSteps = steps.filter((s) => s.agent_key === sub.agent_key).length;

                    return (
                      <g
                        key={sub.agent_key}
                        transform={`translate(${pos.x}, ${pos.y})`}
                        className="cursor-move"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          dragState.current = { kind: 'node', key: sub.agent_key, startX: e.clientX, startY: e.clientY, origX: pos.x, origY: pos.y };
                        }}
                        onClick={() => setFilterAgent(isFocused ? 'all' : sub.agent_key)}
                      >
                        {isRunning && (
                          <rect x="-4" y="-4" width="154" height="76" rx="14" fill="none" stroke={sub.color} strokeWidth="1.6" opacity="0.6" />
                        )}
                        <rect width="146" height="68" rx="11" fill="var(--bg-surface)" stroke={isFocused ? '#059669' : isRunning ? sub.color : 'var(--border-strong)'} strokeWidth={isFocused || isRunning ? 2.2 : 1.3} />
                        <circle cx="13" cy="17" r="4" fill={sub.color} />
                        <text x="23" y="20" fill="var(--text-primary)" fontSize="10.5" fontWeight="600">{sub.name.slice(0, 17)}</text>
                        <text x="10" y="36" fill="var(--text-muted)" fontSize="8.5" fontFamily="monospace">{(sub.current_action || sub.role).slice(0, 21)}</text>
                        <text x="10" y="53" fill={sub.color} fontSize="8" fontFamily="monospace">{sub.status.toUpperCase()} · {countSteps} steps</text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>

            {/* Live Step Waterfall */}
            <div className="px-3.5 py-2 border-b v-border v-rail flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-semibold text-emerald-400">
                Live Step Stream ({visibleSteps.length}) {filterAgent !== 'all' ? `· ${filterAgent}` : ''}
              </span>
              <label className="flex items-center gap-1.5 text-[11px] v-text-sub cursor-pointer">
                <input type="checkbox" checked={followLatest} onChange={(e) => setFollowLatest(e.target.checked)} className="accent-emerald-500" />
                Auto-follow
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
                    onClick={() => { setFollowLatest(false); setSelectedStepId(s.id); }}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      selected ? 'bg-emerald-500/15 border-emerald-500/60 shadow-sm' : 'v-surface v-border hover:border-emerald-500/35'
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
                        {s.status === 'completed' ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : s.status === 'error' ? <AlertTriangle className="w-3 h-3 text-red-400" /> : <Clock className="w-3 h-3 text-amber-400 animate-spin" />}
                        {s.duration_ms}ms
                      </span>
                    </div>
                    <div className="text-xs font-medium v-text mt-1">{s.title}</div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[10.5px] font-mono">
                      {s.target_location && <span className="text-emerald-400/90 truncate max-w-full">📍 {s.target_location}</span>}
                      {s.opened_resource && <span className="text-teal-700 dark:text-teal-400/85 truncate max-w-full">📂 {s.opened_resource}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right 45%: Live "What's Opening Now" Peek Viewport (including Mini-Browser!) */}
          <div className="w-[45%] flex flex-col overflow-hidden">
            <div className="px-3.5 py-2 border-b v-border v-rail flex items-center justify-between text-[11px] shrink-0">
              <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> Live "What's Opening Now" Viewport
              </span>
              {selectedStep?.routed_via && (
                <span className="font-mono text-[10px] v-text-muted truncate max-w-[200px]">{selectedStep.routed_via}</span>
              )}
            </div>
            <div className="flex-1 overflow-hidden">{renderPeekViewport(selectedStep)}</div>
          </div>
        </div>
      ) : subView === 'matrix' ? (
        /* VIEW B (NEW UPGRADE 3!): Side-by-Side Multi-Subagent Split Panes ("Live Matrix") */
        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {nodes.map((node) => {
              const agentSteps = steps.filter((s) => s.agent_key === node.agent_key);
              const latest = agentSteps[agentSteps.length - 1];
              return (
                <div key={node.agent_key} className="rounded-2xl v-surface border v-border flex flex-col overflow-hidden h-[340px]">
                  <div className="px-3.5 py-2.5 border-b v-border v-rail flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: node.color }} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold v-text truncate">{node.name}</div>
                        <div className="text-[10px] v-text-muted truncate">{node.role}</div>
                      </div>
                    </div>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded uppercase ${node.status === 'running' ? 'bg-amber-500/20 text-amber-300 animate-pulse' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'}`}>
                      {node.status}
                    </span>
                  </div>

                  {/* Live Target & Opened Bar */}
                  <div className="px-3 py-1.5 bg-[#1e1e1c] border-b border-white/10 text-[10.5px] font-mono space-y-0.5 shrink-0">
                    <div className="text-emerald-400 truncate">📍 {latest?.target_location || node.current_target || 'Idle'}</div>
                    <div className="text-teal-700 dark:text-teal-400/80 truncate">📂 {latest?.opened_resource || node.current_action || 'Waiting'}</div>
                  </div>

                  {/* Mini Step Log inside Subagent Pane */}
                  <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 bg-[#1e1e1c]">
                    {agentSteps.map((s) => {
                      const meta = actionMeta(s.action_type);
                      return (
                        <button
                          key={s.id}
                          onClick={() => {
                            setSelectedStepId(s.id);
                            setSubView('topology');
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#282825] hover:bg-emerald-500/15 border border-white/10 transition space-y-1"
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${meta.cls}`}>
                              {meta.icon} #{s.step_index} {meta.label}
                            </span>
                            <span className="text-emerald-500/70">{s.duration_ms}ms</span>
                          </div>
                          <div className="text-[11px] text-zinc-100 truncate">{s.title}</div>
                          {s.output_data?.kind === 'browser' && (
                            <div className="text-[10px] text-sky-700 dark:text-sky-400 font-mono truncate">
                              🌐 HTTP {s.output_data.status} · {s.output_data.links?.length || 0} links · Click for visual preview
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : subView === 'feed' ? (
        /* VIEW C: Full Filterable Audit Log */
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="px-5 py-2.5 border-b v-border flex items-center gap-2.5 flex-wrap">
            <input
              value={stepQuery}
              onChange={(e) => setStepQuery(e.target.value)}
              placeholder="Search steps, URLs, file paths, commands..."
              className="w-72 px-3 py-1.5 rounded-lg v-surface border v-border text-xs v-text outline-none"
            />
            <select value={filterAgent} onChange={(e) => setFilterAgent(e.target.value)} className="px-2.5 py-1.5 rounded-lg v-surface border v-border text-xs v-text outline-none">
              <option value="all">All Agents</option>
              {nodes.map((n) => <option key={n.agent_key} value={n.agent_key}>{n.name}</option>)}
            </select>
            <select value={filterAction} onChange={(e) => setFilterAction(e.target.value)} className="px-2.5 py-1.5 rounded-lg v-surface border v-border text-xs v-text outline-none">
              <option value="all">All Action Types</option>
              {['plan', 'delegate', 'navigate', 'web_fetch', 'open_file', 'write_file', 'search', 'rea_inspect', 'run_command', 'think', 'complete'].map((a) => (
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
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">{s.agent_key}</span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono ${meta.cls}`}>{meta.icon} {meta.label}</span>
                      <span className="text-xs font-semibold v-text">{s.title}</span>
                    </div>
                    <span className="text-[11px] font-mono v-text-muted">{s.duration_ms}ms · {s.tokens} tokens</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs font-mono">
                    <div className="p-2 rounded-lg v-elevated"><span className="v-text-muted">Where: </span><span className="text-emerald-700 dark:text-emerald-400">{s.target_location || '—'}</span></div>
                    <div className="p-2 rounded-lg v-elevated"><span className="v-text-muted">Opened: </span><span className="text-teal-700 dark:text-teal-400">{s.opened_resource || '—'}</span></div>
                  </div>
                  {s.reasoning && <p className="text-xs v-text-sub">{s.reasoning}</p>}
                  <button onClick={() => { setSelectedStepId(s.id); setSubView('topology'); }} className="text-[11px] text-emerald-400 hover:underline font-medium">
                    Inspect live opened resource in viewport →
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* VIEW D: Parallel Gantt Swimlane Timeline */
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl v-surface border v-border">
              <div className="text-[10px] uppercase v-text-muted">Total Steps</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{steps.length}</div>
            </div>
            <div className="p-4 rounded-2xl v-surface border v-border">
              <div className="text-[10px] uppercase v-text-muted">Agents Spawned</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{nodes.length}</div>
            </div>
            <div className="p-4 rounded-2xl v-surface border v-border">
              <div className="text-[10px] uppercase v-text-muted">Total Tokens</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{totalTokens.toLocaleString()}</div>
            </div>
            <div className="p-4 rounded-2xl v-surface border v-border">
              <div className="text-[10px] uppercase v-text-muted">Estimated Cost</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">{estCost === 0 ? '$0.00' : `$${estCost.toFixed(4)}`}</div>
            </div>
          </div>

          <div className="p-5 rounded-2xl v-surface border v-border space-y-4">
            <h3 className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">Agent Execution Swimlanes</h3>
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
                        onClick={() => { setSelectedStepId(s.id); setSubView('topology'); }}
                        title={`#${s.step_index} ${s.title} (${s.duration_ms}ms)`}
                        style={{ width: `${Math.max(10, Math.round(((s.duration_ms || 100) / Math.max(1, agentMs)) * pct))}%`, backgroundColor: node.color }}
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

      <CustomAgentModal open={builderOpen} onClose={() => setBuilderOpen(false)} onCreated={onRefreshRuns} />
    </div>
  );
};
