import React, { useState, useEffect, useCallback } from 'react';
import {
  AgentRun,
  AppMode,
  Artifact,
  Conversation,
  CoworkTask,
  McpServer,
  Memory,
  Message,
  Project,
  ProviderConfig,
} from './types';
import { api } from './lib/api';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { ArtifactDrawer } from './components/ArtifactDrawer';
import { CoworkView } from './components/CoworkView';
import { CodeView } from './components/CodeView';
import { MultiAgentInspector } from './components/MultiAgentInspector';
import { ManagementPanel } from './components/ManagementPanel';
import { ProviderSettingsModal } from './components/ProviderSettingsModal';

export default function App() {
  const [mode, setMode] = useState<AppMode>('chat');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServer[]>([]);
  const [coworkTasks, setCoworkTasks] = useState<CoworkTask[]>([]);
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [activeArtifact, setActiveArtifact] = useState<Artifact | null>(null);
  const [reaDoctorInfo, setReaDoctorInfo] = useState<any>(null);
  const [workspacePath, setWorkspacePath] = useState('/home/user/workspace');
  const [codeTargetFile, setCodeTargetFile] = useState<string | null>(null);
  const [supabaseConnected, setSupabaseConnected] = useState(true);
  const [loading, setLoading] = useState(true);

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
      setReaDoctorInfo(data.rea || null);
      if (data.settings?.theme?.mode) setTheme(data.settings.theme.mode);
      if (data.settings?.workspace?.path) setWorkspacePath(data.settings.workspace.path);
      setSupabaseConnected(true);
    } catch (e) {
      console.error('Bootstrap error:', e);
      setSupabaseConnected(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    api.saveSetting('theme', { mode: next, accent: 'emerald' }).catch(() => {});
  };

  const handleSelectConversation = async (c: Conversation) => {
    setActiveConversation(c);
    setMode('chat');
    try {
      const msgs = await api.getMessages(c.id);
      setMessages(msgs);
    } catch {
      setMessages([]);
    }
  };

  const handleNewChat = () => {
    setActiveConversation(null);
    setMessages([]);
    setActiveArtifact(null);
    setMode('chat');
  };

  const handleDeleteConversation = async (id: string) => {
    await api.deleteConversation(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConversation?.id === id) {
      setActiveConversation(null);
      setMessages([]);
    }
  };

  const handleOpenArtifactById = async (id: string) => {
    const found = artifacts.find((a) => a.id === id);
    if (found) {
      setActiveArtifact(found);
      return;
    }
    const fresh = await api.getArtifacts();
    setArtifacts(fresh);
    const hit = fresh.find((a: Artifact) => a.id === id);
    if (hit) setActiveArtifact(hit);
  };

  const handleDispatchSwarm = async (mission: string, targetPath?: string) => {
    setMode('agents');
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
  };

  const activeProvider = providers.find((p) => p.is_active) || providers[0];
  const runningAgentsCount = agentRuns.filter((r) => r.status === 'running').length;

  if (loading) {
    return (
      <div className="h-screen w-screen v-canvas flex flex-col items-center justify-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-700 flex items-center justify-center animate-pulse shadow-lg shadow-emerald-950/50">
          <svg viewBox="0 0 24 24" className="w-7 h-7 text-white" fill="none" stroke="currentColor" strokeWidth="2.1">
            <path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" strokeLinecap="round" />
          </svg>
        </div>
        <div className="font-serif text-lg v-text">Starting Verdant · Claude Desktop Max</div>
        <div className="text-xs v-text-muted font-mono">Connecting Supabase & morluto/rea MCP...</div>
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
        activeProvider={activeProvider}
        onOpenSettings={() => setSettingsOpen(true)}
        runningAgentsCount={runningAgentsCount}
        supabaseConnected={supabaseConnected}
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
              workspacePath={workspacePath}
              onConversationCreated={(c) => {
                setActiveConversation(c);
                setConversations((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
              }}
              onArtifactCreated={(a) => {
                setArtifacts((prev) => [a, ...prev.filter((x) => x.id !== a.id)]);
                setActiveArtifact(a);
              }}
              onOpenArtifactById={handleOpenArtifactById}
              onDispatchSwarm={(m) => handleDispatchSwarm(m)}
              onOpenSettings={() => setSettingsOpen(true)}
            />
            {activeArtifact && (
              <ArtifactDrawer
                artifact={activeArtifact}
                artifactsList={artifacts}
                onSelect={setActiveArtifact}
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
            onInspectRun={(runId) => {
              setSelectedRunId(runId);
              setMode('agents');
            }}
            onOpenFileInCode={(filePath) => {
              setCodeTargetFile(filePath);
              setMode('code');
            }}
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
            onRefreshRuns={loadBootstrap}
            onOpenFileInCode={(filePath) => {
              setCodeTargetFile(filePath);
              setMode('code');
            }}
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
              onSelectWorkspace={(p) => {
                setWorkspacePath(p);
                setMode('code');
              }}
            />
            {mode === 'artifacts' && activeArtifact && (
              <ArtifactDrawer
                artifact={activeArtifact}
                artifactsList={artifacts}
                onSelect={setActiveArtifact}
                onClose={() => setActiveArtifact(null)}
                workspacePath={workspacePath}
              />
            )}
          </>
        )}
      </main>

      <ProviderSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        providers={providers}
        onRefresh={loadBootstrap}
      />
    </div>
  );
}
