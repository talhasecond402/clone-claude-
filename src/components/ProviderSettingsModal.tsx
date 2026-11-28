import React, { useState } from 'react';
import {
  X,
  PlugZap,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Plus,
  Sparkles,
  Radar,
  KeyRound,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { ProviderConfig } from '../types';
import { api } from '../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  providers: ProviderConfig[];
  onRefresh: () => Promise<void>;
}

export const ProviderSettingsModal: React.FC<Props> = ({ open, onClose, providers, onRefresh }) => {
  const [selectedId, setSelectedId] = useState<string>(
    providers.find((p) => p.is_active)?.id || providers[0]?.id || 'freellmapi_desktop',
  );
  const selected = providers.find((p) => p.id === selectedId) || providers[0];

  const [draft, setDraft] = useState<Partial<ProviderConfig> | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [localScan, setLocalScan] = useState<any[]>([]);
  const [addingCustom, setAddingCustom] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');

  if (!open || !selected) return null;

  const current: ProviderConfig = { ...selected, ...(draft || {}) };

  const selectProvider = (p: ProviderConfig) => {
    setSelectedId(p.id);
    setDraft(null);
    setTestResult(null);
  };

  const handleSave = async (activate = false) => {
    setSaving(true);
    try {
      await api.updateProvider(current.id, {
        name: current.name,
        base_url: current.base_url,
        api_key: current.api_key,
        wire_protocol: current.wire_protocol,
        auth_scheme: current.auth_scheme,
        default_model: current.default_model,
        models: current.models,
      });
      if (activate) await api.activateProvider(current.id);
      await onRefresh();
      setDraft(null);
    } catch (e: any) {
      setTestResult({ ok: false, message: e.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testProvider(current.id, current);
      setTestResult(res);
      if (res.ok && res.models?.length) {
        setDraft((d) => ({ ...(d || {}), models: res.models }));
        await onRefresh();
      }
    } catch (e: any) {
      setTestResult({ ok: false, message: e.message });
    } finally {
      setTesting(false);
    }
  };

  const handleScanLocal = async () => {
    setScanning(true);
    try {
      const res = await api.detectLocalGateways();
      setLocalScan(res.gateways || []);
    } finally {
      setScanning(false);
    }
  };

  const handleAddCustom = async () => {
    if (!newName.trim()) return;
    const created = await api.createProvider({
      name: newName.trim(),
      kind: 'custom',
      wire_protocol: 'openai',
      base_url: newUrl.trim(),
      auth_scheme: 'bearer',
      default_model: 'auto',
      models: ['auto'],
    });
    await onRefresh();
    setAddingCustom(false);
    setNewName('');
    setNewUrl('');
    setSelectedId(created.id);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-5xl h-[86vh] rounded-2xl v-canvas border v-border shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b v-border v-rail flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <PlugZap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold v-text">LLM Gateway & FreeLLMAPI Hub</h2>
              <p className="text-[11px] v-text-muted">
                Connect FreeLLMAPI (Anthropic or OpenAI wire), OpenRouter Free, Groq, Gemini, Anthropic, OpenAI, or Ollama
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleScanLocal}
              disabled={scanning}
              className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-xs font-medium flex items-center gap-1.5 transition"
            >
              <Radar className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? 'Scanning...' : 'Auto-Detect Local Gateways'}
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg v-text-sub hover:bg-emerald-500/10 hover:text-emerald-400">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Local Scan Banner */}
        {localScan.length > 0 && (
          <div className="px-5 py-2.5 bg-emerald-950/40 border-b v-border flex items-center gap-3 flex-wrap text-xs">
            <span className="font-semibold text-emerald-400">Local Probe:</span>
            {localScan.map((g) => (
              <span
                key={g.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${
                  g.reachable
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'v-surface v-border v-text-muted'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${g.reachable ? 'bg-emerald-400' : 'bg-zinc-500'}`} />
                {g.label} ({g.reachable ? 'Detected!' : 'Not running on this host'})
              </span>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Provider List */}
          <div className="w-72 border-r v-border v-rail overflow-y-auto p-3 space-y-1.5">
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider v-text-muted">Providers ({providers.length})</span>
              <button
                onClick={() => setAddingCustom((v) => !v)}
                className="text-[11px] text-emerald-400 hover:text-emerald-300 flex items-center gap-0.5 font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Custom
              </button>
            </div>

            {addingCustom && (
              <div className="p-2.5 rounded-xl v-surface border border-emerald-500/40 space-y-2 mb-2">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Provider name..."
                  className="w-full px-2.5 py-1.5 rounded-lg v-canvas border v-border text-xs v-text outline-none"
                />
                <input
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://.../v1"
                  className="w-full px-2.5 py-1.5 rounded-lg v-canvas border v-border text-xs font-mono v-text outline-none"
                />
                <button
                  onClick={handleAddCustom}
                  className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                >
                  Add Gateway
                </button>
              </div>
            )}

            {providers.map((p) => {
              const isSelected = p.id === current.id;
              return (
                <button
                  key={p.id}
                  onClick={() => selectProvider(p)}
                  className={`w-full text-left p-2.5 rounded-xl border transition ${
                    isSelected
                      ? 'bg-emerald-500/15 border-emerald-500/50'
                      : 'v-surface v-border hover:border-emerald-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold v-text truncate">{p.name}</span>
                    {p.is_active && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-emerald-950 text-[9px] font-bold uppercase shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-1 text-[10px] v-text-muted font-mono">
                    <span className="uppercase">{p.wire_protocol}</span>
                    <span className="truncate max-w-[130px]">{p.default_model}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Config Editor */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* FreeLLMAPI Dedicated Guide Banner */}
            {current.kind === 'freellmapi' && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs">
                  <Sparkles className="w-4 h-4" />
                  FreeLLMAPI Gateway — Same Exact Protocol as Claude Desktop
                </div>
                <p className="text-xs v-text-sub leading-relaxed">
                  <strong>Desktop App:</strong> Set Base URL to <code className="text-emerald-300 font-mono">http://127.0.0.1:31415</code> (bare origin without <code className="font-mono">/v1</code>), Wire Protocol = <strong>Anthropic Messages</strong>, Auth = <code className="font-mono">x-api-key</code>, and paste your unified <code className="font-mono">freellmapi-...</code> key.
                  <br />
                  <strong>Docker / Remote Tunnel:</strong> Use <code className="text-emerald-300 font-mono">http://localhost:3001/v1</code> (or your public tunnel URL) with Wire = <strong>OpenAI Chat</strong> or <strong>Anthropic Messages</strong> and model <code className="font-mono">auto</code> or <code className="font-mono">fusion</code>.
                </p>
              </div>
            )}

            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold v-text">{current.name}</h3>
                <p className="text-xs v-text-muted">Provider ID: <span className="font-mono">{current.id}</span></p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleTest}
                  disabled={testing}
                  className="px-3.5 py-2 rounded-xl v-surface border v-border hover:border-emerald-500/50 text-xs font-medium v-text flex items-center gap-1.5 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${testing ? 'animate-spin' : ''}`} />
                  {testing ? 'Testing...' : 'Test & Fetch Models'}
                </button>
                <button
                  onClick={() => handleSave(true)}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {saving ? 'Saving...' : current.is_active ? 'Save Changes' : 'Save & Set Active'}
                </button>
              </div>
            </div>

            {testResult && (
              <div
                className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                  testResult.ok
                    ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300'
                    : 'bg-red-500/10 border-red-500/35 text-red-300'
                }`}
              >
                {testResult.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                <div className="space-y-1">
                  <div className="font-medium">{testResult.message}</div>
                  {testResult.url && <div className="text-[11px] opacity-80 font-mono">Endpoint: {testResult.url}</div>}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider v-text-muted mb-1.5 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-emerald-400" /> Gateway Base URL
                </label>
                <input
                  value={current.base_url}
                  onChange={(e) => setDraft({ ...(draft || {}), base_url: e.target.value })}
                  disabled={current.kind === 'local_engine'}
                  placeholder="http://127.0.0.1:31415 or https://api.openrouter.ai/api/v1"
                  className="w-full px-3.5 py-2.5 rounded-xl v-surface border v-border focus:border-emerald-500 outline-none text-xs font-mono v-text disabled:opacity-60"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider v-text-muted mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-400" /> Unified API Key / Token
                </label>
                <input
                  type="password"
                  value={current.api_key}
                  onChange={(e) => setDraft({ ...(draft || {}), api_key: e.target.value })}
                  disabled={current.kind === 'local_engine'}
                  placeholder="freellmapi-... / sk-ant-... / gsk_... / sk-or-..."
                  className="w-full px-3.5 py-2.5 rounded-xl v-surface border v-border focus:border-emerald-500 outline-none text-xs font-mono v-text disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider v-text-muted mb-1.5">
                  Wire Protocol
                </label>
                <select
                  value={current.wire_protocol}
                  onChange={(e) => setDraft({ ...(draft || {}), wire_protocol: e.target.value as any })}
                  disabled={current.kind === 'local_engine'}
                  className="w-full px-3 py-2.5 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500"
                >
                  <option value="anthropic">Anthropic Messages (/v1/messages)</option>
                  <option value="openai">OpenAI Chat Completions (/v1/chat/completions)</option>
                  {current.kind === 'local_engine' && <option value="local">Built-in Workspace Engine</option>}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider v-text-muted mb-1.5">
                  Authentication Scheme
                </label>
                <select
                  value={current.auth_scheme}
                  onChange={(e) => setDraft({ ...(draft || {}), auth_scheme: e.target.value as any })}
                  disabled={current.kind === 'local_engine'}
                  className="w-full px-3 py-2.5 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500"
                >
                  <option value="x-api-key">x-api-key header (Claude Desktop / Anthropic)</option>
                  <option value="bearer">Authorization: Bearer (OpenAI / FreeLLMAPI CLI)</option>
                  <option value="none">No Auth (Local)</option>
                </select>
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider v-text-muted mb-1.5">
                  Default Model (type any model ID or pick below)
                </label>
                <input
                  value={current.default_model}
                  onChange={(e) => setDraft({ ...(draft || {}), default_model: e.target.value })}
                  placeholder="auto, fusion, claude-sonnet-4-6, gemini-2.5-flash..."
                  className="w-full px-3.5 py-2.5 rounded-xl v-surface border v-border focus:border-emerald-500 outline-none text-xs font-mono v-text"
                />
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {(current.models || []).slice(0, 18).map((m) => (
                    <button
                      key={m}
                      onClick={() => setDraft({ ...(draft || {}), default_model: m })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition ${
                        current.default_model === m
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'v-surface v-border v-text-sub hover:border-emerald-500/50'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
