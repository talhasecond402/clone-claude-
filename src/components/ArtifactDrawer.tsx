import React, { useState } from 'react';
import { X, Eye, Code2, Copy, Check, Download, FolderInput, Sparkles } from 'lucide-react';
import { Artifact } from '../types';
import { api } from '../lib/api';

interface ArtifactDrawerProps {
  artifact: Artifact | null;
  artifactsList: Artifact[];
  onSelect: (a: Artifact) => void;
  onClose: () => void;
  workspacePath: string;
}

export const ArtifactDrawer: React.FC<ArtifactDrawerProps> = ({
  artifact,
  artifactsList,
  onSelect,
  onClose,
  workspacePath,
}) => {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!artifact) return null;

  const canPreview = artifact.artifact_type === 'html' || artifact.artifact_type === 'svg';

  const handleCopy = () => {
    navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const ext = artifact.artifact_type === 'html' ? 'html' : artifact.artifact_type === 'svg' ? 'svg' : artifact.language || 'txt';
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveWorkspace = async () => {
    if (!artifact.id) return;
    setSaving(true);
    try {
      const res = await api.saveArtifactToWorkspace(artifact.id, workspacePath);
      setSavedPath(res.path);
    } catch (e: any) {
      alert(e.message);
    } finally {
      setSaving(false);
    }
  };

  const srcDoc =
    artifact.artifact_type === 'svg'
      ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#08120d;">${artifact.content}</body></html>`
      : artifact.content;

  return (
    <div className="w-[46%] min-w-[380px] max-w-[680px] border-l v-border v-rail flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b v-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold v-text truncate">{artifact.title}</h3>
            <p className="text-[11px] v-text-muted font-mono">
              {artifact.artifact_type.toUpperCase()} · {artifact.language}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {canPreview && (
            <div className="flex items-center p-0.5 rounded-lg v-surface border mr-1">
              <button
                onClick={() => setTab('preview')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 transition ${
                  tab === 'preview' ? 'bg-emerald-600 text-white' : 'v-text-sub hover:text-emerald-400'
                }`}
              >
                <Eye className="w-3.5 h-3.5" /> Preview
              </button>
              <button
                onClick={() => setTab('code')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 transition ${
                  tab === 'code' ? 'bg-emerald-600 text-white' : 'v-text-sub hover:text-emerald-400'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" /> Code
              </button>
            </div>
          )}
          <button onClick={handleCopy} title="Copy" className="p-1.5 rounded-lg v-text-sub hover:bg-emerald-500/10 hover:text-emerald-400">
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
          </button>
          <button onClick={handleDownload} title="Download" className="p-1.5 rounded-lg v-text-sub hover:bg-emerald-500/10 hover:text-emerald-400">
            <Download className="w-4 h-4" />
          </button>
          <button onClick={onClose} title="Close" className="p-1.5 rounded-lg v-text-sub hover:bg-emerald-500/10 hover:text-emerald-400">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Artifact switcher if multiple */}
      {artifactsList.length > 1 && (
        <div className="px-3 py-1.5 border-b v-border flex items-center gap-1.5 overflow-x-auto">
          {artifactsList.slice(0, 8).map((a) => (
            <button
              key={a.id}
              onClick={() => onSelect(a)}
              className={`px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap transition ${
                a.id === artifact.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'v-surface border v-text-sub hover:border-emerald-500/30'
              }`}
            >
              {a.title}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-hidden bg-[#060d0a]">
        {canPreview && tab === 'preview' ? (
          <iframe
            title={artifact.title}
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className="w-full h-full border-0 bg-[#08120d]"
          />
        ) : (
          <pre className="w-full h-full overflow-auto p-4 text-xs font-mono text-emerald-100 leading-relaxed">
            <code>{artifact.content}</code>
          </pre>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-2.5 border-t v-border flex items-center justify-between gap-2 text-xs">
        <span className="v-text-muted truncate">
          {savedPath ? (
            <span className="text-emerald-400 font-mono">Saved → {savedPath}</span>
          ) : (
            `Workspace: ${workspacePath}`
          )}
        </span>
        <button
          onClick={handleSaveWorkspace}
          disabled={saving}
          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1.5 transition disabled:opacity-50"
        >
          <FolderInput className="w-3.5 h-3.5" />
          {saving ? 'Saving...' : 'Save to Workspace'}
        </button>
      </div>
    </div>
  );
};
