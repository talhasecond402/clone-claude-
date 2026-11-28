async function req<T = any>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  health: () => req('/api/health'),
  bootstrap: () => req('/api/bootstrap'),

  // Settings
  saveSetting: (key: string, value: any) => req(`/api/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value }) }),

  // Providers
  updateProvider: (id: string, patch: any) => req(`/api/providers/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  createProvider: (data: any) => req('/api/providers', { method: 'POST', body: JSON.stringify(data) }),
  activateProvider: (id: string) => req(`/api/providers/${id}/activate`, { method: 'POST' }),
  testProvider: (id: string, draft?: any) => req(`/api/providers/${id}/test`, { method: 'POST', body: JSON.stringify(draft || {}) }),
  detectLocalGateways: () => req('/api/providers/detect-local'),

  // Custom Subagents
  listCustomSubagents: () => req('/api/custom-subagents'),
  createCustomSubagent: (data: any) => req('/api/custom-subagents', { method: 'POST', body: JSON.stringify(data) }),
  deleteCustomSubagent: (id: string) => req(`/api/custom-subagents/${id}`, { method: 'DELETE' }),

  // Live Browser Subagent
  visitUrl: (url: string) => req('/api/browser/visit', { method: 'POST', body: JSON.stringify({ url }) }),

  // Projects
  createProject: (data: any) => req('/api/projects', { method: 'POST', body: JSON.stringify(data) }),
  updateProject: (id: string, data: any) => req(`/api/projects/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteProject: (id: string) => req(`/api/projects/${id}`, { method: 'DELETE' }),

  // Memories
  createMemory: (data: any) => req('/api/memories', { method: 'POST', body: JSON.stringify(data) }),
  updateMemory: (id: string, data: any) => req(`/api/memories/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMemory: (id: string) => req(`/api/memories/${id}`, { method: 'DELETE' }),

  // Conversations
  createConversation: (data: any) => req('/api/conversations', { method: 'POST', body: JSON.stringify(data) }),
  deleteConversation: (id: string) => req(`/api/conversations/${id}`, { method: 'DELETE' }),
  getMessages: (convId: string) => req(`/api/conversations/${convId}/messages`),

  // Artifacts
  getArtifacts: () => req('/api/artifacts'),
  saveArtifactToWorkspace: (id: string, workspacePath: string, fileName?: string) =>
    req(`/api/artifacts/${id}/save-to-workspace`, { method: 'POST', body: JSON.stringify({ workspacePath, fileName }) }),

  // Workspace / Code
  getTree: (path: string, depth = 3) => req(`/api/workspace/tree?path=${encodeURIComponent(path)}&depth=${depth}`),
  readFile: (path: string) => req(`/api/workspace/file?path=${encodeURIComponent(path)}`),
  writeFile: (path: string, content: string, baseDir?: string) =>
    req('/api/workspace/file', { method: 'PUT', body: JSON.stringify({ path, content, baseDir }) }),
  searchCode: (path: string, q: string) => req(`/api/workspace/search?path=${encodeURIComponent(path)}&q=${encodeURIComponent(q)}`),
  gitInfo: (path: string) => req(`/api/workspace/git?path=${encodeURIComponent(path)}`),
  execTerminal: (command: string, cwd: string) => req('/api/terminal/exec', { method: 'POST', body: JSON.stringify({ command, cwd }) }),

  // Cowork
  getCoworkTasks: () => req('/api/cowork/tasks'),
  createCoworkTask: (data: any) => req('/api/cowork/tasks', { method: 'POST', body: JSON.stringify(data) }),
  deleteCoworkTask: (id: string) => req(`/api/cowork/tasks/${id}`, { method: 'DELETE' }),
  runCoworkTask: (id: string, autonomyMode?: string) =>
    req(`/api/cowork/tasks/${id}/run`, { method: 'POST', body: JSON.stringify({ autonomyMode }) }),

  // Multi-Agent Inspector
  getAgentRuns: () => req('/api/agents/runs'),
  getAgentRunDetail: (id: string) => req(`/api/agents/runs/${id}`),
  launchAgentRun: (payload: any) => req('/api/agents/runs', { method: 'POST', body: JSON.stringify(payload) }),
  pauseRun: (id: string) => req(`/api/agents/runs/${id}/pause`, { method: 'POST' }),
  resumeRun: (id: string) => req(`/api/agents/runs/${id}/resume`, { method: 'POST' }),
  approveStep: (stepId: string, approved: boolean, approveAll = false) =>
    req(`/api/agents/steps/${stepId}/approve`, { method: 'POST', body: JSON.stringify({ approved, approveAll }) }),

  // MCP & REA
  createMcpServer: (data: any) => req('/api/mcp/servers', { method: 'POST', body: JSON.stringify(data) }),
  updateMcpServer: (id: string, data: any) => req(`/api/mcp/servers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMcpServer: (id: string) => req(`/api/mcp/servers/${id}`, { method: 'DELETE' }),
  reaDoctor: () => req('/api/rea/doctor'),
  reaInspect: (targetPath: string) => req('/api/rea/inspect', { method: 'POST', body: JSON.stringify({ targetPath }) }),
  reaEvidence: (filePath: string, startLine: number, endLine: number, claim: string) =>
    req('/api/rea/evidence', { method: 'POST', body: JSON.stringify({ filePath, startLine, endLine, claim }) }),
};

export async function streamChat(
  payload: Record<string, any>,
  handlers: {
    onConversation?: (conv: any) => void;
    onUserMessage?: (msg: any) => void;
    onThinking?: (delta: string) => void;
    onDelta?: (delta: string) => void;
    onToolStep?: (step: any) => void;
    onArtifact?: (artifact: any) => void;
    onMeta?: (meta: any) => void;
    onDone?: (data: any) => void;
    onError?: (err: string) => void;
  },
) {
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok || !res.body) {
    handlers.onError?.(`Stream failed with HTTP ${res.status}`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentEvent = 'message';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) { currentEvent = 'message'; continue; }
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        try {
          const parsed = JSON.parse(line.slice(5).trim());
          if (currentEvent === 'conversation') handlers.onConversation?.(parsed);
          else if (currentEvent === 'user_message') handlers.onUserMessage?.(parsed);
          else if (currentEvent === 'thinking') handlers.onThinking?.(parsed.delta || '');
          else if (currentEvent === 'delta') handlers.onDelta?.(parsed.delta || '');
          else if (currentEvent === 'tool_step') handlers.onToolStep?.(parsed);
          else if (currentEvent === 'artifact') handlers.onArtifact?.(parsed);
          else if (currentEvent === 'meta') handlers.onMeta?.(parsed);
          else if (currentEvent === 'done') handlers.onDone?.(parsed);
          else if (currentEvent === 'error') handlers.onError?.(parsed.message || 'Unknown stream error');
        } catch {}
      }
    }
  }
}
