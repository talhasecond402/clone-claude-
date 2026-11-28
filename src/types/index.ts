export type AppMode = 'chat' | 'cowork' | 'code' | 'agents' | 'projects' | 'mcp' | 'memory' | 'artifacts';

export interface ProviderConfig {
  id: string;
  name: string;
  kind: string;
  wire_protocol: 'anthropic' | 'openai' | 'local';
  base_url: string;
  api_key: string;
  auth_scheme: 'bearer' | 'x-api-key' | 'none';
  default_model: string;
  models: string[];
  is_active: boolean;
  extra_headers?: Record<string, string>;
}

export interface WritingStyle {
  id: string;
  slug: string;
  name: string;
  description: string;
  instructions: string;
  is_builtin: boolean;
  created_at?: string;
}

export interface PromptTemplate {
  id: string;
  slash_command: string;
  title: string;
  category: string;
  prompt: string;
  created_at?: string;
}

export interface WebSource {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
  excerpt?: string;
  headings?: string[];
}

export interface CustomSubagent {
  id: string;
  agent_key: string;
  name: string;
  role: string;
  color: string;
  system_prompt: string;
  tools: string[];
  preferred_provider_id?: string;
  preferred_model?: string;
  created_at?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  system_prompt: string;
  color: string;
  workspace_path: string;
  knowledge_files: Array<{ path: string; label: string }>;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  project_id: string | null;
  title: string;
  mode: string;
  provider_id: string;
  model: string;
  writing_style: string;
  thinking_budget: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface Artifact {
  id: string;
  conversation_id?: string | null;
  title: string;
  artifact_type: 'html' | 'svg' | 'react' | 'markdown' | 'mermaid' | 'code';
  language: string;
  content: string;
  version?: number;
  file_path?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AttachmentItem {
  name: string;
  size?: number;
  content?: string;
  mimeType?: string;
  dataUrl?: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  thinking_duration_ms?: number;
  feedback?: 'up' | 'down' | null;
  sources?: WebSource[];
  routed_via?: string;
  model?: string;
  tool_calls?: any[];
  artifacts?: Array<{ id: string; title: string; artifact_type: string; language: string }>;
  attachments?: AttachmentItem[];
  usage?: { input_tokens?: number; output_tokens?: number; estimated_cost_usd?: number };
  created_at: string;
}

export interface Memory {
  id: string;
  category: string;
  content: string;
  source: string;
  enabled: boolean;
  created_at: string;
}

export interface McpServer {
  id: string;
  name: string;
  description: string;
  transport: 'stdio' | 'http' | 'builtin';
  command: string;
  args: string[];
  url: string;
  enabled: boolean;
  builtin: boolean;
  tool_families: string[];
  status: string;
}

export interface CoworkTask {
  id: string;
  title: string;
  goal: string;
  workspace_path: string;
  status: string;
  autonomy_mode: 'ask_all' | 'ask_destructive' | 'autonomous';
  plan: Array<{ id: string; title: string; status: string }>;
  files_touched: Array<{ path: string; action: string; added?: number; removed?: number }>;
  schedule_label: string;
  agent_run_id?: string | null;
  last_run_at?: string | null;
  created_at: string;
}

export interface AgentRun {
  id: string;
  conversation_id?: string | null;
  title: string;
  mission: string;
  mode: string;
  status: 'running' | 'paused' | 'completed' | 'failed';
  workspace_path: string;
  orchestrator_model: string;
  total_steps: number;
  total_tokens: number;
  estimated_cost_usd?: number;
  routed_via?: string;
  summary: string;
  started_at: string;
  completed_at?: string | null;
}

export interface AgentNode {
  id: string;
  run_id: string;
  agent_key: string;
  parent_agent_key: string | null;
  name: string;
  role: string;
  color: string;
  model: string;
  status: 'idle' | 'running' | 'waiting' | 'completed' | 'error';
  current_action: string;
  current_target: string;
  steps_count?: number;
  started_at: string;
  completed_at?: string | null;
}

export interface AgentStep {
  id: string;
  run_id: string;
  agent_key: string;
  step_index: number;
  action_type: string;
  title: string;
  status: 'running' | 'completed' | 'awaiting_approval' | 'denied' | 'error';
  target_location: string;
  opened_resource: string;
  reasoning: string;
  input_data: Record<string, any>;
  output_data: Record<string, any>;
  duration_ms: number;
  tokens: number;
  routed_via: string;
  created_at: string;
}

export interface TreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size?: number;
  ext?: string;
  children?: TreeNode[];
}

export interface UsageStats {
  conversationsCount: number;
  messagesCount: number;
  artifactsCount: number;
  agentRunsCount: number;
  agentStepsCount: number;
  totalTokens: number;
  chatTokens: number;
  agentTokens: number;
  totalCostUsd: number;
}
