import React, { useState, useEffect, useCallback } from 'react';
import {
  AgentRun,
  AppMode,
  Artifact,
  Conversation,
  CoworkTask,
  CustomSubagent,
  McpServer,
  Memory,
  Message,
  Project,
  PromptTemplate,
  ProviderConfig,
  WritingStyle,
} from './types';
import { api } from './lib/api';
import { Sidebar, ClaudeEmeraldLogo } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { ArtifactDrawer } from './components/ArtifactDrawer';
import { CoworkView } from './components/CoworkView';
import { CodeView } from './components/CodeView';
import { MultiAgentInspector } from './components/MultiAgentInspector';
import { ManagementPanel } from './components/ManagementPanel';
import { SettingsModal } from './components/SettingsModal';
import { CommandPalette } from './components/CommandPalette';

export default function App() {
  const [mode, setMode] = useState<AppMode>('chat');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setThemeState] = useState<'dark' | 'light'>('light');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<string>('general');
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServer[]>([]);
  const [coworkTasks, setCoworkTasks] = useState<CoworkTask[]>([]);
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([]);
  const [customSubagents, setCustomSubagents] = useState<CustomSubagent[]>([]);
  const [styles, setStyles] = useState<WritingStyle[]>([]);
  const [prompts, setPrompts] = useState<PromptTemplate[]>([]);
  const [profile, setProfile] = useState({ displayName: 'User', role: 'Builder', plan: 'Max' });
  const [capabilities, setCapabilities] = useState<Record<string, boolean>>({});
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [activeArtifact, setActiveArtifact] = useState<Artifact | null>(null);
  const [reaDoctorInfo, setReaDoctorInfo] = useState<any>(null);
  const [workspacePath, setWorkspacePath] = useState('/home/user/workspace');
  const [codeTargetFile, setCodeTargetFile] = useState<string | null>(null);
  const [externalDraft, setExternalDraft] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  const notify = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
    setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3200);
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await api.bootstrap();
      setProviders(data.providers || []);
      setProjects(data.projects || []);
      setConversations(data.conversations || []);
      setMemories(data.memories || []);
      setMcpServers(data.mcpServers || []);
      setCoworkTasks(data.coworkTasks || []);
      setAgentRuns(data.agentRuns || []);
      setArtifacts(data.artifacts || []);
      setCustomSubagents(data.customSubagents || []);
      setStyles(data.styles || []);
      setPrompts(data.prompts || []);
      setReaDoctorInfo(data.rea || null);
      if (data.settings?.theme?.mode) setThemeState(data.settings.theme.mode);
      if (data.settings?.workspace?.path) setWorkspacePath(data.settings.workspace.path);
      if (data.settings?.profile) setProfile(data.settings.profile);
      if (data.settings?.capabilities) setCapabilities(data.settings.capabilities);
    } catch (e) {
      console.error('Bootstrap error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadBootstrap(); }, [loadBootstrap]);
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);

  // Authentic Claude Desktop Global Keyboard Shortcuts (⌘K, ⌘N, ⌘/)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
      } else if (e.key === '/') {
        e.preventDefault();
        setSettingsTab('shortcuts');
        setSettingsOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const setTheme = async (next: 'light' | 'dark') => {
    setThemeState(next);
    api.saveSetting('theme', { mode: next, accent: 'emerald' }).catch(() => {});
  };

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  const openSettings = (tab = 'general') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const handleSelectConversation = async (c: Conversation) => {
    setActiveConversation(c);
    setMode('chat');
    try { setMessages(await api.getMessages(c.id)); } catch { setMessages([]); }
  };

  const handleNewChat = () => {
    setActiveConversation(null);
    setMessages([]);
    setActiveArtifact(null);
    setMode('chat');
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await api.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversation?.id === id) { setActiveConversation(null); setMessages([]); }
      notify('Conversation deleted');
    } catch (e: any) {
      notify(e.message || 'Delete failed', 'error');
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    try {
      const updated = await api.updateConversation(id, { title });
      setConversations((prev) => prev.map((c) => (c.id === id ? updated : c)));
      if (activeConversation?.id === id) setActiveConversation(updated);
      notify('Chat renamed ✓');
    } catch (e: any) {
      notify(e.message || 'Rename failed', 'error');
    }
  };

  const handleTogglePinConversation = async (id: string, pinned: boolean) => {
    try {
      const updated = await api.updateConversation(id, { pinned });
      setConversations((prev) => prev.map((c) => (c.id === id ? updated : c)));
      if (activeConversation?.id === id) setActiveConversation(updated);
      notify(pinned ? 'Chat starred ★' : 'Removed from starred');
    } catch (e: any) {
      notify(e.message || 'Could not update star', 'error');
    }
  };

  const handleExportConversation = async (id: string) => {
    try {
      const data = await api.exportConversation(id, 'md');
      const blob = new Blob([data.markdown || ''], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = data.filename || 'verdant-chat.md';
      a.click();
      URL.revokeObjectURL(url);
      notify(`Exported ${data.filename || 'chat.md'} ✓`);
    } catch (e: any) {
      notify(e.message || 'Export failed', 'error');
    }
  };

  const handleOpenArtifactById = async (id: string) => {
    const found = artifacts.find((a) => a.id === id);
    if (found) { setActiveArtifact(found); return; }
    const fresh = await api.getArtifacts();
    setArtifacts(fresh);
    const hit = fresh.find((a: Artifact) => a.id === id);
    if (hit) setActiveArtifact(hit);
  };

  const handleOpenCodeAsArtifact = async (code: string, lang: string) => {
    const type: Artifact['artifact_type'] =
      lang === 'html' ? 'html' : lang === 'svg' ? 'svg' : lang === 'mermaid' ? 'mermaid' : lang === 'jsx' || lang === 'tsx' ? 'react' : 'code';
    const temp: Artifact = {
      id: `inline-${Date.now()}`,
      conversation_id: activeConversation?.id || null,
      title: `${lang.toUpperCase()} Artifact`,
      artifact_type: type,
      language: lang,
      content: code,
      version: 1,
    };
    setActiveArtifact(temp);
    try {
      const saved = await api.createArtifact({
        conversation_id: activeConversation?.id || null,
        title: temp.title,
        artifact_type: temp.artifact_type,
        language: temp.language,
        content: temp.content,
      });
      setActiveArtifact(saved);
      setArtifacts((prev) => [saved, ...prev.filter((a) => a.id !== saved.id)]);
    } catch {}
  };

  const handleSaveToMemory = async (content: string) => {
    try {
      await api.createMemory({ category: 'chat-insight', content, source: 'chat' });
      await loadBootstrap();
      notify('Saved insight to persistent Memory ✓');
    } catch (e: any) {
      notify(e.message || 'Could not save to memory', 'error');
    }
  };

  const handleDispatchSwarm = async (mission: string, targetPath?: string) => {
    setMode('agents');
    try {
      const run = await api.launchAgentRun({
        title: mission.slice(0, 68),
        mission,
        mode: 'agents',
        workspacePath,
        targetInspectPath: targetPath || '/home/user/rea',
        autonomyMode: 'autonomous',
      });
      await loadBootstrap();
      setSelectedRunId(run.id);
      notify('Multi-Agent Swarm launched ✓');
    } catch (e: any) {
      notify(e.message || 'Could not launch swarm', 'error');
    }
  };

  const activeProvider = providers.find((p) => p.is_active) || providers[0];
  const runningAgentsCount = agentRuns.filter((r) => r.status === 'running').length;

  if (loading) {
    return (
      <div className="h-screen w-screen v-canvas flex flex-col items-center justify-center gap-3">
        <ClaudeEmeraldLogo className="w-10 h-10 text-emerald-600 animate-pulse" />
        <div className="font-serif text-xl v-text">Verdant</div>
        <div className="text-xs v-text-muted">Loading workspace, memory & tools...</div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden v-canvas">
      <Sidebar
        mode={mode}
        setMode={setMode}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        theme={theme}
        toggleTheme={toggleTheme}
        conversations={conversations}
        activeConversationId={activeConversation?.id || null}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onRenameConversation={handleRenameConversation}
        onTogglePinConversation={handleTogglePinConversation}
        onExportConversation={handleExportConversation}
        activeProvider={activeProvider}
        onOpenSettings={() => openSettings('general')}
        onOpenSearch={() => setPaletteOpen(true)}
        runningAgentsCount={runningAgentsCount}
        displayName={profile.displayName}
      />

      <main className="flex-1 flex min-w-0 h-full overflow-hidden">
        {mode === 'chat' && (
          <>
            <ChatView
              conversation={activeConversation}
              messages={messages}
              setMessages={setMessages}
              providers={providers}
              activeProvider={activeProvider}
              projects={projects}
              memories={memories}
              styles={styles}
              prompts={prompts}
              capabilities={capabilities}
              workspacePath={workspacePath}
              displayName={profile.displayName}
              externalDraft={externalDraft}
              clearExternalDraft={() => setExternalDraft(null)}
              onConversationCreated={(c) => {
                setActiveConversation(c);
                setConversations((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
              }}
              onConversationUpdated={(c) => {
                setActiveConversation(c);
                setConversations((prev) => prev.map((x) => (x.id === c.id ? c : x)));
              }}
              onArtifactCreated={(a) => {
                setArtifacts((prev) => [a, ...prev.filter((x) => x.id !== a.id)]);
                setActiveArtifact(a);
              }}
              onOpenArtifactById={handleOpenArtifactById}
              onOpenCodeAsArtifact={handleOpenCodeAsArtifact}
              onSaveToMemory={handleSaveToMemory}
              onDispatchSwarm={(m) => handleDispatchSwarm(m)}
              onOpenSettings={openSettings}
              onExportConversation={handleExportConversation}
              onNotify={notify}
            />
            {activeArtifact && (
              <ArtifactDrawer
                artifact={activeArtifact}
                artifactsList={artifacts}
                onSelect={setActiveArtifact}
                onUpdated={(updated) => {
                  setActiveArtifact(updated);
                  setArtifacts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
                }}
                onAskIterate={(instruction, art) => {
                  setExternalDraft(`Update artifact "${art.title}" (${art.artifact_type}): ${instruction}`);
                }}
                onClose={() => setActiveArtifact(null)}
                workspacePath={workspacePath}
              />
            )}
          </>
        )}

        {mode === 'cowork' && (
          <CoworkView
            tasks={coworkTasks}
            workspacePath={workspacePath}
            setWorkspacePath={setWorkspacePath}
            onRefresh={loadBootstrap}
            onInspectRun={(runId) => { setSelectedRunId(runId); setMode('agents'); }}
            onOpenFileInCode={(filePath) => { setCodeTargetFile(filePath); setMode('code'); }}
          />
        )}

        {mode === 'code' && (
          <CodeView
            workspacePath={workspacePath}
            setWorkspacePath={setWorkspacePath}
            initialFilePath={codeTargetFile}
            activeProvider={activeProvider}
            onDispatchSwarm={handleDispatchSwarm}
          />
        )}

        {mode === 'agents' && (
          <MultiAgentInspector
            runs={agentRuns}
            selectedRunId={selectedRunId}
            setSelectedRunId={setSelectedRunId}
            workspacePath={workspacePath}
            customSubagents={customSubagents}
            onRefreshRuns={loadBootstrap}
            onOpenFileInCode={(filePath) => { setCodeTargetFile(filePath); setMode('code'); }}
          />
        )}

        {['projects', 'memory', 'artifacts', 'mcp'].includes(mode) && (
          <>
            <ManagementPanel
              mode={mode}
              projects={projects}
              memories={memories}
              mcpServers={mcpServers}
              artifacts={artifacts}
              reaDoctorInfo={reaDoctorInfo}
              onRefresh={loadBootstrap}
              onOpenArtifact={(a) => setActiveArtifact(a)}
              onSelectWorkspace={(p) => { setWorkspacePath(p); setMode('code'); }}
            />
            {mode === 'artifacts' && activeArtifact && (
              <ArtifactDrawer
                artifact={activeArtifact}
                artifactsList={artifacts}
                onSelect={setActiveArtifact}
                onUpdated={(updated) => {
                  setActiveArtifact(updated);
                  setArtifacts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
                }}
                onClose={() => setActiveArtifact(null)}
                workspacePath={workspacePath}
              />
            )}
          </>
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        setTheme={setTheme}
        profile={profile}
        capabilities={capabilities}
        providers={providers}
        styles={styles}
        prompts={prompts}
        onRefresh={loadBootstrap}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        conversations={conversations}
        projects={projects}
        artifacts={artifacts}
        prompts={prompts}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onSetMode={setMode}
        onOpenArtifact={(a) => { setActiveArtifact(a); setMode('artifacts'); }}
        onUsePrompt={(prompt) => { setMode('chat'); setExternalDraft(prompt); }}
        onOpenSettings={() => openSettings('general')}
      />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-medium flex items-center gap-2 transition-all ${
            toast.tone === 'success'
              ? 'v-surface border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-600 text-white border-red-500'
          }`}
        >
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
