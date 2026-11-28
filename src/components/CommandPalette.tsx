import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  MessageSquare,
  FolderKanban,
  Sparkles,
  Plus,
  Settings,
  Terminal,
  Briefcase,
  Network,
  Command,
  X,
  Star,
} from 'lucide-react';
import { AppMode, Artifact, Conversation, Project, PromptTemplate } from '../types';
import { api } from '../lib/api';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  conversations: Conversation[];
  projects: Project[];
  artifacts: Artifact[];
  prompts: PromptTemplate[];
  onSelectConversation: (c: Conversation) => void;
  onNewChat: () => void;
  onSetMode: (m: AppMode) => void;
  onOpenArtifact: (a: Artifact) => void;
  onUsePrompt: (prompt: string) => void;
  onOpenSettings: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  conversations,
  projects,
  artifacts,
  prompts,
  onSelectConversation,
  onNewChat,
  onSetMode,
  onOpenArtifact,
  onUsePrompt,
  onOpenSettings,
}) => {
  const [query, setQuery] = useState('');
  const [remoteHits, setRemoteHits] = useState<{ conversations: Conversation[]; messages: any[] }>({
    conversations: [],
    messages: [],
  });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setRemoteHits({ conversations: [], messages: [] });
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setRemoteHits({ conversations: [], messages: [] });
      return;
    }
    const timer = setTimeout(() => {
      api.searchConversations(query.trim()).then(setRemoteHits).catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filteredConvs = conversations.filter((c) => !q || c.title.toLowerCase().includes(q)).slice(0, 6);
  const filteredProjects = projects.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 4);
  const filteredArtifacts = artifacts.filter((a) => !q || a.title.toLowerCase().includes(q)).slice(0, 4);
  const filteredPrompts = prompts
    .filter((p) => !q || p.title.toLowerCase().includes(q) || p.slash_command.toLowerCase().includes(q))
    .slice(0, 5);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl v-surface border v-border shadow-2xl overflow-hidden flex flex-col max-h-[70vh]"
      >
        <div className="px-4 py-3 border-b v-border flex items-center gap-3">
          <Search className="w-4 h-4 v-text-muted shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && onClose()}
            placeholder="Search chats, messages, projects, artifacts, or slash commands..."
            className="flex-1 bg-transparent text-sm v-text placeholder:text-[#8a8882] outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded v-elevated v-text-muted border v-border">ESC</kbd>
          <button onClick={onClose} className="p-1 rounded-md v-text-muted hover:v-text">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-3">
          {/* Quick Actions */}
          {!q && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider v-text-muted">Quick Actions</div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  onClick={() => { onNewChat(); onClose(); }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium v-text text-left"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> New Chat
                </button>
                <button
                  onClick={() => { onSetMode('cowork'); onClose(); }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium v-text text-left"
                >
                  <Briefcase className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Open Cowork
                </button>
                <button
                  onClick={() => { onSetMode('code'); onClose(); }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium v-text text-left"
                >
                  <Terminal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Open Claude Code
                </button>
                <button
                  onClick={() => { onSetMode('agents'); onClose(); }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium v-text text-left"
                >
                  <Network className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Multi-Agent Inspector
                </button>
                <button
                  onClick={() => { onOpenSettings(); onClose(); }}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium v-text text-left col-span-2"
                >
                  <Settings className="w-3.5 h-3.5 v-text-muted" /> Open Settings, Styles & LLM Providers
                </button>
              </div>
            </div>
          )}

          {/* Conversations */}
          {filteredConvs.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider v-text-muted">Chats</div>
              {filteredConvs.map((c) => (
                <button
                  key={c.id}
                  onClick={() => { onSelectConversation(c); onClose(); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left"
                >
                  {c.pinned ? (
                    <Star className="w-3.5 h-3.5 text-emerald-600 fill-emerald-600 shrink-0" />
                  ) : (
                    <MessageSquare className="w-3.5 h-3.5 v-text-muted shrink-0" />
                  )}
                  <span className="text-xs v-text truncate flex-1">{c.title}</span>
                  <span className="text-[10px] v-text-muted font-mono">{c.model}</span>
                </button>
              ))}
            </div>
          )}

          {/* Message Content Matches */}
          {remoteHits.messages.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider v-text-muted">Matching Messages</div>
              {remoteHits.messages.slice(0, 5).map((m) => {
                const parentConv = conversations.find((c) => c.id === m.conversation_id);
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      if (parentConv) onSelectConversation(parentConv);
                      onClose();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 space-y-0.5"
                  >
                    <div className="text-[11px] font-medium v-text truncate">{parentConv?.title || 'Conversation'}</div>
                    <div className="text-[11px] v-text-muted line-clamp-1">{m.content}</div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Slash Prompts */}
          {filteredPrompts.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider v-text-muted">Prompt Library</div>
              {filteredPrompts.map((p) => (
                <button
                  key={p.id}
                  onClick={() => { onUsePrompt(p.prompt); onClose(); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left"
                >
                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
                    {p.slash_command}
                  </span>
                  <span className="text-xs v-text truncate flex-1">{p.title}</span>
                </button>
              ))}
            </div>
          )}

          {/* Projects & Artifacts */}
          {(filteredProjects.length > 0 || filteredArtifacts.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {filteredProjects.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider v-text-muted">Projects</div>
                  {filteredProjects.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => { onSetMode('projects'); onClose(); }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left"
                    >
                      <FolderKanban className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-xs v-text truncate">{p.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {filteredArtifacts.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider v-text-muted">Artifacts</div>
                  {filteredArtifacts.map((a) => (
                    <button
                      key={a.id}
                      onClick={() => { onOpenArtifact(a); onClose(); }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-xs v-text truncate">{a.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t v-border v-rail flex items-center justify-between text-[11px] v-text-muted">
          <span className="flex items-center gap-1.5"><Command className="w-3 h-3" /> Quick Switcher</span>
          <span>⌘K Search · ⌘N New Chat · ⌘/ Shortcuts</span>
        </div>
      </div>
    </div>
  );
};
