import React, { useState } from 'react';
import {
  FolderKanban,
  Brain,
  Blocks,
  Sparkles,
  Plus,
  Trash2,
  Play,
  CheckCircle2,
  Power,
  Search,
  ExternalLink,
} from 'lucide-react';
import { AppMode, Artifact, McpServer, Memory, Project } from '../types';
import { api } from '../lib/api';

interface ManagementPanelProps {
  mode: AppMode;
  projects: Project[];
  memories: Memory[];
  mcpServers: McpServer[];
  artifacts: Artifact[];
  reaDoctorInfo: any;
  onRefresh: () => Promise<void>;
  onOpenArtifact: (a: Artifact) => void;
  onSelectWorkspace: (path: string) => void;
}

export const ManagementPanel: React.FC<ManagementPanelProps> = ({
  mode,
  projects,
  memories,
  mcpServers,
  artifacts,
  reaDoctorInfo,
  onRefresh,
  onOpenArtifact,
  onSelectWorkspace,
}) => {
  // Projects state
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projPrompt, setProjPrompt] = useState('');
  const [projPath, setProjPath] = useState('/home/user/workspace');

  // Memories state
  const [memCat, setMemCat] = useState('preferences');
  const [memText, setMemText] = useState('');

  // MCP / REA state
  const [reaTarget, setReaTarget] = useState('/home/user/rea');
  const [reaRunning, setReaRunning] = useState(false);
  const [reaReport, setReaReport] = useState<any>(null);
  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');

  if (mode === 'projects') {
    return (
      <div className="flex-1 overflow-y-auto p-6 v-canvas">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-medium v-text">Claude Projects & Knowledge</h1>
              <p className="text-xs v-text-sub">Group chats with dedicated custom system prompts, workspace bindings, and pinned context — synced to Supabase.</p>
            </div>
          </div>

          {/* Create Project Card */}
          <div className="p-4 rounded-2xl v-surface border v-border grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="Project name..."
              className="px-3 py-2 rounded-xl v-canvas border v-border text-xs v-text outline-none focus:border-emerald-500"
            />
            <input
              value={projPath}
              onChange={(e) => setProjPath(e.target.value)}
              placeholder="Workspace path (/home/user/workspace)"
              className="px-3 py-2 rounded-xl v-canvas border v-border text-xs font-mono v-text outline-none focus:border-emerald-500"
            />
            <input
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              placeholder="Short description..."
              className="md:col-span-2 px-3 py-2 rounded-xl v-canvas border v-border text-xs v-text outline-none focus:border-emerald-500"
            />
            <textarea
              value={projPrompt}
              onChange={(e) => setProjPrompt(e.target.value)}
              rows={2}
              placeholder="Custom Project System Instructions..."
              className="md:col-span-2 px-3 py-2 rounded-xl v-canvas border v-border text-xs v-text outline-none focus:border-emerald-500 resize-none"
            />
            <div className="md:col-span-2 flex justify-end">
              <button
                onClick={async () => {
                  if (!projName.trim()) return;
                  await api.createProject({ name: projName, description: projDesc, system_prompt: projPrompt, workspace_path: projPath });
                  setProjName('');
                  setProjDesc('');
                  setProjPrompt('');
                  await onRefresh();
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Create Project
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {projects.map((p) => (
              <div key={p.id} className="p-4 rounded-2xl v-surface border v-border space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold v-text flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color || '#10b981' }} />
                      {p.name}
                    </h3>
                    <p className="text-xs v-text-sub mt-0.5">{p.description}</p>
                  </div>
                  <button
                    onClick={async () => {
                      await api.deleteProject(p.id);
                      await onRefresh();
                    }}
                    className="p-1.5 rounded-lg v-text-muted hover:bg-red-500/15 hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {p.system_prompt && (
                  <p className="text-[11px] v-text-muted v-rail p-2.5 rounded-xl border v-border line-clamp-3">
                    {p.system_prompt}
                  </p>
                )}
                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="font-mono text-emerald-400">{p.workspace_path}</span>
                  <button
                    onClick={() => onSelectWorkspace(p.workspace_path)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/25 font-medium"
                  >
                    Mount in Code/Cowork →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'memory') {
    return (
      <div className="flex-1 overflow-y-auto p-6 v-canvas">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-medium v-text">Claude Persistent Memory</h1>
              <p className="text-xs v-text-sub">Long-term facts and preferences automatically injected into Chat & Agent runs, stored in Supabase.</p>
            </div>
          </div>

          <div className="p-4 rounded-2xl v-surface border v-border flex gap-2.5 flex-wrap">
            <select
              value={memCat}
              onChange={(e) => setMemCat(e.target.value)}
              className="px-3 py-2 rounded-xl v-canvas border v-border text-xs v-text outline-none"
            >
              <option value="preferences">preferences</option>
              <option value="gateway">gateway</option>
              <option value="tools">tools</option>
              <option value="workflow">workflow</option>
              <option value="general">general</option>
            </select>
            <input
              value={memText}
              onChange={(e) => setMemText(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key === 'Enter' && memText.trim()) {
                  await api.createMemory({ category: memCat, content: memText.trim() });
                  setMemText('');
                  await onRefresh();
                }
              }}
              placeholder="Add a persistent memory (e.g., Always format API endpoints in TypeScript)..."
              className="flex-1 min-w-[240px] px-3 py-2 rounded-xl v-canvas border v-border text-xs v-text outline-none focus:border-emerald-500"
            />
            <button
              disabled={!memText.trim()}
              onClick={async () => {
                if (!memText.trim()) return;
                await api.createMemory({ category: memCat, content: memText.trim() });
                setMemText('');
                await onRefresh();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
            >
              <Plus className="w-3.5 h-3.5" /> Save Memory
            </button>
          </div>

          <div className="space-y-2.5">
            {memories.map((m) => (
              <div key={m.id} className="p-4 rounded-2xl v-surface border v-border flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                      {m.category}
                    </span>
                    <span className="text-[10px] v-text-muted">Source: {m.source}</span>
                  </div>
                  <p className={`text-xs leading-relaxed ${m.enabled ? 'v-text' : 'v-text-muted line-through'}`}>{m.content}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={async () => {
                      await api.updateMemory(m.id, { enabled: !m.enabled });
                      await onRefresh();
                    }}
                    className={`p-1.5 rounded-lg border text-xs ${
                      m.enabled ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400' : 'v-surface v-border v-text-muted'
                    }`}
                    title="Toggle Memory"
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={async () => {
                      await api.deleteMemory(m.id);
                      await onRefresh();
                    }}
                    className="p-1.5 rounded-lg v-text-muted hover:bg-red-500/15 hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'artifacts') {
    return (
      <div className="flex-1 overflow-y-auto p-6 v-canvas">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-medium v-text">Artifacts Library</h1>
              <p className="text-xs v-text-sub">All generated HTML dashboards, SVG diagrams, React components, and code artifacts saved in Supabase.</p>
            </div>
          </div>

          {artifacts.length === 0 ? (
            <div className="p-12 rounded-2xl v-surface border v-border text-center text-xs v-text-muted">
              No artifacts yet. Ask Chat to “Build an interactive emerald telemetry dashboard artifact” to generate your first live preview!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {artifacts.map((a) => (
                <button
                  key={a.id}
                  onClick={() => onOpenArtifact(a)}
                  className="text-left p-4 rounded-2xl v-surface border v-border hover:border-emerald-500/50 transition space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                      {a.artifact_type}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 v-text-muted" />
                  </div>
                  <div className="text-sm font-semibold v-text truncate">{a.title}</div>
                  <pre className="text-[10px] font-mono v-text-muted v-rail p-2 rounded-lg overflow-hidden max-h-20">
                    {a.content.slice(0, 180)}
                  </pre>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // MCP & REA Hub
  return (
    <div className="flex-1 overflow-y-auto p-6 v-canvas">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Blocks className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-medium v-text">MCP Servers & Built-in REA Hub</h1>
              <p className="text-xs v-text-sub">
                Direct integration with <code className="text-emerald-400 font-mono">morluto/rea</code> v{reaDoctorInfo?.version || '6.10.1'} at <code className="font-mono">/home/user/rea</code> plus FreeLLMAPI & custom MCP servers.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-400 text-xs font-mono">
            <CheckCircle2 className="w-3.5 h-3.5" /> REA Installed · {reaDoctorInfo?.toolFamilies?.length || 19} Tool Families
          </span>
        </div>

        {/* Interactive REA Live Application Inspector */}
        <div className="p-5 rounded-2xl v-surface border border-emerald-500/35 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-emerald-400">Live REA Static Inspector (`rea:analyze-javascript-application`)</h2>
              <p className="text-xs v-text-sub">Run evidence-backed JS/Electron/IPC/MCP analysis on any local workspace target right now.</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={reaTarget}
                onChange={(e) => setReaTarget(e.target.value)}
                className="px-3 py-1.5 rounded-xl v-canvas border v-border text-xs font-mono text-emerald-700 dark:text-emerald-400 outline-none"
              >
                <option value="/home/user/rea">/home/user/rea</option>
                <option value="/home/user/verdant-desktop">/home/user/verdant-desktop</option>
                <option value="/home/user/workspace">/home/user/workspace</option>
              </select>
              <button
                onClick={async () => {
                  setReaRunning(true);
                  try {
                    setReaReport(await api.reaInspect(reaTarget));
                  } finally {
                    setReaRunning(false);
                  }
                }}
                disabled={reaRunning}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> {reaRunning ? 'Inspecting...' : 'Run REA Inspect'}
              </button>
            </div>
          </div>

          {/* 19 REA Tool Families */}
          <div className="flex flex-wrap gap-1.5">
            {(reaDoctorInfo?.toolFamilies || []).map((f: string) => (
              <span key={f} className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-[10px] font-mono">
                {f}
              </span>
            ))}
          </div>

          {reaReport && (
            <div className="p-4 rounded-xl bg-[#1e1e1c] border border-emerald-500/25 space-y-3 text-xs font-mono">
              <div className="flex items-center justify-between text-emerald-400">
                <span>Target: {reaReport.target}</span>
                <span>{reaReport.durationMs}ms · {reaReport.summary.filesScanned} files · {reaReport.summary.boundariesDetected} boundaries</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                {(reaReport.boundaries || []).slice(0, 12).map((b: any, i: number) => (
                  <div key={i} className="p-2 rounded-lg bg-[#252522] border border-white/10">
                    <div className="text-emerald-300 truncate">{b.file}:{b.line} <span className="text-[10px] text-teal-300">[{b.kind}]</span></div>
                    <div className="text-[10px] text-zinc-200/80 truncate mt-0.5">{b.snippet}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Registered MCP Servers */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider v-text-muted">Registered MCP Servers ({mcpServers.length})</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {mcpServers.map((s) => (
              <div key={s.id} className="p-4 rounded-2xl v-surface border v-border space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold v-text flex items-center gap-2">
                      {s.name}
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                        {s.transport}
                      </span>
                    </div>
                    <p className="text-[11px] v-text-sub mt-0.5">{s.description}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={async () => {
                        await api.updateMcpServer(s.id, { enabled: !s.enabled });
                        await onRefresh();
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                        s.enabled ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-400' : 'v-canvas v-border v-text-muted'
                      }`}
                    >
                      {s.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    {!s.builtin && (
                      <button
                        onClick={async () => {
                          await api.deleteMcpServer(s.id);
                          await onRefresh();
                        }}
                        title="Delete custom MCP server"
                        className="p-1.5 rounded-lg v-text-muted hover:bg-red-500/15 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-[10px] font-mono v-text-muted truncate">
                  {s.url || `${s.command} ${(s.args || []).join(' ')}`}
                </div>
              </div>
            ))}
          </div>

          {/* Add Custom MCP Server */}
          <div className="p-4 rounded-2xl v-surface border v-border flex gap-2 flex-wrap">
            <input
              value={mcpName}
              onChange={(e) => setMcpName(e.target.value)}
              placeholder="Custom MCP Server Name..."
              className="w-56 px-3 py-2 rounded-xl v-canvas border v-border text-xs v-text outline-none"
            />
            <input
              value={mcpUrl}
              onChange={(e) => setMcpUrl(e.target.value)}
              placeholder="HTTP MCP URL (e.g. http://localhost:3001/mcp)"
              className="flex-1 min-w-[220px] px-3 py-2 rounded-xl v-canvas border v-border text-xs font-mono v-text outline-none"
            />
            <button
              onClick={async () => {
                if (!mcpName.trim()) return;
                await api.createMcpServer({ name: mcpName.trim(), url: mcpUrl.trim(), transport: 'http' });
                setMcpName('');
                setMcpUrl('');
                await onRefresh();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Register MCP
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
