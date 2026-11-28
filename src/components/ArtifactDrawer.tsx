import React, { useState, useEffect } from 'react';
import {
  X,
  Eye,
  Code2,
  Copy,
  Check,
  Download,
  FolderOutput,
  Maximize2,
  Minimize2,
  Pencil,
  Save,
  Sparkles,
  Send,
} from 'lucide-react';
import { Artifact } from '../types';
import { api } from '../lib/api';

interface ArtifactDrawerProps {
  artifact: Artifact | null;
  artifactsList: Artifact[];
  onSelect: (a: Artifact) => void;
  onUpdated: (a: Artifact) => void;
  onAskIterate?: (instruction: string, artifact: Artifact) => void;
  onClose: () => void;
  workspacePath: string;
}

export const ArtifactDrawer: React.FC<ArtifactDrawerProps> = ({
  artifact,
  artifactsList,
  onSelect,
  onUpdated,
  onAskIterate,
  onClose,
  workspacePath,
}) => {
  const [tab, setTab] = useState<'preview' | 'code' | 'edit'>('preview');
  const [draftContent, setDraftContent] = useState('');
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingDb, setSavingDb] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [iterateInput, setIterateInput] = useState('');

  useEffect(() => {
    if (artifact) {
      setDraftContent(artifact.content);
      setSavedPath(null);
      setErrMsg(null);
      const previewable = ['html', 'svg', 'mermaid', 'react', 'markdown'].includes(artifact.artifact_type);
      setTab(previewable ? 'preview' : 'code');
    }
  }, [artifact?.id]);

  useEffect(() => {
    if (artifact) setDraftContent(artifact.content);
  }, [artifact?.content]);

  if (!artifact) return null;

  const canPreview = ['html', 'svg', 'mermaid', 'react', 'markdown'].includes(artifact.artifact_type);

  const ensurePersisted = async (contentOverride?: string): Promise<Artifact> => {
    if (!artifact.id.startsWith('inline-')) return artifact;
    const created = await api.createArtifact({
      conversation_id: artifact.conversation_id || null,
      title: artifact.title,
      artifact_type: artifact.artifact_type,
      language: artifact.language || 'text',
      content: contentOverride ?? artifact.content,
    });
    onUpdated(created);
    return created;
  };

  const handleCopy = async () => {
    try { await navigator.clipboard.writeText(artifact.content); } catch {}
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = { html: 'html', svg: 'svg', react: 'tsx', mermaid: 'mmd', markdown: 'md' };
    const ext = extMap[artifact.artifact_type] || artifact.language || 'txt';
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToWorkspace = async () => {
    setSaving(true);
    setSavedPath(null);
    setErrMsg(null);
    try {
      const target = await ensurePersisted();
      const res = await api.saveArtifactToWorkspace(target.id, workspacePath);
      setSavedPath(res.path);
    } catch (e: any) {
      setErrMsg(e.message || 'Could not save to workspace (cloud serverless filesystem is read-only — use Download instead).');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInlineEdit = async () => {
    setSavingDb(true);
    setErrMsg(null);
    try {
      if (artifact.id.startsWith('inline-')) {
        await ensurePersisted(draftContent);
      } else {
        const updated = await api.updateArtifact(artifact.id, { title: artifact.title, content: draftContent });
        onUpdated(updated);
      }
      setTab(canPreview ? 'preview' : 'code');
    } catch (e: any) {
      setErrMsg(e.message || 'Failed to save changes');
    } finally {
      setSavingDb(false);
    }
  };

  const buildPreviewDoc = () => {
    const content = tab === 'edit' ? draftContent : artifact.content;
    if (artifact.artifact_type === 'html') return content;
    if (artifact.artifact_type === 'svg') {
      return `<!doctype html><html><body style="margin:0;background:#faf9f5;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;">${content}</body></html>`;
    }
    if (artifact.artifact_type === 'mermaid') {
      return `<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"></script></head><body style="margin:0;background:#faf9f5;padding:28px;font-family:Inter,sans-serif;display:flex;justify-content:center;"><pre class="mermaid">${content.replace(/</g, '&lt;')}</pre><script>mermaid.initialize({startOnLoad:true,theme:'neutral'});</script></body></html>`;
    }
    return `<!doctype html><html><body style="margin:0;background:#faf9f5;color:#1a1918;font-family:Inter,system-ui,sans-serif;padding:28px;line-height:1.6;"><pre style="white-space:pre-wrap;font-family:JetBrains Mono,monospace;font-size:13px;background:#ffffff;border:1px solid #e5e4de;padding:18px;border-radius:12px;">${content.replace(/</g, '&lt;')}</pre></body></html>`;
  };

  return (
    <div
      className={`${
        fullscreen ? 'fixed inset-3 z-50 rounded-2xl shadow-2xl border v-border' : 'w-[46%] min-w-[400px] border-l v-border'
      } h-full v-surface flex flex-col overflow-hidden`}
    >
      {/* Crisp Claude Artifact Header */}
      <div className="px-4 py-2.5 border-b v-border v-rail flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold v-text truncate">{artifact.title}</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono v-elevated v-text-muted">
                v{artifact.version || 1}
              </span>
            </div>
            <div className="text-[10.5px] v-text-muted font-mono">
              {artifact.artifact_type.toUpperCase()} · {artifact.language || 'text'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {artifactsList.length > 1 && (
            <select
              value={artifact.id}
              onChange={(e) => {
                const found = artifactsList.find((x) => x.id === e.target.value);
                if (found) onSelect(found);
              }}
              className="text-[11px] px-2 py-1 rounded-lg v-surface border v-border v-text max-w-[130px] outline-none"
            >
              {artifactsList.map((a) => (
                <option key={a.id} value={a.id}>{a.title}</option>
              ))}
            </select>
          )}
          <button
            onClick={() => setFullscreen((f) => !f)}
            className="p-1.5 rounded-lg v-text-muted hover:v-text hover:bg-black/5 dark:hover:bg-white/5"
            title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button onClick={onClose} className="p-1.5 rounded-lg v-text-muted hover:v-text hover:bg-black/5 dark:hover:bg-white/5">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mode Switcher & Actions */}
      <div className="px-4 py-2 border-b v-border flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center p-0.5 rounded-lg v-rail border v-border text-[11px]">
          {canPreview && (
            <button
              onClick={() => setTab('preview')}
              className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition ${
                tab === 'preview' ? 'v-surface shadow-sm v-text' : 'v-text-muted hover:v-text'
              }`}
            >
              <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Preview
            </button>
          )}
          <button
            onClick={() => setTab('code')}
            className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition ${
              tab === 'code' ? 'v-surface shadow-sm v-text' : 'v-text-muted hover:v-text'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" /> Code
          </button>
          <button
            onClick={() => setTab('edit')}
            className={`px-2.5 py-1 rounded-md font-medium flex items-center gap-1 transition ${
              tab === 'edit' ? 'v-surface shadow-sm v-text' : 'v-text-muted hover:v-text'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {tab === 'edit' && (
            <button
              onClick={handleSaveInlineEdit}
              disabled={savingDb}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium flex items-center gap-1"
            >
              <Save className="w-3 h-3" /> {savingDb ? 'Saving...' : 'Save v' + ((artifact.version || 1) + 1)}
            </button>
          )}
          <button
            onClick={handleCopy}
            className="px-2 py-1 rounded-lg v-rail border v-border hover:v-border-strong text-[11px] v-text-sub flex items-center gap-1"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            onClick={handleDownload}
            className="px-2 py-1 rounded-lg v-rail border v-border hover:v-border-strong text-[11px] v-text-sub flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> Download
          </button>
          <button
            onClick={handleSaveToWorkspace}
            disabled={saving}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium flex items-center gap-1"
          >
            <FolderOutput className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>

      {savedPath && (
        <div className="px-4 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300 font-mono">
          Saved to workspace: {savedPath}
        </div>
      )}
      {errMsg && (
        <div className="px-4 py-1.5 bg-red-500/10 border-b border-red-500/30 text-[11px] text-red-700 dark:text-red-300">
          {errMsg}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-hidden">
        {tab === 'preview' && canPreview ? (
          <iframe
            title={artifact.title}
            sandbox="allow-scripts"
            srcDoc={buildPreviewDoc()}
            className="w-full h-full border-0 bg-[#faf9f5]"
          />
        ) : tab === 'edit' ? (
          <textarea
            value={draftContent}
            onChange={(e) => setDraftContent(e.target.value)}
            spellCheck={false}
            className="w-full h-full p-4 bg-[#1e1e1c] text-[#f0efe9] font-mono text-xs leading-relaxed outline-none resize-none"
          />
        ) : (
          <pre className="w-full h-full p-4 overflow-auto bg-[#1e1e1c] text-[#f0efe9] font-mono text-xs leading-relaxed">
            {artifact.content}
          </pre>
        )}
      </div>

      {/* Inline "Ask Verdant to modify this artifact" bar */}
      {onAskIterate && (
        <div className="p-2.5 border-t v-border v-rail flex items-center gap-2 shrink-0">
          <input
            value={iterateInput}
            onChange={(e) => setIterateInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && iterateInput.trim()) {
                onAskIterate(iterateInput.trim(), artifact);
                setIterateInput('');
              }
            }}
            placeholder="Ask Verdant to update or improve this artifact..."
            className="flex-1 px-3 py-1.5 rounded-xl v-surface border v-border focus:border-emerald-500 text-xs v-text outline-none"
          />
          <button
            onClick={() => {
              if (!iterateInput.trim()) return;
              onAskIterate(iterateInput.trim(), artifact);
              setIterateInput('');
            }}
            disabled={!iterateInput.trim()}
            className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
