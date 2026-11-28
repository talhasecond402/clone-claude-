import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

export const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { transport: WebSocket },
    })
  : null;

export const REA_TOOL_FAMILIES = [
  'direct', 'enhanced', 'native', 'artifact', 'managed', 'firmware', 'uefi',
  'android', 'pcap', 'flutter', 'frida', 'apktool', 'jeb', 'adb',
  'browser', 'electron', 'javascript-runtime', 'application', 'session',
];

export const DEFAULT_PROVIDERS = [
  {
    id: 'freellmapi_desktop',
    name: 'FreeLLMAPI (Desktop App)',
    kind: 'freellmapi',
    wire_protocol: 'anthropic',
    base_url: 'http://127.0.0.1:31415',
    api_key: '',
    auth_scheme: 'x-api-key',
    default_model: 'auto',
    models: ['auto', 'fusion', 'claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5', 'gemini-2.5-flash', 'deepseek-r1', 'llama-3.3-70b-versatile'],
    is_active: false,
    extra_headers: { 'anthropic-version': '2023-06-01' },
  },
  {
    id: 'freellmapi_docker',
    name: 'FreeLLMAPI (Docker / Server)',
    kind: 'freellmapi',
    wire_protocol: 'openai',
    base_url: 'http://localhost:3001/v1',
    api_key: '',
    auth_scheme: 'bearer',
    default_model: 'auto',
    models: ['auto', 'fusion', 'gemini-2.5-flash', 'deepseek-r1', 'qwen-2.5-coder-32b', 'llama-3.3-70b-versatile'],
    is_active: false,
    extra_headers: {},
  },
  {
    id: 'local_engine',
    name: 'Verdant Built-in Workspace Agent',
    kind: 'local_engine',
    wire_protocol: 'local',
    base_url: 'local://verdant-engine',
    api_key: 'built-in',
    auth_scheme: 'none',
    default_model: 'verdant-max-local',
    models: ['verdant-max-local', 'verdant-code-agent', 'verdant-rea-analyst'],
    is_active: true,
    extra_headers: {},
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Official Claude API)',
    kind: 'anthropic',
    wire_protocol: 'anthropic',
    base_url: 'https://api.anthropic.com',
    api_key: '',
    auth_scheme: 'x-api-key',
    default_model: 'claude-sonnet-4-6',
    models: ['claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5'],
    is_active: false,
    extra_headers: { 'anthropic-version': '2023-06-01' },
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (Free & Paid Models)',
    kind: 'openrouter',
    wire_protocol: 'openai',
    base_url: 'https://openrouter.ai/api/v1',
    api_key: '',
    auth_scheme: 'bearer',
    default_model: 'openrouter/free',
    models: ['openrouter/free', 'google/gemini-2.0-flash-exp:free', 'deepseek/deepseek-r1:free', 'meta-llama/llama-3.3-70b-instruct:free', 'anthropic/claude-sonnet-4'],
    is_active: false,
    extra_headers: { 'HTTP-Referer': 'https://verdant.local', 'X-Title': 'Verdant Claude Desktop' },
  },
  {
    id: 'groq',
    name: 'Groq (Fast Free Tier)',
    kind: 'groq',
    wire_protocol: 'openai',
    base_url: 'https://api.groq.com/openai/v1',
    api_key: '',
    auth_scheme: 'bearer',
    default_model: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'qwen-qwq-32b', 'deepseek-r1-distill-llama-70b', 'mixtral-8x7b-32768'],
    is_active: false,
    extra_headers: {},
  },
  {
    id: 'gemini',
    name: 'Google Gemini (Free Tier)',
    kind: 'gemini',
    wire_protocol: 'openai',
    base_url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    api_key: '',
    auth_scheme: 'bearer',
    default_model: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    is_active: false,
    extra_headers: {},
  },
  {
    id: 'openai',
    name: 'OpenAI API',
    kind: 'openai',
    wire_protocol: 'openai',
    base_url: 'https://api.openai.com/v1',
    api_key: '',
    auth_scheme: 'bearer',
    default_model: 'gpt-4o',
    models: ['gpt-4o', 'gpt-4o-mini', 'o3-mini'],
    is_active: false,
    extra_headers: {},
  },
  {
    id: 'deepseek',
    name: 'DeepSeek API',
    kind: 'deepseek',
    wire_protocol: 'openai',
    base_url: 'https://api.deepseek.com/v1',
    api_key: '',
    auth_scheme: 'bearer',
    default_model: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    is_active: false,
    extra_headers: {},
  },
  {
    id: 'ollama',
    name: 'Ollama (Local Models)',
    kind: 'ollama',
    wire_protocol: 'openai',
    base_url: 'http://127.0.0.1:11434/v1',
    api_key: 'ollama',
    auth_scheme: 'bearer',
    default_model: 'qwen2.5-coder:7b',
    models: ['qwen2.5-coder:7b', 'llama3.3:latest', 'deepseek-r1:8b'],
    is_active: false,
    extra_headers: {},
  },
  {
    id: 'custom_gateway',
    name: 'Custom OpenAI / Anthropic Gateway',
    kind: 'custom',
    wire_protocol: 'openai',
    base_url: '',
    api_key: '',
    auth_scheme: 'bearer',
    default_model: 'auto',
    models: ['auto'],
    is_active: false,
    extra_headers: {},
  },
];

export const DEFAULT_MCP_SERVERS = [
  {
    id: 'rea',
    name: 'REA — Reverse Engineer Anything',
    description: 'Built-in morluto/rea v6.10.1 MCP server (/home/user/rea) for Electron, JS bundle, native binary, IPC boundary, and evidence-backed inspection.',
    transport: 'builtin',
    command: 'npx',
    args: ['-y', 'rea-agents@6.10.1', 'mcp'],
    url: '/home/user/rea',
    enabled: true,
    builtin: true,
    tool_families: REA_TOOL_FAMILIES,
    status: 'connected',
  },
  {
    id: 'freellmapi-mcp',
    name: 'FreeLLMAPI Router MCP',
    description: 'Introspect FreeLLMAPI usable free models, provider health, cache stats, and routing strategy mid-session.',
    transport: 'http',
    command: '',
    args: [],
    url: 'http://127.0.0.1:31415/mcp',
    enabled: true,
    builtin: true,
    tool_families: ['models', 'routing', 'provider-health', 'quota'],
    status: 'standby',
  },
  {
    id: 'workspace-fs',
    name: 'Verdant Workspace & Terminal MCP',
    description: 'Direct file tree, surgical diff edits, ripgrep search, Git inspection, and sandboxed shell execution for Cowork & Claude Code.',
    transport: 'builtin',
    command: 'internal',
    args: [],
    url: '/home/user/workspace',
    enabled: true,
    builtin: true,
    tool_families: ['filesystem', 'terminal', 'git', 'diff', 'search'],
    status: 'connected',
  },
  {
    id: 'web-research',
    name: 'Web Fetch & Docs MCP',
    description: 'Fetch live web pages, API docs, and GitHub repositories into agent context with clean text extraction.',
    transport: 'builtin',
    command: 'internal',
    args: [],
    url: 'https://',
    enabled: true,
    builtin: true,
    tool_families: ['fetch', 'extract', 'headers'],
    status: 'connected',
  },
];

export async function seedDatabaseIfNeeded() {
  if (!supabase) return { seeded: false, reason: 'Supabase not configured' };

  try {
    // Seed providers
    const { data: existingProviders } = await supabase.from('provider_configs').select('id');
    if (!existingProviders || existingProviders.length === 0) {
      await supabase.from('provider_configs').upsert(DEFAULT_PROVIDERS, { onConflict: 'id' });
    }

    // Seed MCP servers
    const { data: existingMcp } = await supabase.from('mcp_servers').select('id');
    if (!existingMcp || existingMcp.length === 0) {
      await supabase.from('mcp_servers').upsert(DEFAULT_MCP_SERVERS, { onConflict: 'id' });
    }

    // Seed default app settings
    const { data: existingSettings } = await supabase.from('app_settings').select('key');
    if (!existingSettings || existingSettings.length === 0) {
      await supabase.from('app_settings').upsert([
        { key: 'theme', value: { mode: 'light', accent: 'emerald' } },
        { key: 'workspace', value: { path: process.env.DEFAULT_WORKSPACE || '/home/user/workspace', reaPath: process.env.REA_REPO_PATH || '/home/user/rea' } },
        { key: 'cowork', value: { autonomyMode: 'ask_destructive', allowShell: true } },
        { key: 'chat', value: { extendedThinking: true, thinkingBudget: 'medium', webSearch: true, memoryEnabled: true, reaEnabled: true } },
      ], { onConflict: 'key' });
    }

    // Seed starter project
    const { data: existingProjects } = await supabase.from('projects').select('id');
    if (!existingProjects || existingProjects.length === 0) {
      await supabase.from('projects').insert([
        {
          name: 'Verdant & REA Research Lab',
          description: 'Analyze applications with morluto/rea, prototype features in Claude Code, and orchestrate multi-agent swarms.',
          system_prompt: 'You are Verdant Max, an emerald-themed desktop AI workspace combining Claude Max reasoning, Cowork autonomy, Claude Code precision, and REA evidence-backed inspection.',
          color: '#10b981',
          workspace_path: '/home/user/workspace',
          knowledge_files: [
            { path: '/home/user/rea/README.md', label: 'REA Documentation' },
            { path: '/home/user/workspace/README.md', label: 'Workspace Guide' },
          ],
        },
        {
          name: 'REA Reverse Engineering',
          description: 'Direct analysis workspace bound to /home/user/rea (morluto/rea v6.10.1).',
          system_prompt: 'Prioritize REA evidence-backed static analysis, Electron IPC boundary tracing, and module graphs.',
          color: '#059669',
          workspace_path: '/home/user/rea',
          knowledge_files: [
            { path: '/home/user/rea/package.json', label: 'REA Package Manifest' },
            { path: '/home/user/rea/mcp.json', label: 'REA MCP Config' },
          ],
        },
      ]);
    }

    // Seed starter memories
    const { data: existingMemories } = await supabase.from('memories').select('id');
    if (!existingMemories || existingMemories.length === 0) {
      await supabase.from('memories').insert([
        {
          category: 'gateway',
          content: 'User runs Claude Desktop with FreeLLMAPI (default local gateway http://127.0.0.1:31415 or Docker http://localhost:3001) and wants full FreeLLMAPI + multi-provider compatibility.',
          source: 'onboarding',
          enabled: true,
        },
        {
          category: 'tools',
          content: 'morluto/rea (Reverse Engineer Anything v6.10.1) is cloned at /home/user/rea and enabled as a built-in MCP tool server.',
          source: 'onboarding',
          enabled: true,
        },
        {
          category: 'preferences',
          content: 'Emerald green Claude Desktop Max aesthetic with full visibility into every multi-agent and subagent step, opened file, target path, and tool call.',
          source: 'onboarding',
          enabled: true,
        },
      ]);
    }

    // Seed starter Cowork task template
    const { data: existingTasks } = await supabase.from('cowork_tasks').select('id');
    if (!existingTasks || existingTasks.length === 0) {
      await supabase.from('cowork_tasks').insert([
        {
          title: 'Audit morluto/rea Architecture & Generate Report',
          goal: 'Inspect /home/user/rea with REA static analysis, map its 19 MCP tool families & Electron/bridge layers, and generate an emerald HTML architecture dashboard in /home/user/workspace/rea-architecture-report.html.',
          workspace_path: '/home/user/workspace',
          status: 'queued',
          autonomy_mode: 'ask_destructive',
          schedule_label: 'On demand',
          plan: [
            { id: 'p1', title: 'Scan /home/user/rea manifests & MCP catalog', status: 'pending' },
            { id: 'p2', title: 'Run REA static analysis on src/ & bridge/ directories', status: 'pending' },
            { id: 'p3', title: 'Generate interactive HTML dashboard in workspace', status: 'pending' },
            { id: 'p4', title: 'Verify output file & record SHA-256 evidence', status: 'pending' },
          ],
          files_touched: [],
        },
      ]);
    }

    return { seeded: true };
  } catch (err) {
    console.error('[db] Seed error:', err.message);
    return { seeded: false, error: err.message };
  }
}
