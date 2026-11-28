import React, { useState } from 'react';
import {
  MessageSquare,
  Briefcase,
  TerminalSquare,
  Network,
  FolderKanban,
  Blocks,
  Brain,
  Sparkles,
  Plus,
  Search,
  Settings,
  Sun,
  Moon,
  Trash2,
  PanelLeftClose,
  PanelLeftOpen,
  PlugZap,
  Database,
} from 'lucide-react';
import { AppMode, Conversation, ProviderConfig } from '../types';

interface SidebarProps {
  mode: AppMode;
  setMode: (m: AppMode) => void;
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (c: Conversation) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  activeProvider: ProviderConfig | undefined;
  onOpenSettings: () => void;
  runningAgentsCount: number;
  supabaseConnected: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  mode,
  setMode,
  collapsed,
  setCollapsed,
  theme,
  toggleTheme,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  activeProvider,
  onOpenSettings,
  runningAgentsCount,
  supabaseConnected,
}) => {
  const [search, setSearch] = useState('');

  const primaryModes: Array<{ id: AppMode; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'cowork', label: 'Cowork', icon: <Briefcase className="w-4 h-4" /> },
    { id: 'code', label: 'Code', icon: <TerminalSquare className="w-4 h-4" /> },
    { id: 'agents', label: 'Agents', icon: <Network className="w-4 h-4" />, badge: runningAgentsCount },
  ];

  const workspaceTabs: Array<{ id: AppMode; label: string; icon: React.ReactNode }> = [
    { id: 'projects', label: 'Projects', icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'artifacts', label: 'Artifacts', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'mcp', label: 'MCP & REA', icon: <Blocks className="w-4 h-4" /> },
    { id: 'memory', label: 'Memory', icon: <Brain className="w-4 h-4" /> },
  ];

  const filteredConvs = conversations.filter((c) =>
    !search.trim() || c.title.toLowerCase().includes(search.toLowerCase()),
  );

  if (collapsed) {
    return (
      <aside className="w-16 shrink-0 v-rail border-r flex flex-col items-center py-3 gap-2 select-none">
        <button
          onClick={() => setCollapsed(false)}
          title="Expand Sidebar"
          className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 flex items-center justify-center transition"
        >
          <PanelLeftOpen className="w-5 h-5" />
        </button>
        <button
          onClick={onNewChat}
          title="New Chat"
          className="w-10 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition shadow-sm"
        >
          <Plus className="w-5 h-5" />
        </button>
        <div className="w-8 h-px bg-emerald-500/20 my-1" />
        {primaryModes.map((m) => (
          <button
            key={m.id}
            onClick={() => setMode(m.id)}
            title={m.label}
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition ${
              mode === m.id
                ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40'
                : 'v-text-sub hover:bg-emerald-500/10'
            }`}
          >
            {m.icon}
            {m.badge && m.badge > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
            ) : null}
          </button>
        ))}
        <div className="flex-1" />
        <button
          onClick={toggleTheme}
          title="Toggle Theme"
          className="w-10 h-10 rounded-xl v-text-sub hover:bg-emerald-500/10 flex items-center justify-center"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          onClick={onOpenSettings}
          title="FreeLLMAPI & Providers"
          className="w-10 h-10 rounded-xl v-text-sub hover:bg-emerald-500/10 flex items-center justify-center"
        >
          <Settings className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="w-[272px] shrink-0 v-rail border-r flex flex-col h-full select-none">
      {/* Brand Top Header */}
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-700 flex items-center justify-center shadow-md shadow-emerald-950/40">
            <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.1">
              <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-serif font-semibold text-base tracking-tight v-text">Verdant</span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                MAX
              </span>
            </div>
            <p className="text-[10px] v-text-muted leading-none mt-0.5">Emerald Claude Desktop</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light Sage' : 'Switch to Dark Emerald'}
            className="p-1.5 rounded-lg v-text-muted hover:text-emerald-400 hover:bg-emerald-500/10 transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setCollapsed(true)}
            title="Collapse Sidebar"
            className="p-1.5 rounded-lg v-text-muted hover:text-emerald-400 hover:bg-emerald-500/10 transition"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary 4-Mode Claude Desktop Switcher (Chat · Cowork · Code · Agents) */}
      <div className="px-3 pb-2">
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl v-surface border">
          {primaryModes.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`relative flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition ${
                  active
                    ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-950/30'
                    : 'v-text-sub hover:bg-emerald-500/10 hover:text-emerald-400'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
                {m.badge && m.badge > 0 ? (
                  <span className="ml-0.5 flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-200 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-300" />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* New Chat Button */}
      <div className="px-3 pb-2">
        <button
          onClick={onNewChat}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/25 text-xs font-semibold transition"
        >
          <Plus className="w-4 h-4" />
          New Chat
        </button>
      </div>

      {/* Secondary Claude Max Navigation (Projects, Artifacts, MCP & REA, Memory) */}
      <div className="px-3 pb-2 space-y-0.5">
        {workspaceTabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setMode(t.id)}
            className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
              mode === t.id
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'v-text-sub hover:bg-emerald-500/10 hover:text-emerald-300'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.id === 'mcp' && (
              <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-mono">
                REA
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="mx-3 my-1.5 h-px bg-emerald-500/15" />

      {/* Recent Conversations */}
      <div className="px-3 pb-1.5 flex items-center gap-1.5">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 v-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats..."
            className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg v-surface border outline-none focus:border-emerald-500/60 v-text placeholder:text-emerald-500/40"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider v-text-muted">
          Recents ({filteredConvs.length})
        </div>
        {filteredConvs.length === 0 ? (
          <div className="px-3 py-4 text-xs v-text-muted text-center">
            No conversations yet. Start a chat!
          </div>
        ) : (
          filteredConvs.map((c) => {
            const selected = mode === 'chat' && activeConversationId === c.id;
            return (
              <div
                key={c.id}
                onClick={() => onSelectConversation(c)}
                className={`group flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition ${
                  selected
                    ? 'bg-emerald-500/18 text-emerald-300 font-medium'
                    : 'v-text-sub hover:bg-emerald-500/10'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" />
                <span className="truncate flex-1">{c.title}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteConversation(c.id);
                  }}
                  title="Delete chat"
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-500/20 hover:text-red-400 transition"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Gateway / FreeLLMAPI & Supabase Status Card */}
      <div className="p-2.5 border-t v-border space-y-1.5">
        <button
          onClick={onOpenSettings}
          className="w-full text-left p-2.5 rounded-xl v-surface border hover:border-emerald-500/50 transition group"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
              <PlugZap className="w-3.5 h-3.5" />
              {activeProvider?.kind === 'freellmapi' ? 'FreeLLMAPI Gateway' : 'LLM Provider'}
            </span>
            <Settings className="w-3.5 h-3.5 v-text-muted group-hover:text-emerald-400 transition" />
          </div>
          <div className="text-xs font-medium v-text truncate">
            {activeProvider?.name || 'Verdant Local Engine'}
          </div>
          <div className="flex items-center justify-between mt-1 text-[10px] v-text-muted font-mono">
            <span className="truncate max-w-[140px]">{activeProvider?.default_model || 'auto'}</span>
            <span className="flex items-center gap-1 text-emerald-400">
              <Database className="w-2.5 h-2.5" />
              {supabaseConnected ? 'Synced' : 'Local'}
            </span>
          </div>
        </button>
      </div>
    </aside>
  );
};
