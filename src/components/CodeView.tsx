import React, { useState, useEffect } from 'react';
import {
  TerminalSquare,
  Folder,
  FolderOpen,
  FileCode2,
  Search,
  GitBranch,
  Save,
  Play,
  RefreshCw,
  Diff,
  Send,
  Shield,
  Blocks,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { TreeNode, ProviderConfig } from '../types';
import { api, streamChat } from '../lib/api';

interface CodeViewProps {
  workspacePath: string;
  setWorkspacePath: (p: string) => void;
  initialFilePath?: string | null;
  activeProvider: ProviderConfig | undefined;
  onDispatchSwarm: (mission: string, targetPath?: string) => void;
}

const SLASH_COMMANDS = [
  { cmd: '/plan', desc: 'Draft an implementation plan before editing files' },
  { cmd: '/rea', desc: 'Run morluto/rea static inspection on active directory' },
  { cmd: '/git', desc: 'Inspect git branch, status, and recent commits' },
  { cmd: '/test', desc: 'Execute verification command in integrated terminal' },
  { cmd: '/diff', desc: 'Show latest unified diff of modified file' },
  { cmd: '/agents', desc: 'Launch Multi-Agent Swarm on current workspace' },
];

export const CodeView: React.FC<CodeViewProps> = ({
  workspacePath,
  setWorkspacePath,
  initialFilePath,
  activeProvider,
  onDispatchSwarm,
}) => {
  const [leftTab, setLeftTab] = useState<'files' | 'search' | 'git'>('files');
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [openFile, setOpenFile] = useState<{ path: string; name: string; content: string; original: string; ext: string } | null>(null);
  const [lastDiff, setLastDiff] = useState<{ path: string; diff: string; added: number; removed: number } | null>(null);
  const [centerTab, setCenterTab] = useState<'editor' | 'diff'>('editor');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');

  // Search
  const [searchQ, setSearchQ] = useState('');
  const [searchHits, setSearchHits] = useState<any[]>([]);

  // Git
  const [gitData, setGitData] = useState<any>(null);

  // Terminal
  const [termCmd, setTermCmd] = useState('');
  const [termLogs, setTermLogs] = useState<Array<{ cmd: string; cwd: string; stdout: string; stderr: string; exitCode: number; durationMs: number }>>([]);
  const [runningCmd, setRunningCmd] = useState(false);

  // Claude Code Agent Chat Panel
  const [permissionMode, setPermissionMode] = useState<'plan' | 'ask' | 'auto'>('ask');
  const [codeInput, setCodeInput] = useState('');
  const [codeMessages, setCodeMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string; meta?: string }>>([
    {
      role: 'assistant',
      content: 'Claude Code workspace ready. Open any file on the left, run commands in the live terminal below, or type `/` for slash commands (`/plan`, `/rea`, `/git`, `/test`, `/agents`).',
    },
  ]);
  const [codeBusy, setCodeBusy] = useState(false);

  const loadTree = async (dir = workspacePath) => {
    try {
      const t = await api.getTree(dir, 3);
      setTree(t);
      setExpandedDirs((prev) => ({ ...prev, [t.path]: true }));
    } catch {}
  };

  const loadGit = async (dir = workspacePath) => {
    try {
      const g = await api.gitInfo(dir);
      setGitData(g);
      return g;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    loadTree(workspacePath);
    loadGit(workspacePath);
  }, [workspacePath]);

  const handleOpenFile = async (filePath: string) => {
    try {
      const f = await api.readFile(filePath);
      setOpenFile({ path: f.path, name: f.name, content: f.content, original: f.content, ext: f.ext });
      setCenterTab('editor');
    } catch (e: any) {
      alert(e.message);
    }
  };

  useEffect(() => {
    if (initialFilePath) handleOpenFile(initialFilePath);
  }, [initialFilePath]);

  const handleSaveFile = async () => {
    if (!openFile) return;
    setSaving(true);
    try {
      const res = await api.writeFile(openFile.path, openFile.content, workspacePath);
      setOpenFile((prev) => (prev ? { ...prev, original: prev.content } : null));
      setLastDiff({ path: res.path, diff: res.diff, added: res.added, removed: res.removed });
      setSaveNotice(`Saved (+${res.added}/-${res.removed})`);
      setTimeout(() => setSaveNotice(''), 2500);
      loadGit(workspacePath);
    } catch (e: any) {
      setSaveNotice(`Error: ${e.message || 'Write failed'}`);
      setTimeout(() => setSaveNotice(''), 3500);
    } finally {
      setSaving(false);
    }
  };

  const handleSearch = async () => {
    if (!searchQ.trim()) return;
    const res = await api.searchCode(workspacePath, searchQ);
    setSearchHits(res.matches || []);
  };

  const runCommand = async (cmdOverride?: string) => {
    const cmd = (cmdOverride ?? termCmd).trim();
    if (!cmd || runningCmd) return;
    setRunningCmd(true);
    if (!cmdOverride) setTermCmd('');
    try {
      const res = await api.execTerminal(cmd, workspacePath);
      setTermLogs((prev) => [...prev, { cmd, cwd: res.cwd, stdout: res.stdout, stderr: res.stderr, exitCode: res.exitCode, durationMs: res.durationMs }]);
    } catch (e: any) {
      setTermLogs((prev) => [...prev, { cmd, cwd: workspacePath, stdout: '', stderr: e.message, exitCode: 1, durationMs: 0 }]);
    } finally {
      setRunningCmd(false);
    }
  };

  const handleCaptureReaEvidence = async () => {
    if (!openFile) return;
    const ev = await api.reaEvidence(openFile.path, 1, 40, `Evidence snapshot from Claude Code editor`);
    setCodeMessages((prev) => [
      ...prev,
      {
        role: 'assistant',
        content: `Captured **REA SHA-256 Evidence** for \`${ev.file}\` (L${ev.range.startLine}–L${ev.range.endLine}):\n- SHA-256: \`${ev.sha256}\``,
        meta: 'mcp://rea/capture-evidence',
      },
    ]);
  };

  const handleCodePrompt = async (override?: string) => {
    const text = (override ?? codeInput).trim();
    if (!text || codeBusy) return;
    setCodeInput('');
    setCodeMessages((prev) => [...prev, { role: 'user', content: text }]);

    // Handle real slash commands immediately
    if (text.startsWith('/rea')) {
      setCodeBusy(true);
      try {
        const rep = await api.reaInspect(workspacePath);
        setCodeMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `**REA Analysis of \`${rep.target}\`** (${rep.durationMs}ms):\n- Files scanned: ${rep.summary.filesScanned}\n- Modules: ${rep.summary.modulesIndexed}\n- Electron/MCP/HTTP Boundaries: ${rep.summary.boundariesDetected}\n- Top Imports: ${rep.topImports.slice(0, 6).map((i: any) => i.specifier).join(', ')}`,
            meta: 'rea:analyze-javascript-application',
          },
        ]);
      } finally {
        setCodeBusy(false);
      }
      return;
    }

    if (text.startsWith('/git')) {
      setLeftTab('git');
      const freshGit = await loadGit(workspacePath);
      setCodeMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: freshGit?.isRepo
            ? `Git Branch: \`${freshGit.branch}\` · Modified files: ${freshGit.status?.length || 0} · Latest: \`${freshGit.log?.[0]?.hash} ${freshGit.log?.[0]?.message}\``
            : `\`${workspacePath}\` is not currently a Git repository. Switch folder to \`/home/user/rea\` or \`/home/user/verdant-desktop\` to inspect Git history.`,
          meta: 'git-inspector',
        },
      ]);
      return;
    }

    if (text.startsWith('/test')) {
      const cmd = text.slice(5).trim() || 'ls -la && node -v';
      await runCommand(cmd);
      setCodeMessages((prev) => [...prev, { role: 'assistant', content: `Executed \`${cmd}\` in integrated terminal below.`, meta: 'terminal' }]);
      return;
    }

    if (text.startsWith('/diff')) {
      setCenterTab('diff');
      setCodeMessages((prev) => [
        ...prev,
        { role: 'assistant', content: lastDiff ? `Switched to Unified Diff view for \`${lastDiff.path}\` (+${lastDiff.added}/-${lastDiff.removed}).` : 'No edits recorded yet in this session.' },
      ]);
      return;
    }

    if (text.startsWith('/agents')) {
      const mission = text.slice(7).trim() || `Deep codebase inspection and improvement report for ${workspacePath}`;
      onDispatchSwarm(mission, workspacePath);
      return;
    }

    // Stream response through active provider (FreeLLMAPI / Claude / Local Engine) with open file context!
    setCodeBusy(true);
    let acc = '';
    setCodeMessages((prev) => [...prev, { role: 'assistant', content: '▌' }]);

    const contextAttachment = openFile
      ? [{ name: openFile.path, content: openFile.content.slice(0, 8000) }]
      : [];

    await streamChat(
      {
        conversationId: null,
        ephemeral: true,
        prompt: `[Claude Code · Mode: ${permissionMode.toUpperCase()} · Dir: ${workspacePath}${openFile ? ` · Open File: ${openFile.path}` : ''}]\n\n${text}`,
        providerId: activeProvider?.id,
        model: activeProvider?.default_model,
        workspacePath,
        attachments: contextAttachment,
        thinkingBudget: 'low',
      },
      {
        onDelta: (d) => {
          acc += d;
          setCodeMessages((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = { role: 'assistant', content: acc };
            return copy;
          });
        },
        onDone: (data) => {
          setCodeMessages((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = { role: 'assistant', content: acc || data?.message?.content || '', meta: data?.routedVia };
            return copy;
          });
          setCodeBusy(false);
        },
        onError: (err) => {
          setCodeMessages((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = { role: 'assistant', content: `Error: ${err}` };
            return copy;
          });
          setCodeBusy(false);
        },
      },
    );
  };

  const renderTree = (node: TreeNode, depth = 0) => {
    const isDir = node.type === 'directory';
    const expanded = !!expandedDirs[node.path];
    const isOpen = openFile?.path === node.path;

    return (
      <div key={node.path}>
        <button
          onClick={() => {
            if (isDir) {
              setExpandedDirs((prev) => ({ ...prev, [node.path]: !prev[node.path] }));
            } else {
              handleOpenFile(node.path);
            }
          }}
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
          className={`w-full text-left py-1 pr-2 flex items-center gap-1.5 text-xs rounded-md transition ${
            isOpen
              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-medium'
              : 'v-text-sub hover:bg-emerald-500/10 hover:text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {isDir ? (
            <>
              {expanded ? <ChevronDown className="w-3 h-3 shrink-0 opacity-70" /> : <ChevronRight className="w-3 h-3 shrink-0 opacity-70" />}
              {expanded ? <FolderOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Folder className="w-3.5 h-3.5 text-emerald-500/70 shrink-0" />}
            </>
          ) : (
            <>
              <span className="w-3 shrink-0" />
              <FileCode2 className="w-3.5 h-3.5 text-emerald-400/70 shrink-0" />
            </>
          )}
          <span className="truncate">{node.name}</span>
        </button>
        {isDir && expanded && node.children?.map((child) => renderTree(child, depth + 1))}
      </div>
    );
  };

  const dirty = openFile && openFile.content !== openFile.original;
  const showSlashMenu = codeInput.startsWith('/') && !codeInput.includes(' ');

  return (
    <div className="flex-1 flex flex-col h-full v-canvas overflow-hidden">
      {/* Top Claude Code Bar */}
      <header className="px-4 py-2.5 border-b v-border v-rail flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
            <TerminalSquare className="w-4 h-4" />
          </div>
          <span className="text-sm font-semibold v-text">Claude Code</span>
          <select
            value={workspacePath}
            onChange={(e) => setWorkspacePath(e.target.value)}
            className="text-xs font-mono px-2.5 py-1 rounded-lg v-surface border v-border text-emerald-400 outline-none"
          >
            <option value="/home/user/workspace">/home/user/workspace</option>
            <option value="/home/user/rea">/home/user/rea (morluto/rea)</option>
            <option value="/home/user/verdant-desktop">/home/user/verdant-desktop</option>
          </select>
          {gitData?.isRepo && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-400 text-[11px] font-mono">
              <GitBranch className="w-3 h-3" /> {gitData.branch}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center p-0.5 rounded-lg v-surface border v-border text-[11px]">
            {(['plan', 'ask', 'auto'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setPermissionMode(m)}
                className={`px-2.5 py-1 rounded-md font-medium capitalize transition ${
                  permissionMode === m ? 'bg-emerald-600 text-white' : 'v-text-sub hover:text-emerald-400'
                }`}
              >
                {m === 'auto' ? 'Auto-Edit' : m}
              </button>
            ))}
          </div>
          <button
            onClick={() => loadTree(workspacePath)}
            title="Refresh Files"
            className="p-1.5 rounded-lg v-surface border v-border hover:border-emerald-500/40 v-text-sub hover:text-emerald-400"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* 3-Pane IDE Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Explorer / Search / Git */}
        <div className="w-60 border-r v-border v-rail flex flex-col overflow-hidden shrink-0">
          <div className="grid grid-cols-3 border-b v-border text-[11px] font-medium">
            {([
              ['files', 'Files'],
              ['search', 'Search'],
              ['git', 'Git'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setLeftTab(id)}
                className={`py-2 text-center border-b-2 transition ${
                  leftTab === id ? 'border-emerald-500 text-emerald-400' : 'border-transparent v-text-muted hover:v-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {leftTab === 'files' && (tree ? renderTree(tree) : <div className="text-xs v-text-muted p-2">Loading tree...</div>)}

            {leftTab === 'search' && (
              <div className="space-y-2">
                <div className="flex gap-1">
                  <input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    placeholder="Grep codebase..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg v-surface border v-border text-xs v-text outline-none"
                  />
                  <button onClick={handleSearch} className="px-2 rounded-lg bg-emerald-600 text-white">
                    <Search className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1">
                  {searchHits.map((h, i) => (
                    <button
                      key={i}
                      onClick={() => handleOpenFile(h.path)}
                      className="w-full text-left p-2 rounded-lg v-surface border v-border hover:border-emerald-500/40 text-[11px]"
                    >
                      <div className="font-mono text-emerald-400 truncate">
                        {h.relativePath}:{h.line}
                      </div>
                      <div className="v-text-muted truncate font-mono text-[10px]">{h.preview}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {leftTab === 'git' && (
              <div className="space-y-3 text-xs p-1">
                {!gitData?.isRepo ? (
                  <p className="v-text-muted">Not a git repository.</p>
                ) : (
                  <>
                    <div className="p-2 rounded-lg v-surface border v-border font-mono text-emerald-400">
                      Branch: {gitData.branch}
                    </div>
                    <div>
                      <div className="text-[10px] uppercase v-text-muted font-semibold mb-1">
                        Changed ({gitData.status?.length || 0})
                      </div>
                      {gitData.status?.length === 0 ? (
                        <div className="text-[11px] v-text-muted">Working tree clean</div>
                      ) : (
                        gitData.status.map((s: any, idx: number) => (
                          <div key={idx} className="font-mono text-[11px] v-text-sub truncate">
                            <span className="text-emerald-400 mr-1.5">{s.code}</span>
                            {s.file}
                          </div>
                        ))
                      )}
                    </div>
                    <div>
                      <div className="text-[10px] uppercase v-text-muted font-semibold mb-1">Recent Commits</div>
                      <div className="space-y-1.5">
                        {(gitData.log || []).map((c: any) => (
                          <div key={c.hash} className="p-1.5 rounded-lg v-surface border v-border">
                            <div className="font-mono text-[10px] text-emerald-400">{c.hash} · {c.when}</div>
                            <div className="text-[11px] v-text truncate">{c.message}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center Editor + Diff + Integrated Terminal */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Editor Header */}
          <div className="px-3 py-1.5 border-b v-border v-rail flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={() => setCenterTab('editor')}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono truncate ${
                  centerTab === 'editor' ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-400' : 'v-text-sub hover:v-text'
                }`}
              >
                {openFile ? `${openFile.name}${dirty ? ' ●' : ''}` : 'Select a file'}
              </button>
              <button
                onClick={() => setCenterTab('diff')}
                className={`px-2.5 py-1 rounded-lg text-xs flex items-center gap-1 ${
                  centerTab === 'diff' ? 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-400' : 'v-text-sub hover:v-text'
                }`}
              >
                <Diff className="w-3.5 h-3.5" />
                Unified Diff {lastDiff ? `(+${lastDiff.added}/-${lastDiff.removed})` : ''}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              {saveNotice && (
                <span className="text-[11px] text-emerald-400 font-mono flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> {saveNotice}
                </span>
              )}
              {openFile && (
                <>
                  <button
                    onClick={handleCaptureReaEvidence}
                    title="Capture SHA-256 REA Evidence"
                    className="px-2.5 py-1 rounded-lg v-surface border v-border hover:border-emerald-500/40 text-[11px] text-emerald-400 flex items-center gap-1"
                  >
                    <Blocks className="w-3 h-3" /> REA Evidence
                  </button>
                  <button
                    onClick={handleSaveFile}
                    disabled={saving || !dirty}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1 disabled:opacity-40"
                  >
                    <Save className="w-3 h-3" /> Save
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Code / Diff Surface */}
          <div className="flex-1 overflow-auto bg-[#1e1e1c]">
            {centerTab === 'diff' ? (
              lastDiff ? (
                <pre className="p-4 text-xs font-mono leading-relaxed">
                  {lastDiff.diff.split('\n').map((line, i) => (
                    <div
                      key={i}
                      className={
                        line.startsWith('+')
                          ? 'bg-emerald-500/20 text-emerald-300 px-2'
                          : line.startsWith('-')
                          ? 'bg-red-500/20 text-red-300 px-2'
                          : 'text-zinc-300 px-2'
                      }
                    >
                      {line}
                    </div>
                  ))}
                </pre>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-emerald-300/60">
                  Edit and save a file to inspect its live unified diff here.
                </div>
              )
            ) : openFile ? (
              <textarea
                value={openFile.content}
                onChange={(e) => setOpenFile({ ...openFile, content: e.target.value })}
                spellCheck={false}
                className="w-full h-full bg-transparent p-4 text-xs font-mono text-zinc-100 leading-6 outline-none resize-none"
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-emerald-300/60">
                <FileCode2 className="w-8 h-8 opacity-40" />
                Click any file in the Explorer to view, edit, diff, or capture REA evidence.
              </div>
            )}
          </div>

          {/* Integrated Real Terminal */}
          <div className="h-52 border-t v-border bg-[#171715] flex flex-col shrink-0">
            <div className="px-3 py-1.5 border-b border-white/10 flex items-center justify-between text-[11px]">
              <span className="font-mono text-emerald-400 flex items-center gap-1.5">
                <TerminalSquare className="w-3.5 h-3.5" /> Integrated Shell · {workspacePath}
              </span>
              <div className="flex items-center gap-1.5">
                {['ls -la', 'git status', 'node -v'].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => runCommand(preset)}
                    className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-mono text-[10px]"
                  >
                    {preset}
                  </button>
                ))}
                {termLogs.length > 0 && (
                  <button
                    onClick={() => setTermLogs([])}
                    className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-zinc-300 font-mono text-[10px]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-[11px] space-y-2">
              {termLogs.length === 0 && (
                <div className="text-zinc-400">Run real workspace commands below (e.g. ls -la, node src/demo-app.js, git log -n 5)...</div>
              )}
              {termLogs.map((l, idx) => (
                <div key={idx} className="space-y-0.5">
                  <div className="flex items-center gap-2 text-emerald-400">
                    <span>$ {l.cmd}</span>
                    <span className={`text-[10px] px-1.5 rounded ${l.exitCode === 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'}`}>
                      exit {l.exitCode} · {l.durationMs}ms
                    </span>
                  </div>
                  {l.stdout && <pre className="text-zinc-100 whitespace-pre-wrap">{l.stdout}</pre>}
                  {l.stderr && <pre className="text-red-300 whitespace-pre-wrap">{l.stderr}</pre>}
                </div>
              ))}
            </div>

            <div className="px-3 py-1.5 border-t border-white/10 flex items-center gap-2">
              <span className="font-mono text-emerald-400 text-xs">$</span>
              <input
                value={termCmd}
                onChange={(e) => setTermCmd(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runCommand()}
                placeholder="Type shell command and press Enter..."
                className="flex-1 bg-transparent text-xs font-mono text-zinc-100 outline-none placeholder:text-emerald-500/35"
              />
              <button
                onClick={() => runCommand()}
                disabled={runningCmd}
                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium flex items-center gap-1"
              >
                <Play className="w-3 h-3" /> Run
              </button>
            </div>
          </div>
        </div>

        {/* Right Claude Code Assistant Panel */}
        <div className="w-80 border-l v-border v-rail flex flex-col shrink-0">
          <div className="px-3.5 py-2.5 border-b v-border flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Code Assistant
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
              <Shield className="w-2.5 h-2.5" /> {permissionMode}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {codeMessages.map((m, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-emerald-600/20 border border-emerald-500/30 v-text ml-4'
                    : 'v-surface border v-border v-text-sub mr-2'
                }`}
              >
                {m.content}
                {m.meta && <div className="mt-1.5 text-[10px] font-mono text-emerald-400">{m.meta}</div>}
              </div>
            ))}
          </div>

          {/* Slash Command Autocomplete & Input */}
          <div className="p-2.5 border-t v-border relative">
            {showSlashMenu && (
              <div className="absolute bottom-full left-2.5 right-2.5 mb-1.5 rounded-xl v-surface border border-emerald-500/40 shadow-xl overflow-hidden z-20">
                {SLASH_COMMANDS.filter((s) => s.cmd.startsWith(codeInput)).map((s) => (
                  <button
                    key={s.cmd}
                    onClick={() => setCodeInput(`${s.cmd} `)}
                    className="w-full text-left px-3 py-2 hover:bg-emerald-500/15 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-mono text-emerald-400 font-semibold">{s.cmd}</span>
                    <span className="text-[10px] v-text-muted truncate">{s.desc}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-1.5">
              <input
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleCodePrompt()}
                placeholder="Ask Claude Code or type /..."
                className="flex-1 px-3 py-2 rounded-xl v-surface border v-border focus:border-emerald-500 outline-none text-xs v-text"
              />
              <button
                onClick={() => handleCodePrompt()}
                disabled={codeBusy || !codeInput.trim()}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
