import React, { useState } from 'react';
import { X, Bot, Plus, Wrench } from 'lucide-react';
import { api } from '../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
}

const TOOL_OPTIONS = [
  { id: 'search_code', label: 'Codebase Search (Grep)' },
  { id: 'read_file', label: 'Read Files' },
  { id: 'list_directory', label: 'Directory Navigator' },
  { id: 'web_browse', label: 'Live Web Browser Preview' },
  { id: 'rea_inspect_app', label: 'REA MCP Static Analyzer' },
  { id: 'run_terminal', label: 'Shell Terminal' },
  { id: 'write_file', label: 'Write Workspace Files' },
];

const COLOR_SWATCHES = ['#10b981', '#14b8a6', '#0ea5e9', '#84cc16', '#f59e0b', '#a855f7', '#ec4899'];

export const CustomAgentModal: React.FC<Props> = ({ open, onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState('Security & API Auditor');
  const [color, setColor] = useState('#a855f7');
  const [model, setModel] = useState('auto');
  const [systemPrompt, setSystemPrompt] = useState(
    'Inspect exposed APIs, authentication boundaries, and security hygiene. Return concise evidence-backed findings.',
  );
  const [tools, setTools] = useState<string[]>(['rea_inspect_app', 'search_code', 'web_browse']);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  const toggleTool = (id: string) => {
    setTools((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreate = async () => {
    if (!name.trim()) return;
    setSaving(true);
    setErr(null);
    try {
      await api.createCustomSubagent({
        name: name.trim(),
        role: role.trim(),
        color,
        preferred_model: model.trim() || 'auto',
        system_prompt: systemPrompt.trim(),
        tools: tools.length ? tools : ['search_code'],
      });
      await onCreated();
      setName('');
      onClose();
    } catch (e: any) {
      setErr(e.message || 'Could not create custom subagent');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl v-canvas border v-border shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b v-border v-rail flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold v-text">Custom Subagent Builder</h3>
              <p className="text-[11px] v-text-muted">Saved to Supabase & spawnable in any Multi-Agent Swarm</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg v-text-muted hover:v-text">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {err && (
            <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
              {err}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] uppercase font-semibold v-text-muted mb-1">Agent Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Security Sentinel"
                className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase font-semibold v-text-muted mb-1">Specialist Role</label>
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Security & API Auditor"
                className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] uppercase font-semibold v-text-muted mb-1">Preferred Model</label>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="auto / deepseek-r1 / claude-sonnet-4-6"
                className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs font-mono v-text outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] uppercase font-semibold v-text-muted mb-1">Node Accent Color</label>
              <div className="flex items-center gap-2 pt-1.5">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c}
                    onClick={() => setColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full transition ${color === c ? 'ring-2 ring-white scale-110' : 'opacity-70 hover:opacity-100'}`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] uppercase font-semibold v-text-muted mb-1.5 flex items-center gap-1">
              <Wrench className="w-3 h-3 text-emerald-400" /> Assigned Tools
            </label>
            <div className="flex flex-wrap gap-1.5">
              {TOOL_OPTIONS.map((t) => {
                const on = tools.includes(t.id);
                return (
                  <button
                    key={t.id}
                    onClick={() => toggleTool(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] border transition ${
                      on
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-400 font-medium'
                        : 'v-surface v-border v-text-muted'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[11px] uppercase font-semibold v-text-muted mb-1">System Instructions</label>
            <textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded-xl v-surface border v-border text-xs v-text outline-none focus:border-emerald-500 resize-none"
            />
          </div>
        </div>

        <div className="px-5 py-3 border-t v-border v-rail flex justify-end gap-2">
          <button onClick={onClose} className="px-3.5 py-2 rounded-xl v-surface border v-border text-xs v-text-sub">
            Cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={saving || !name.trim()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Subagent'}
          </button>
        </div>
      </div>
    </div>
  );
};
