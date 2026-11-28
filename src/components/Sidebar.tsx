import React, { useState } from 'react';
import {
  MessageSquare,
  Briefcase,
  Terminal,
  Network,
  FolderKanban,
  Sparkles,
  Brain,
  Blocks,
  Plus,
  Search,
  Settings,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  Star,
  MoreHorizontal,
  Pencil,
  Download,
  Check,
  X,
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
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onTogglePinConversation: (id: string, pinned: boolean) => Promise<void>;
  onExportConversation: (id: string) => Promise<void>;
  activeProvider: ProviderConfig | undefined;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  runningAgentsCount: number;
  displayName: string;
}

export const ClaudeEmeraldLogo: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.1">
    <path
      d="M12 2.5v19M2.5 12h19M5.2 5.2l13.6 13.6M18.8 5.2L5.2 18.8M7.6 3.4l8.8 17.2M16.4 3.4L7.6 20.6"
      strokeLinecap="round"
    />
  </svg>
);

function groupConversations(list: Conversation[]) {
  const starred: Conversation[] = [];
  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dayMs = 86400000;

  for (const c of list) {
    if (c.pinned) {
      starred.push(c);
      continue;
    }
    const ts = new Date(c.updated_at || c.created_at).getTime();
    if (ts >= startOfToday) today.push(c);
    else if (ts >= startOfToday - dayMs) yesterday.push(c);
    else if (ts >= startOfToday - 7 * dayMs) week.push(c);
    else older.push(c);
  }

  return [
    { label: 'Starred', items: starred },
    { label: 'Today', items: today },
    { label: 'Yesterday', items: yesterday },
    { label: 'Previous 7 Days', items: week },
    { label: 'Older', items: older },
  ].filter((g) => g.items.length > 0);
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
  onRenameConversation,
  onTogglePinConversation,
  onExportConversation,
  activeProvider,
  onOpenSettings,
  onOpenSearch,
  runningAgentsCount,
  displayName,
}) => {
  const [menuState, setMenuState] = useState<{ id: string; top: number; left: number } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  React.useEffect(() => {
    if (!menuState) return;
    const close = () => setMenuState(null);
    window.addEventListener('click', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('resize', close);
    };
  }, [menuState]);

  const primaryNav: Array<{ id: AppMode; label: string; icon: React.ReactNode; badge?: string }> = [
    { id: 'chat', label: 'Chats', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'projects', label: 'Projects', icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'artifacts', label: 'Artifacts', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'cowork', label: 'Cowork', icon: <Briefcase className="w-4 h-4" /> },
    { id: 'code', label: 'Code', icon: <Terminal className="w-4 h-4" /> },
    {
      id: 'agents',
      label: 'Agents',
      icon: <Network className="w-4 h-4" />,
      badge: runningAgentsCount > 0 ? String(runningAgentsCount) : undefined,
    },
    { id: 'mcp', label: 'MCP & REA', icon: <Blocks className="w-4 h-4" /> },
    { id: 'memory', label: 'Memory', icon: <Brain className="w-4 h-4" /> },
  ];

  const groups = groupConversations(conversations);

  const commitRename = async () => {
    if (editingId && editDraft.trim()) {
      await onRenameConversation(editingId, editDraft.trim());
    }
    setEditingId(null);
  };

  return (
    <aside
      className={`h-full v-rail border-r v-border flex flex-col transition-all duration-200 shrink-0 select-none ${
        collapsed ? 'w-[60px]' : 'w-[262px]'
      }`}
      onClick={() => menuState && setMenuState(null)}
    >
      {/* Top Claude Brand Header */}
      <div className="h-12 px-3 flex items-center justify-between shrink-0">
        {!collapsed && (
          <button onClick={onNewChat} className="flex items-center gap-2 group">
            <ClaudeEmeraldLogo className="w-5 h-5 text-emerald-600 dark:text-emerald-400 transition-transform group-hover:rotate-12" />
            <span className="font-serif text-[19px] font-medium tracking-tight v-text">Verdant</span>
          </button>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="p-1.5 rounded-lg v-text-muted hover:v-text hover:bg-black/5 dark:hover:bg-white/5 transition"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Primary Action: + New Chat (Emerald replaces Claude Orange!) + Search ⌘K */}
      <div className="px-2.5 pb-2 space-y-1.5 shrink-0">
        <button
          onClick={onNewChat}
          className={`w-full flex items-center gap-2 rounded-xl font-medium text-[13px] transition ${
            collapsed
              ? 'justify-center p-2 bg-emerald-600 hover:bg-emerald-700 text-white'
              : 'px-2.5 py-2 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] v-text'
          }`}
          title="New chat (⌘N)"
        >
          <span className="w-6 h-6 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          </span>
          {!collapsed && <span className="font-medium">New chat</span>}
        </button>

        {!collapsed && (
          <button
            onClick={onOpenSearch}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl v-surface border v-border hover:v-border-strong text-xs v-text-muted transition"
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              Search
            </span>
            <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded v-rail border v-border">⌘K</kbd>
          </button>
        )}
      </div>

      {/* Clean Claude Navigation Items */}
      <nav className="px-2 pb-2 space-y-0.5 shrink-0">
        {primaryNav.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setMode(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition ${
                collapsed ? 'justify-center' : ''
              } ${
                active
                  ? 'bg-black/[0.06] dark:bg-white/[0.08] v-text font-medium'
                  : 'v-text-sub hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:v-text'
              }`}
            >
              <span className={active ? 'text-emerald-600 dark:text-emerald-400' : 'v-text-muted'}>
                {item.icon}
              </span>
              {!collapsed && <span className="flex-1 text-left truncate">{item.label}</span>}
              {!collapsed && item.badge && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-600 text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Time-Grouped Conversations (Starred, Today, Yesterday, 7 Days, Older) */}
      {!collapsed ? (
        <div className="flex-1 overflow-y-auto px-2 pt-2 border-t v-border space-y-3">
          {groups.length === 0 ? (
            <div className="px-2.5 py-4 text-xs v-text-muted">Your recent chats will appear here.</div>
          ) : (
            groups.map((grp) => (
              <div key={grp.label} className="space-y-0.5">
                <div className="px-2.5 pb-0.5 text-[11px] font-medium v-text-muted flex items-center gap-1">
                  {grp.label === 'Starred' && <Star className="w-3 h-3 text-emerald-600 fill-emerald-600" />}
                  {grp.label}
                </div>
                {grp.items.map((c) => {
                  const isActive = c.id === activeConversationId && mode === 'chat';
                  const isEditing = editingId === c.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => !isEditing && onSelectConversation(c)}
                      className={`group relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12.5px] cursor-pointer transition ${
                        isActive
                          ? 'bg-black/[0.07] dark:bg-white/[0.09] v-text font-medium'
                          : 'v-text-sub hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      {isEditing ? (
                        <div className="flex-1 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            autoFocus
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename();
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            className="flex-1 min-w-0 px-1.5 py-0.5 rounded v-surface border border-emerald-500 text-xs v-text outline-none"
                          />
                          <button onClick={commitRename} className="p-0.5 text-emerald-600"><Check className="w-3.5 h-3.5" /></button>
                          <button onClick={() => setEditingId(null)} className="p-0.5 v-text-muted"><X className="w-3.5 h-3.5" /></button>
                        </div>
                      ) : (
                        <>
                          <span className="truncate flex-1">{c.title}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (menuState?.id === c.id) {
                                setMenuState(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              const menuHeight = 165;
                              const top = rect.bottom + menuHeight > window.innerHeight
                                ? Math.max(12, rect.top - menuHeight)
                                : rect.bottom + 4;
                              const left = Math.min(window.innerWidth - 175, Math.max(12, rect.right - 155));
                              setMenuState({ id: c.id, top, left });
                            }}
                            className={`${isActive || menuState?.id === c.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 v-text-muted transition`}
                            title="Chat options"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Viewport-Safe Fixed Chat Context Menu (Never Clipped!) */}
      {menuState && (() => {
        const target = conversations.find((x) => x.id === menuState.id);
        if (!target) return null;
        return (
          <div
            style={{ top: menuState.top, left: menuState.left }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-50 w-40 rounded-xl v-surface border v-border shadow-xl py-1 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                onTogglePinConversation(target.id, !target.pinned);
                setMenuState(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center gap-2"
            >
              <Star className={`w-3.5 h-3.5 ${target.pinned ? 'text-emerald-600 fill-emerald-600' : 'v-text-muted'}`} />
              {target.pinned ? 'Unstar' : 'Star'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingId(target.id);
                setEditDraft(target.title);
                setMenuState(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center gap-2"
            >
              <Pencil className="w-3.5 h-3.5 v-text-muted" /> Rename
            </button>
            <button
              type="button"
              onClick={() => {
                onExportConversation(target.id);
                setMenuState(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center gap-2"
            >
              <Download className="w-3.5 h-3.5 v-text-muted" /> Export .md
            </button>
            <div className="my-1 border-t v-border" />
            <button
              type="button"
              onClick={() => {
                onDeleteConversation(target.id);
                setMenuState(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-red-500/10 text-red-600 dark:text-red-400 flex items-center gap-2"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </div>
        );
      })()}

      {/* Authentic Claude User Profile & Settings Footer */}
      <div className="p-2 border-t v-border shrink-0">
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            <button onClick={toggleTheme} className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 v-text-sub" title="Toggle appearance">
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button onClick={onOpenSettings} className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 v-text-sub" title="Settings">
              <Settings className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition">
            <button onClick={onOpenSettings} className="flex items-center gap-2.5 flex-1 min-w-0 text-left">
              <div className="w-7 h-7 rounded-full bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {(displayName || 'U')[0].toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium v-text truncate">{displayName || 'User'}</span>
                  <span className="px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 border border-emerald-600/25">
                    Max
                  </span>
                </div>
                <div className="text-[10.5px] v-text-muted truncate">
                  {activeProvider ? `${activeProvider.name.split(' ')[0]} · ${activeProvider.default_model}` : 'Configure LLM'}
                </div>
              </div>
            </button>
            <button
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Crisp White (Light)' : 'Switch to Dark mode'}
              className="p-1.5 rounded-lg v-text-muted hover:v-text hover:bg-black/5 dark:hover:bg-white/10 transition"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={onOpenSettings}
              title="Settings, Styles & Providers"
              className="p-1.5 rounded-lg v-text-muted hover:v-text hover:bg-black/5 dark:hover:bg-white/10 transition"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
