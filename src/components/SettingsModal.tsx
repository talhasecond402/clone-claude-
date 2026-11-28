import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Sliders,
  PenTool,
  Terminal,
  Cpu,
  BarChart3,
  Keyboard,
  Sun,
  Moon,
  CheckCircle2,
  XCircle,
  Loader2,
  Radar,
  Plus,
  Trash2,
  Save,
  Zap,
} from 'lucide-react';
import { PromptTemplate, ProviderConfig, UsageStats, WritingStyle } from '../types';
import { api } from '../lib/api';

interface SettingsModalProps {
  open: boolean;
  initialTab?: string;
  onClose: () => void;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  profile: { displayName: string; role: string; plan: string };
  capabilities: Record<string, boolean>;
  providers: ProviderConfig[];
  styles: WritingStyle[];
  prompts: PromptTemplate[];
  onRefresh: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'general',
  onClose,
  theme,
  setTheme,
  profile,
  capabilities,
  providers,
  styles,
  prompts,
  onRefresh,
}) => {
  const [tab, setTab] = useState(initialTab);
  const [displayName, setDisplayName] = useState(profile.displayName || 'User');
  const [role, setRole] = useState(profile.role || 'Builder');
  const [caps, setCaps] = useState<Record<string, boolean>>(capabilities || {});
  const [usage, setUsage] = useState<UsageStats | null>(null);

  // Providers state
  const [selectedProvId, setSelectedProvId] = useState<string>(providers.find((p) => p.is_active)?.id || 'freellmapi_desktop');
  const [draftProv, setDraftProv] = useState<Partial<ProviderConfig>>({});
  const [testing, setTesting] = useState(false);
  const [savingProv, setSavingProv] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; models?: string[] } | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [detectedGateways, setDetectedGateways] = useState<any[]>([]);

  // Writing Style Creator state
  const [styleName, setStyleName] = useState('');
  const [styleDesc, setStyleDesc] = useState('');
  const [styleInst, setStyleInst] = useState('');

  // Prompt Library Creator state
  const [slashCmd, setSlashCmd] = useState('');
  const [promptTitle, setPromptTitle] = useState('');
  const [promptBody, setPromptBody] = useState('');

  // Instant visual confirmation / error banner inside SettingsModal
  const [banner, setBanner] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const flashBanner = (text: string, tone: 'success' | 'error' = 'success') => {
    setBanner({ text, tone });
    setTimeout(() => setBanner((cur) => (cur?.text === text ? null : cur)), 3200);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      setTab(initialTab || 'general');
      setDisplayName(profile.displayName || 'User');
      setRole(profile.role || 'Builder');
      setCaps(capabilities || {});
      api.getUsage().then(setUsage).catch(() => {});
    }
  }, [open, initialTab]);

  useEffect(() => {
    const found = providers.find((p) => p.id === selectedProvId);
    if (found) {
      setDraftProv({ ...found });
      setTestResult(null);
    }
  }, [selectedProvId, providers]);

  if (!open) return null;

  const tabs = [
    { id: 'general', label: 'General', icon: <User className="w-4 h-4" /> },
    { id: 'capabilities', label: 'Capabilities', icon: <Sliders className="w-4 h-4" /> },
    { id: 'styles', label: 'Writing Styles', icon: <PenTool className="w-4 h-4" /> },
    { id: 'prompts', label: 'Prompt Library', icon: <Terminal className="w-4 h-4" /> },
    { id: 'providers', label: 'LLM & FreeLLMAPI', icon: <Cpu className="w-4 h-4" /> },
    { id: 'usage', label: 'Usage & Costs', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard className="w-4 h-4" /> },
  ];

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await api.saveSetting('profile', { displayName: displayName.trim() || 'User', role: role.trim() || 'Builder', plan: 'Max' });
      await onRefresh();
      flashBanner('Profile saved ✓');
    } catch (e: any) {
      flashBanner(e.message || 'Could not save profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const toggleCap = async (key: string) => {
    const next = { ...caps, [key]: !(caps[key] !== false) };
    setCaps(next);
    try {
      await api.saveSetting('capabilities', next);
      await onRefresh();
      flashBanner('Capability updated ✓');
    } catch (e: any) {
      flashBanner(e.message || 'Could not update capability', 'error');
    }
  };

  const handleAddCustomProvider = async () => {
    try {
      const created = await api.createProvider({
        name: 'Custom LLM Gateway',
        kind: 'custom',
        wire_protocol: 'openai',
        base_url: 'http://localhost:8000/v1',
        auth_scheme: 'bearer',
        default_model: 'gpt-4o-mini',
        models: ['gpt-4o-mini', 'auto'],
      });
      await onRefresh();
      if (created?.id) setSelectedProvId(created.id);
      flashBanner('Custom provider created — configure Base URL & API key ✓');
    } catch (e: any) {
      flashBanner(e.message || 'Could not add custom provider', 'error');
    }
  };

  const handleSaveProvider = async (activate = false) => {
    if (!draftProv.id) return;
    setSavingProv(true);
    try {
      await api.updateProvider(draftProv.id, {
        name: draftProv.name,
        wire_protocol: draftProv.wire_protocol,
        base_url: draftProv.base_url,
        api_key: draftProv.api_key,
        auth_scheme: draftProv.auth_scheme,
        default_model: draftProv.default_model,
        models: draftProv.models,
      });
      if (activate) await api.activateProvider(draftProv.id);
      await onRefresh();
      flashBanner(activate ? `Saved & activated ${draftProv.name} ✓` : `Saved ${draftProv.name} ✓`);
    } catch (e: any) {
      flashBanner(e.message || 'Failed to save provider', 'error');
    } finally {
      setSavingProv(false);
    }
  };

  const handleTestProvider = async () => {
    if (!draftProv.id) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testProvider(draftProv.id, draftProv);
      setTestResult(res);
      if (res.ok && res.models?.length) {
        setDraftProv((prev) => ({ ...prev, models: res.models }));
      }
    } catch (e: any) {
      setTestResult({ ok: false, message: e.message });
    } finally {
      setTesting(false);
    }
  };

  const handleDetectLocal = async () => {
    setDetecting(true);
    try {
      const res = await api.detectLocalGateways();
      setDetectedGateways(res.gateways || []);
    } finally {
      setDetecting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl h-[84vh] rounded-2xl v-surface border v-border shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b v-border v-rail flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-serif text-xl font-medium v-text">Settings</h2>
            <p className="text-xs v-text-muted">Manage appearance, Claude Max capabilities, writing styles, prompt library & FreeLLMAPI providers</p>
          </div>
          <div className="flex items-center gap-3">
            {banner && (
              <span
                className={`px-3 py-1 rounded-full text-xs font-medium border ${
                  banner.tone === 'success'
                    ? 'v-accent-soft text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                }`}
              >
                {banner.text}
              </span>
            )}
            <button onClick={onClose} className="p-2 rounded-lg v-text-muted hover:v-text hover:bg-black/5 dark:hover:bg-white/5">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Nav Tabs */}
          <div className="w-56 border-r v-border v-rail p-3 space-y-1 overflow-y-auto shrink-0">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition ${
                    active ? 'v-surface shadow-sm v-text border v-border' : 'v-text-sub hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <span className={active ? 'text-emerald-600 dark:text-emerald-400' : 'v-text-muted'}>{t.icon}</span>
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Right Panel */}
          <div className="flex-1 overflow-y-auto p-6">
            {tab === 'general' && (
              <div className="max-w-xl space-y-6">
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold v-text">Profile</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs v-text-muted mb-1">What should Verdant call you?</label>
                      <input
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl v-rail border v-border text-sm v-text outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs v-text-muted mb-1">Role / Focus</label>
                      <input
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl v-rail border v-border text-sm v-text outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <button
                    onClick={handleSaveProfile}
                    disabled={savingProfile}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" /> {savingProfile ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>

                <div className="border-t v-border pt-6 space-y-3">
                  <h3 className="text-sm font-semibold v-text">Appearance</h3>
                  <p className="text-xs v-text-muted">Clean white Claude Desktop surfaces with Emerald Green accents replacing orange.</p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => setTheme('light')}
                      className={`p-4 rounded-2xl border text-left transition space-y-2 ${
                        theme === 'light' ? 'border-emerald-600 ring-2 ring-emerald-500/20 v-surface' : 'v-rail v-border'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Sun className="w-4 h-4 text-emerald-600" />
                        {theme === 'light' && <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">Active</span>}
                      </div>
                      <div className="text-sm font-semibold v-text">Crisp White (Claude Default)</div>
                      <div className="text-xs v-text-muted">Warm white paper + Emerald accents</div>
                    </button>
                    <button
                      onClick={() => setTheme('dark')}
                      className={`p-4 rounded-2xl border text-left transition space-y-2 ${
                        theme === 'dark' ? 'border-emerald-500 ring-2 ring-emerald-500/20 v-surface' : 'v-rail v-border'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Moon className="w-4 h-4 text-emerald-500" />
                        {theme === 'dark' && <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full">Active</span>}
                      </div>
                      <div className="text-sm font-semibold v-text">Neutral Charcoal Dark</div>
                      <div className="text-xs v-text-muted">Claude dark neutral + Emerald accents</div>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === 'capabilities' && (
              <div className="max-w-xl space-y-3">
                <h3 className="text-sm font-semibold v-text mb-1">Claude Max Capabilities</h3>
                {[
                  ['artifacts', 'Interactive Artifacts', 'Render standalone HTML, SVG, Mermaid diagrams, React, and editable code side-by-side.'],
                  ['extendedThinking', 'Extended Thinking', 'Show step-by-step reasoning traces with adjustable token budgets.'],
                  ['webSearch', 'Live Web Search', 'Query live web sources and attach inline clickable citation cards.'],
                  ['deepResearch', 'Deep Research Mode', 'Run multi-source deep page extraction and structured research synthesis.'],
                  ['autoTools', 'Autonomous Tool-Calling Loop', 'Allow external LLMs & FreeLLMAPI to invoke Workspace FS, Shell, Browser, and REA tools.'],
                  ['memory', 'Persistent Memory', 'Inject saved user preferences & facts across all chats via Supabase.'],
                  ['reaMcp', 'Built-in morluto/rea MCP', 'Expose REA reverse engineering & static analysis tools to all agents.'],
                  ['codeExecution', 'Claude Code & Cowork Execution', 'Enable local terminal commands, file diffs, and autonomous Cowork folder tasks.'],
                ].map(([key, title, desc]) => {
                  const enabled = caps[key] !== false;
                  return (
                    <div key={key} className="p-4 rounded-2xl v-rail border v-border flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold v-text">{title}</div>
                        <div className="text-[11.5px] v-text-muted mt-0.5">{desc}</div>
                      </div>
                      <button
                        onClick={() => toggleCap(key)}
                        className={`w-11 h-6 rounded-full p-0.5 transition shrink-0 ${enabled ? 'bg-emerald-600' : 'bg-black/20 dark:bg-white/20'}`}
                      >
                        <div className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${enabled ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'styles' && (
              <div className="max-w-2xl space-y-5">
                <div className="p-4 rounded-2xl v-rail border v-border space-y-3">
                  <h3 className="text-sm font-semibold v-text">Create Custom Writing Style</h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      value={styleName}
                      onChange={(e) => setStyleName(e.target.value)}
                      placeholder="Style name (e.g. Startup Founder)"
                      className="px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500"
                    />
                    <input
                      value={styleDesc}
                      onChange={(e) => setStyleDesc(e.target.value)}
                      placeholder="Short description"
                      className="px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500"
                    />
                  </div>
                  <textarea
                    value={styleInst}
                    onChange={(e) => setStyleInst(e.target.value)}
                    rows={2}
                    placeholder="Instructions for how Verdant should write in this style..."
                    className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500 resize-none"
                  />
                  <button
                    disabled={!styleName.trim() || !styleInst.trim()}
                    onClick={async () => {
                      if (!styleName.trim() || !styleInst.trim()) return;
                      try {
                        await api.createStyle({ name: styleName, description: styleDesc, instructions: styleInst });
                        setStyleName(''); setStyleDesc(''); setStyleInst('');
                        await onRefresh();
                        flashBanner('Custom writing style saved ✓');
                      } catch (e: any) {
                        flashBanner(e.message || 'Failed to save style', 'error');
                      }
                    }}
                    className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1 disabled:opacity-45"
                  >
                    <Plus className="w-3.5 h-3.5" /> Save Style
                  </button>
                </div>

                <div className="space-y-2">
                  {styles.map((s) => (
                    <div key={s.id} className="p-3.5 rounded-xl v-surface border v-border flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold v-text">{s.name}</span>
                          {s.is_builtin && <span className="text-[10px] px-1.5 py-0.5 rounded v-rail v-text-muted">Built-in</span>}
                        </div>
                        <p className="text-[11.5px] v-text-muted mt-0.5">{s.description}</p>
                        <p className="text-[11px] v-text-sub font-mono mt-1">{s.instructions}</p>
                      </div>
                      {!s.is_builtin && (
                        <button
                          onClick={async () => { await api.deleteStyle(s.id); await onRefresh(); }}
                          className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'prompts' && (
              <div className="max-w-2xl space-y-5">
                <div className="p-4 rounded-2xl v-rail border v-border space-y-3">
                  <h3 className="text-sm font-semibold v-text">Add Slash Command Template</h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      value={slashCmd}
                      onChange={(e) => setSlashCmd(e.target.value)}
                      placeholder="/command (e.g. /summarize)"
                      className="px-3 py-2 rounded-xl v-surface border v-border text-xs font-mono v-text outline-none focus:border-emerald-500"
                    />
                    <input
                      value={promptTitle}
                      onChange={(e) => setPromptTitle(e.target.value)}
                      placeholder="Template title"
                      className="px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500"
                    />
                  </div>
                  <textarea
                    value={promptBody}
                    onChange={(e) => setPromptBody(e.target.value)}
                    rows={2}
                    placeholder="Prompt text inserted when you type this slash command..."
                    className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500 resize-none"
                  />
                  <button
                    disabled={!slashCmd.trim() || !promptBody.trim()}
                    onClick={async () => {
                      if (!slashCmd.trim() || !promptBody.trim()) return;
                      try {
                        await api.createPrompt({ slash_command: slashCmd, title: promptTitle || slashCmd, prompt: promptBody });
                        setSlashCmd(''); setPromptTitle(''); setPromptBody('');
                        await onRefresh();
                        flashBanner('Slash command saved ✓');
                      } catch (e: any) {
                        flashBanner(e.message || 'Failed to save prompt', 'error');
                      }
                    }}
                    className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1 disabled:opacity-45"
                  >
                    <Plus className="w-3.5 h-3.5" /> Save Slash Command
                  </button>
                </div>

                <div className="space-y-2">
                  {prompts.map((p) => (
                    <div key={p.id} className="p-3.5 rounded-xl v-surface border v-border flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-600/12 text-emerald-700 dark:text-emerald-400">
                            {p.slash_command}
                          </span>
                          <span className="text-xs font-semibold v-text">{p.title}</span>
                        </div>
                        <p className="text-[11.5px] v-text-muted mt-1">{p.prompt}</p>
                      </div>
                      <button
                        onClick={async () => { await api.deletePrompt(p.id); await onRefresh(); }}
                        className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'providers' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex gap-1.5">
                    <button
                      onClick={handleDetectLocal}
                      disabled={detecting}
                      className="flex-1 py-2 px-2.5 rounded-xl v-accent-soft border text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center justify-center gap-1.5"
                    >
                      {detecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
                      Auto-Detect Local
                    </button>
                    <button
                      onClick={handleAddCustomProvider}
                      className="py-2 px-2.5 rounded-xl v-rail border v-border hover:v-border-strong text-xs font-medium v-text flex items-center gap-1"
                      title="Add Custom OpenAI / Anthropic Provider"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-600" /> Custom
                    </button>
                  </div>

                  {detectedGateways.length > 0 && (
                    <div className="p-2.5 rounded-xl v-rail border v-border space-y-1 text-[11px]">
                      {detectedGateways.map((g) => (
                        <div key={g.url} className="flex items-center justify-between">
                          <span className="v-text-sub truncate">{g.name}</span>
                          <span className={g.online ? 'text-emerald-600 font-semibold' : 'v-text-muted'}>
                            {g.online ? 'ONLINE' : 'offline'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1 max-h-[52vh] overflow-y-auto pr-1">
                    {providers.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setSelectedProvId(p.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl border transition ${
                          selectedProvId === p.id ? 'v-accent-soft v-text' : 'v-rail v-border hover:v-border-strong'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold v-text truncate">{p.name}</span>
                          {p.is_active && (
                            <span className="text-[9.5px] px-1.5 py-0.5 rounded-full bg-emerald-600 text-white font-semibold">ACTIVE</span>
                          )}
                        </div>
                        <div className="text-[10.5px] v-text-muted font-mono mt-0.5 truncate">
                          {p.wire_protocol.toUpperCase()} · {p.default_model}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-7 space-y-4">
                  <div className="p-4 rounded-2xl v-rail border v-border space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold v-text">{draftProv.name}</h3>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded v-surface border v-border v-text-muted">
                        {draftProv.wire_protocol}
                      </span>
                    </div>

                    {draftProv.kind === 'freellmapi' && (
                      <div className="p-3 rounded-xl v-accent-soft border text-[11.5px] text-emerald-900 dark:text-emerald-200">
                        <strong>FreeLLMAPI Setup (Matches Claude Desktop):</strong> Use bare origin{' '}
                        <code className="font-mono">http://127.0.0.1:31415</code> (no <code className="font-mono">/v1</code>) on Anthropic wire,
                        paste your <code className="font-mono">freellmapi-...</code> key, and pick <code className="font-mono">auto</code> or <code className="font-mono">fusion</code>.
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] v-text-muted mb-1">Wire Protocol</label>
                        <select
                          value={draftProv.wire_protocol || 'openai'}
                          onChange={(e) => setDraftProv({ ...draftProv, wire_protocol: e.target.value as any })}
                          className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none"
                        >
                          <option value="anthropic">Anthropic Messages (/v1/messages)</option>
                          <option value="openai">OpenAI Chat (/v1/chat/completions)</option>
                          <option value="local">Local Built-in Engine</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] v-text-muted mb-1">Auth Scheme</label>
                        <select
                          value={draftProv.auth_scheme || 'bearer'}
                          onChange={(e) => setDraftProv({ ...draftProv, auth_scheme: e.target.value as any })}
                          className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none"
                        >
                          <option value="x-api-key">x-api-key (Claude Desktop)</option>
                          <option value="bearer">Authorization: Bearer</option>
                          <option value="none">None</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] v-text-muted mb-1">Base URL</label>
                      <input
                        value={draftProv.base_url || ''}
                        onChange={(e) => setDraftProv({ ...draftProv, base_url: e.target.value })}
                        placeholder="http://127.0.0.1:31415"
                        className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs font-mono v-text outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] v-text-muted mb-1">API Key / Unified FreeLLMAPI Key</label>
                      <input
                        type="password"
                        value={draftProv.api_key || ''}
                        onChange={(e) => setDraftProv({ ...draftProv, api_key: e.target.value })}
                        placeholder="freellmapi-... / sk-ant-... / gsk_... / sk-or-..."
                        className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs font-mono v-text outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] v-text-muted mb-1">Default Model</label>
                      <input
                        value={draftProv.default_model || ''}
                        onChange={(e) => setDraftProv({ ...draftProv, default_model: e.target.value })}
                        placeholder="auto"
                        className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs font-mono v-text outline-none focus:border-emerald-500"
                      />
                    </div>

                    {testResult && (
                      <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                        testResult.ok ? 'v-accent-soft text-emerald-800 dark:text-emerald-200' : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                      }`}>
                        {testResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />}
                        <div>{testResult.message}</div>
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={handleTestProvider}
                        disabled={testing}
                        className="px-3.5 py-2 rounded-xl v-surface border v-border hover:v-border-strong text-xs font-medium v-text flex items-center gap-1.5"
                      >
                        {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 text-emerald-600" />}
                        Test & Discover
                      </button>
                      <button
                        onClick={() => handleSaveProvider(false)}
                        disabled={savingProv}
                        className="px-3.5 py-2 rounded-xl v-surface border v-border text-xs font-medium v-text"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => handleSaveProvider(true)}
                        disabled={savingProv}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold ml-auto"
                      >
                        Save & Activate
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'usage' && (
              <div className="max-w-2xl space-y-4">
                <h3 className="text-sm font-semibold v-text">Usage & Telemetry (Live Supabase)</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {[
                    ['Conversations', usage?.conversationsCount ?? 0],
                    ['Total Messages', usage?.messagesCount ?? 0],
                    ['Artifacts Created', usage?.artifactsCount ?? 0],
                    ['Agent Swarm Runs', usage?.agentRunsCount ?? 0],
                    ['Total Tokens', (usage?.totalTokens ?? 0).toLocaleString()],
                    ['Estimated Spend', !usage?.totalCostUsd ? '$0.00 (FREE)' : `$${usage.totalCostUsd.toFixed(4)}`],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="p-4 rounded-2xl v-rail border v-border">
                      <div className="text-[11px] v-text-muted">{label}</div>
                      <div className="text-2xl font-serif font-medium text-emerald-700 dark:text-emerald-400 mt-1">{val}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'shortcuts' && (
              <div className="max-w-lg space-y-2">
                <h3 className="text-sm font-semibold v-text mb-3">Keyboard Shortcuts</h3>
                {[
                  ['Quick Search & Command Palette', '⌘ / Ctrl + K'],
                  ['New Conversation', '⌘ / Ctrl + N'],
                  ['Open Keyboard Shortcuts', '⌘ / Ctrl + /'],
                  ['Send Message', 'Enter'],
                  ['New Line in Composer', 'Shift + Enter'],
                  ['Open Slash Prompt Menu', 'Type /'],
                  ['Paste Screenshot into Chat', '⌘ / Ctrl + V'],
                  ['Global Desktop Quick-Launch (Electron)', '⌘ / Ctrl + Shift + V'],
                ].map(([label, keys]) => (
                  <div key={label} className="px-3.5 py-2.5 rounded-xl v-rail border v-border flex items-center justify-between text-xs">
                    <span className="v-text">{label}</span>
                    <kbd className="px-2 py-0.5 rounded v-surface border v-border font-mono text-[11px] v-text-sub">{keys}</kbd>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
