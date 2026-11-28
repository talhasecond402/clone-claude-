import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import { supabase, seedDatabaseIfNeeded } from './db.mjs';
import {
  testProviderConnection,
  detectLocalGateways,
  streamExternalLLM,
  runExternalToolLoop,
  runLocalWorkspaceChat,
} from './providers.mjs';
import {
  listDirectoryTree,
  readWorkspaceFile,
  writeWorkspaceFile,
  editWorkspaceFile,
  searchCodebase,
  runShellCommand,
  getGitInfo,
  webFetchUrl,
} from './tools.mjs';
import { visitWebPage } from './browserAgent.mjs';
import { searchWeb, runDeepResearch } from './webSearch.mjs';
import { reaDoctor, reaInspectApplication, reaCaptureEvidence } from './reaBridge.mjs';
import {
  launchMultiAgentRun,
  subscribeToRun,
  subscribeGlobal,
  pauseRun,
  resumeRun,
  resolveApproval,
  listPendingApprovals,
} from './agentEngine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
const PORT = Number(process.env.PORT || 4173);
const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '15mb' }));

let seededOnce = false;
async function ensureSeeded() {
  if (seededOnce) return;
  seededOnce = true;
  await seedDatabaseIfNeeded().catch(() => {});
}

function extractArtifactsFromMarkdown(markdown) {
  const artifacts = [];
  const fenceRegex = /```(html|svg|jsx|tsx|mermaid|python|javascript|typescript|json|css)\n([\s\S]*?)```/gi;
  let match;
  let idx = 0;
  while ((match = fenceRegex.exec(markdown)) !== null) {
    const lang = match[1].toLowerCase();
    const content = match[2].trim();
    if (content.length < 40) continue;
    idx++;
    let type = 'code';
    if (lang === 'html') type = 'html';
    else if (lang === 'svg') type = 'svg';
    else if (lang === 'jsx' || lang === 'tsx') type = 'react';
    else if (lang === 'mermaid') type = 'mermaid';
    artifacts.push({
      title: type === 'html' ? `Interactive Preview #${idx}` : type === 'svg' ? `Vector Graphic #${idx}` : `${lang.toUpperCase()} Artifact #${idx}`,
      artifact_type: type,
      language: lang,
      content,
    });
  }
  return artifacts;
}

// ---------- Health & Bootstrap ----------
app.get('/api/health', async (_req, res) => {
  await ensureSeeded();
  const rea = await reaDoctor();
  let dbConnected = false;
  if (supabase) {
    const { error } = await supabase.from('provider_configs').select('id').limit(1);
    dbConnected = !error;
  }
  res.json({
    ok: true,
    app: 'Verdant Claude Desktop Max',
    environment: IS_VERCEL ? 'vercel-cloud' : 'local-desktop',
    supabaseConnected: dbConnected,
    supabaseProject: 'verdant-claude-desktop',
    reaInstalled: rea.installed,
    reaVersion: rea.version,
    defaultWorkspace: IS_VERCEL ? process.cwd() : (process.env.DEFAULT_WORKSPACE || '/home/user/workspace'),
  });
});

app.get('/api/bootstrap', async (_req, res) => {
  try {
    await ensureSeeded();
    if (!supabase) return res.status(500).json({ error: 'Supabase not configured' });
    const [
      providersRes,
      settingsRes,
      projectsRes,
      conversationsRes,
      memoriesRes,
      mcpRes,
      tasksRes,
      runsRes,
      artifactsRes,
      customAgentsRes,
      stylesRes,
      promptsRes,
      reaDoc,
    ] = await Promise.all([
      supabase.from('provider_configs').select('*').order('created_at', { ascending: true }),
      supabase.from('app_settings').select('*'),
      supabase.from('projects').select('*').order('created_at', { ascending: false }),
      supabase.from('conversations').select('*').order('updated_at', { ascending: false }).limit(80),
      supabase.from('memories').select('*').order('created_at', { ascending: false }),
      supabase.from('mcp_servers').select('*').order('created_at', { ascending: true }),
      supabase.from('cowork_tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('agent_runs').select('*').order('started_at', { ascending: false }).limit(25),
      supabase.from('artifacts').select('*').order('updated_at', { ascending: false }).limit(50),
      supabase.from('custom_subagents').select('*').order('created_at', { ascending: false }),
      supabase.from('custom_styles').select('*').order('is_builtin', { ascending: false }).order('created_at', { ascending: true }),
      supabase.from('prompt_templates').select('*').order('created_at', { ascending: true }),
      reaDoctor(),
    ]);

    const settingsMap = {};
    for (const row of settingsRes.data || []) settingsMap[row.key] = row.value;

    res.json({
      environment: IS_VERCEL ? 'vercel-cloud' : 'local-desktop',
      providers: providersRes.data || [],
      settings: settingsMap,
      projects: projectsRes.data || [],
      conversations: conversationsRes.data || [],
      memories: memoriesRes.data || [],
      mcpServers: mcpRes.data || [],
      coworkTasks: tasksRes.data || [],
      agentRuns: runsRes.data || [],
      artifacts: artifactsRes.data || [],
      customSubagents: customAgentsRes.data || [],
      styles: stylesRes.data || [],
      prompts: promptsRes.data || [],
      pendingApprovals: listPendingApprovals(),
      rea: reaDoc,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- Settings ----------
app.put('/api/settings/:key', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('app_settings')
      .upsert({ key: req.params.key, value: req.body.value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- Providers & FreeLLMAPI Gateway ----------
app.get('/api/providers', async (_req, res) => {
  const { data, error } = await supabase.from('provider_configs').select('*').order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.put('/api/providers/:id', async (req, res) => {
  try {
    const patch = { ...req.body, updated_at: new Date().toISOString() };
    delete patch.id;
    const { data, error } = await supabase.from('provider_configs').update(patch).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/providers', async (req, res) => {
  try {
    const id = req.body.id || `custom_${Date.now()}`;
    const row = {
      id,
      name: req.body.name || 'Custom Gateway',
      kind: req.body.kind || 'custom',
      wire_protocol: req.body.wire_protocol || 'openai',
      base_url: req.body.base_url || '',
      api_key: req.body.api_key || '',
      auth_scheme: req.body.auth_scheme || 'bearer',
      default_model: req.body.default_model || 'auto',
      models: req.body.models || ['auto'],
      is_active: false,
      extra_headers: req.body.extra_headers || {},
    };
    const { data, error } = await supabase.from('provider_configs').upsert(row, { onConflict: 'id' }).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/providers/:id/activate', async (req, res) => {
  try {
    await supabase.from('provider_configs').update({ is_active: false }).neq('id', req.params.id);
    const { data, error } = await supabase
      .from('provider_configs')
      .update({ is_active: true, updated_at: new Date().toISOString() })
      .eq('id', req.params.id)
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/providers/:id/test', async (req, res) => {
  try {
    const { data: saved } = await supabase.from('provider_configs').select('*').eq('id', req.params.id).single();
    const provider = { ...(saved || {}), ...(req.body || {}) };
    const result = await testProviderConnection(provider);
    if (result.ok && result.models?.length > 0 && saved) {
      await supabase.from('provider_configs').update({ models: result.models, updated_at: new Date().toISOString() }).eq('id', req.params.id);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, message: err.message });
  }
});

app.get('/api/providers/detect-local', async (_req, res) => {
  res.json({ gateways: await detectLocalGateways() });
});

// ---------- Custom Subagents Builder CRUD ----------
app.get('/api/custom-subagents', async (_req, res) => {
  const { data, error } = await supabase.from('custom_subagents').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/custom-subagents', async (req, res) => {
  try {
    const name = (req.body.name || 'Custom Specialist').trim();
    const key = (req.body.agent_key || name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `agent_${Date.now()}`);
    const { data, error } = await supabase.from('custom_subagents').upsert({
      agent_key: key,
      name,
      role: req.body.role || 'Custom Specialist Subagent',
      color: req.body.color || '#a855f7',
      system_prompt: req.body.system_prompt || '',
      tools: Array.isArray(req.body.tools) && req.body.tools.length ? req.body.tools : ['read_file', 'search_code', 'web_browse'],
      preferred_provider_id: req.body.preferred_provider_id || '',
      preferred_model: req.body.preferred_model || 'auto',
    }, { onConflict: 'agent_key' }).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/custom-subagents/:id', async (req, res) => {
  const { error } = await supabase.from('custom_subagents').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

// ---------- Live Browser Subagent Endpoint ----------
app.post('/api/browser/visit', async (req, res) => {
  try {
    if (!req.body.url) return res.status(400).json({ error: 'url is required' });
    const page = await visitWebPage(req.body.url, 10000);
    res.json(page);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---------- Projects ----------
app.post('/api/projects', async (req, res) => {
  try {
    const { data, error } = await supabase.from('projects').insert({
      name: req.body.name || 'Untitled Project',
      description: req.body.description || '',
      system_prompt: req.body.system_prompt || '',
      color: req.body.color || '#10b981',
      workspace_path: req.body.workspace_path || '/home/user/workspace',
      knowledge_files: req.body.knowledge_files || [],
    }).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/projects/:id', async (req, res) => {
  const { data, error } = await supabase.from('projects').update({ ...req.body, updated_at: new Date().toISOString() }).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/projects/:id', async (req, res) => {
  const { error } = await supabase.from('projects').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

// ---------- Memories ----------
app.post('/api/memories', async (req, res) => {
  const { data, error } = await supabase.from('memories').insert({
    category: req.body.category || 'general',
    content: req.body.content,
    source: req.body.source || 'user',
    enabled: req.body.enabled !== false,
  }).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.put('/api/memories/:id', async (req, res) => {
  const { data, error } = await supabase.from('memories').update(req.body).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/memories/:id', async (req, res) => {
  const { error } = await supabase.from('memories').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

// ---------- Conversations & Messages ----------
app.post('/api/conversations', async (req, res) => {
  const { data, error } = await supabase.from('conversations').insert({
    title: req.body.title || 'New Conversation',
    mode: req.body.mode || 'chat',
    project_id: req.body.project_id || null,
    provider_id: req.body.provider_id || 'local_engine',
    model: req.body.model || 'auto',
    writing_style: req.body.writing_style || 'normal',
    thinking_budget: req.body.thinking_budget || 'medium',
  }).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.get('/api/conversations/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ conversations: [], messages: [] });
    const [cRes, mRes] = await Promise.all([
      supabase.from('conversations').select('*').ilike('title', `%${q}%`).order('updated_at', { ascending: false }).limit(15),
      supabase.from('messages').select('id,conversation_id,role,content,created_at').ilike('content', `%${q}%`).order('created_at', { ascending: false }).limit(20),
    ]);
    res.json({ conversations: cRes.data || [], messages: mRes.data || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/conversations/:id', async (req, res) => {
  try {
    const allowed = {};
    if (typeof req.body.title === 'string') allowed.title = req.body.title.trim() || 'Untitled Chat';
    if (typeof req.body.pinned === 'boolean') allowed.pinned = req.body.pinned;
    if (req.body.project_id !== undefined) allowed.project_id = req.body.project_id || null;
    if (typeof req.body.writing_style === 'string') allowed.writing_style = req.body.writing_style;
    if (typeof req.body.thinking_budget === 'string') allowed.thinking_budget = req.body.thinking_budget;
    allowed.updated_at = new Date().toISOString();
    const { data, error } = await supabase.from('conversations').update(allowed).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/conversations/:id/compact', async (req, res) => {
  try {
    const { data: msgs } = await supabase.from('messages').select('*').eq('conversation_id', req.params.id).order('created_at', { ascending: true });
    const list = msgs || [];
    if (list.length <= 2) return res.json({ ok: true, compacted: false, messages: list });
    const summaryLines = list.map((m, i) => `${i + 1}. **${m.role.toUpperCase()}**: ${(m.content || '').replace(/\s+/g, ' ').slice(0, 200)}`);
    const compactText = `### Compacted Conversation Context (${list.length} earlier turns)\n\n${summaryLines.join('\n')}`;
    const keepLast = list[list.length - 1];
    await supabase.from('messages').delete().eq('conversation_id', req.params.id).neq('id', keepLast.id);
    const { data: sysMsg } = await supabase.from('messages').insert({
      conversation_id: req.params.id,
      role: 'assistant',
      content: compactText,
      routed_via: 'Context Compactor',
      model: 'compact',
    }).select().single();
    const { data: updated } = await supabase.from('messages').select('*').eq('conversation_id', req.params.id).order('created_at', { ascending: true });
    res.json({ ok: true, compacted: true, summaryMessage: sysMsg, messages: updated || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/conversations/:id/export', async (req, res) => {
  try {
    const [{ data: conv }, { data: msgs }] = await Promise.all([
      supabase.from('conversations').select('*').eq('id', req.params.id).single(),
      supabase.from('messages').select('*').eq('conversation_id', req.params.id).order('created_at', { ascending: true }),
    ]);
    if (req.query.format === 'json') return res.json({ conversation: conv, messages: msgs || [] });
    const md = `# ${conv?.title || 'Verdant Conversation'}\n\n` +
      (msgs || []).map((m) => `## ${m.role === 'user' ? 'User' : 'Verdant'}\n\n${m.content}\n`).join('\n---\n\n');
    res.json({ filename: `${(conv?.title || 'chat').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`, markdown: md });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/messages/:id/feedback', async (req, res) => {
  const { data, error } = await supabase
    .from('messages')
    .update({ feedback: req.body.feedback ?? null })
    .eq('id', req.params.id)
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.post('/api/messages/:id/truncate-from', async (req, res) => {
  try {
    const { data: target, error } = await supabase.from('messages').select('*').eq('id', req.params.id).single();
    if (error || !target) return res.status(404).json({ error: 'Message not found' });
    const inclusive = req.body.inclusive !== false;
    let q = supabase.from('messages').delete().eq('conversation_id', target.conversation_id);
    q = inclusive ? q.gte('created_at', target.created_at) : q.gt('created_at', target.created_at);
    await q;
    const { data: remaining } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', target.conversation_id)
      .order('created_at', { ascending: true });
    res.json({ ok: true, messages: remaining || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- Writing Styles & Prompt Templates & Web Search & Usage ----------
app.get('/api/styles', async (_req, res) => {
  const { data, error } = await supabase.from('custom_styles').select('*').order('is_builtin', { ascending: false }).order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/styles', async (req, res) => {
  try {
    const name = (req.body.name || 'Custom Style').trim();
    const slug = req.body.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `style-${Date.now()}`;
    const { data, error } = await supabase.from('custom_styles').upsert({
      slug,
      name,
      description: req.body.description || '',
      instructions: req.body.instructions || '',
      is_builtin: false,
    }, { onConflict: 'slug' }).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/styles/:id', async (req, res) => {
  const { error } = await supabase.from('custom_styles').delete().eq('id', req.params.id).eq('is_builtin', false);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

app.get('/api/prompts', async (_req, res) => {
  const { data, error } = await supabase.from('prompt_templates').select('*').order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/prompts', async (req, res) => {
  try {
    let slash = (req.body.slash_command || '').trim();
    if (!slash.startsWith('/')) slash = '/' + slash;
    const { data, error } = await supabase.from('prompt_templates').upsert({
      slash_command: slash.toLowerCase().replace(/\s+/g, '-'),
      title: req.body.title || slash,
      category: req.body.category || 'custom',
      prompt: req.body.prompt || '',
    }, { onConflict: 'slash_command' }).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/prompts/:id', async (req, res) => {
  const { error } = await supabase.from('prompt_templates').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

app.post('/api/web/search', async (req, res) => {
  try {
    const results = req.body.deep ? await runDeepResearch(req.body.query) : await searchWeb(req.body.query, 6);
    res.json({ query: req.body.query, results });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/usage', async (_req, res) => {
  try {
    const [convs, msgs, runs, arts] = await Promise.all([
      supabase.from('conversations').select('id', { count: 'exact', head: true }),
      supabase.from('messages').select('usage,model,routed_via,role'),
      supabase.from('agent_runs').select('total_tokens,estimated_cost_usd,total_steps'),
      supabase.from('artifacts').select('id', { count: 'exact', head: true }),
    ]);
    let chatTokens = 0;
    let chatCost = 0;
    for (const m of msgs.data || []) {
      chatTokens += (m.usage?.input_tokens || 0) + (m.usage?.output_tokens || 0);
      chatCost += Number(m.usage?.estimated_cost_usd || 0);
    }
    let agentTokens = 0;
    let agentCost = 0;
    let agentSteps = 0;
    for (const r of runs.data || []) {
      agentTokens += r.total_tokens || 0;
      agentCost += Number(r.estimated_cost_usd || 0);
      agentSteps += r.total_steps || 0;
    }
    res.json({
      conversationsCount: convs.count || 0,
      messagesCount: (msgs.data || []).length,
      artifactsCount: arts.count || 0,
      agentRunsCount: (runs.data || []).length,
      agentStepsCount: agentSteps,
      totalTokens: chatTokens + agentTokens,
      chatTokens,
      agentTokens,
      totalCostUsd: Number((chatCost + agentCost).toFixed(6)),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/conversations/:id', async (req, res) => {
  const { error } = await supabase.from('conversations').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

app.get('/api/conversations/:id/messages', async (req, res) => {
  const { data, error } = await supabase.from('messages').select('*').eq('conversation_id', req.params.id).order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

// ---------- Real Streaming + Autonomous Tool-Calling Chat (SSE) ----------
app.post('/api/chat/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (event, data) => {
    try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch {}
  };

  try {
    let {
      conversationId,
      prompt,
      providerId,
      model,
      projectId,
      writingStyle = 'normal',
      thinkingBudget = 'medium',
      workspacePath = '/home/user/workspace',
      attachments = [],
      memoryEnabled = true,
      reaEnabled = true,
      agenticTools = true,
      webSearchEnabled = false,
      deepResearch = false,
      ephemeral = false,
    } = req.body;

    const streamStartMs = Date.now();

    let provider = null;
    if (providerId) {
      const { data } = await supabase.from('provider_configs').select('*').eq('id', providerId).single();
      provider = data;
    }
    if (!provider) {
      const { data } = await supabase.from('provider_configs').select('*').eq('is_active', true).limit(1).single();
      provider = data;
    }

    if (!conversationId && !ephemeral) {
      const title = prompt.trim().slice(0, 58) || 'New Conversation';
      const { data: conv } = await supabase.from('conversations').insert({
        title,
        mode: 'chat',
        project_id: projectId || null,
        provider_id: provider?.id || 'local_engine',
        model: model || provider?.default_model || 'auto',
        writing_style: writingStyle,
        thinking_budget: thinkingBudget,
      }).select().single();
      conversationId = conv.id;
      send('conversation', conv);
    }

    const imageAttachments = (attachments || []).filter((a) => a?.dataUrl?.startsWith('data:image/'));
    const textAttachments = (attachments || []).filter((a) => !a?.dataUrl?.startsWith('data:image/'));

    const userMsgContent = textAttachments.length > 0
      ? `${prompt}\n\n[Attached Context]\n${textAttachments.map((a) => `--- ${a.name} ---\n${(a.content || '').slice(0, 4000)}`).join('\n')}`
      : prompt;

    let savedUserMsg = null;
    if (!ephemeral && conversationId) {
      const { data } = await supabase.from('messages').insert({
        conversation_id: conversationId,
        role: 'user',
        content: prompt,
        attachments,
      }).select().single();
      savedUserMsg = data;
      send('user_message', savedUserMsg);
    }

    const [histRes, memRes, projRes, styleRes] = await Promise.all([
      !ephemeral && conversationId
        ? supabase.from('messages').select('role,content').eq('conversation_id', conversationId).order('created_at', { ascending: true }).limit(24)
        : Promise.resolve({ data: [{ role: 'user', content: prompt }] }),
      memoryEnabled ? supabase.from('memories').select('*').eq('enabled', true) : Promise.resolve({ data: [] }),
      projectId ? supabase.from('projects').select('*').eq('id', projectId).single() : Promise.resolve({ data: null }),
      supabase.from('custom_styles').select('*').eq('slug', writingStyle).maybeSingle(),
    ]);

    let webSources = [];
    if (deepResearch || webSearchEnabled) {
      const searchLabel = deepResearch ? `Deep Research: ${prompt.slice(0, 60)}` : `Searching web: ${prompt.slice(0, 60)}`;
      send('tool_step', { actionType: 'web_fetch', title: searchLabel, targetLocation: 'Web Search', openedResource: prompt.slice(0, 60) });
      try {
        webSources = deepResearch ? await runDeepResearch(prompt) : await searchWeb(prompt, 5);
        if (webSources.length > 0) send('sources', { sources: webSources });
      } catch {}
    }

    const webEvidenceBlock = webSources.length > 0
      ? `\n\n[Live Retrieved Web Sources — cite inline as [1], [2], etc.]\n${webSources.map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${(s.excerpt || s.snippet || '').slice(0, 800)}`).join('\n\n')}`
      : '';

    const history = (histRes.data || []).map((m, idx, arr) =>
      idx === arr.length - 1 && m.role === 'user'
        ? { role: 'user', content: userMsgContent + webEvidenceBlock, imageAttachments }
        : m,
    );
    const memories = memRes.data || [];
    const project = projRes.data || null;

    const styleDirective = styleRes?.data?.instructions || 'Be clear, warm, thorough, and structured like Claude Max.';

    const systemParts = [
      'You are Verdant Max (Claude Desktop with Emerald Green design), an advanced desktop AI workspace with live tool calling (Workspace FS, Shell Terminal, Live Web Browser, Web Search, Deep Research, and morluto/rea MCP).',
      `Style directive (${styleRes?.data?.name || writingStyle}): ${styleDirective}`,
      `Active workspace: ${workspacePath}. Built-in REA repo: /home/user/rea.`,
      'Use your tools autonomously whenever inspecting files, running commands, browsing live URLs, or analyzing applications with REA. When building interactive UI/dashboards, output complete standalone ```html, ```svg, ```mermaid, or ```jsx blocks for the live Artifact Drawer.',
    ];
    if (project?.system_prompt) systemParts.push(`Project Instructions (${project.name}): ${project.system_prompt}`);
    if (memories.length > 0) systemParts.push(`Saved User Memories:\n${memories.map((m) => `- [${m.category}] ${m.content}`).join('\n')}`);
    const systemPrompt = systemParts.join('\n\n');

    const toolCallsLog = [];
    const createdArtifacts = [];
    let fullContent = '';
    let fullThinking = '';
    let routedVia = '';
    let resolvedModel = model || provider?.default_model || 'auto';
    let usage = {};

    const useExternal = provider && provider.kind !== 'local_engine' && provider.wire_protocol !== 'local' && provider.base_url;

    if (useExternal) {
      try {
        const allowed = reaEnabled
          ? null
          : ['list_directory', 'read_file', 'write_file', 'edit_file', 'search_code', 'run_terminal', 'web_browse'];

        const runner = agenticTools ? runExternalToolLoop : streamExternalLLM;
        const result = await runner({
          provider,
          model: resolvedModel,
          systemPrompt,
          messages: history,
          workspacePath,
          allowedTools: allowed,
          thinkingBudget,
          onThinking: (chunk) => { fullThinking += chunk; send('thinking', { delta: chunk }); },
          onDelta: (chunk) => { fullContent += chunk; send('delta', { delta: chunk }); },
          onToolStep: async (st) => {
            const compact = { tool: st.tool, actionType: st.actionType, title: st.title, targetLocation: st.targetLocation, openedResource: st.openedResource };
            toolCallsLog.push(compact);
            send('tool_step', compact);
          },
          onMeta: (meta) => {
            if (meta.routedVia) routedVia = meta.routedVia;
            if (meta.model) resolvedModel = meta.model;
            send('meta', meta);
          },
        });
        fullContent = result.content || fullContent;
        fullThinking = result.thinking || fullThinking;
        routedVia = result.routedVia || provider.name;
        resolvedModel = result.model || resolvedModel;
        usage = result.usage || {};
      } catch (extErr) {
        const notice = `> **Gateway Notice (\`${provider.name}\`):** Could not reach \`${provider.base_url}\` — ${extErr.message}\n>\n> *Falling back to Built-in Local Workspace Engine for this turn.*\n\n---\n\n`;
        send('delta', { delta: notice });
        fullContent += notice;

        const fallback = await runLocalWorkspaceChat({
          prompt, workspacePath, thinkingBudget, memories, project, webSources, deepResearch, attachments,
          onThinking: (c) => { fullThinking += c; send('thinking', { delta: c }); },
          onDelta: (c) => { fullContent += c; send('delta', { delta: c }); },
          onToolStep: async (st) => { toolCallsLog.push(st); send('tool_step', st); },
          onArtifact: async (art) => {
            const { data: savedArt } = await supabase.from('artifacts').insert({ conversation_id: conversationId, ...art }).select().single();
            if (savedArt) { createdArtifacts.push(savedArt); send('artifact', savedArt); }
          },
        });
        routedVia = `${provider.name} (unreachable) → Local Engine`;
        usage = fallback.usage;
      }
    } else {
      const localRes = await runLocalWorkspaceChat({
        prompt, workspacePath, thinkingBudget, memories, project, webSources, deepResearch, attachments,
        onThinking: (c) => { fullThinking += c; send('thinking', { delta: c }); },
        onDelta: (c) => { fullContent += c; send('delta', { delta: c }); },
        onToolStep: async (st) => { toolCallsLog.push(st); send('tool_step', st); },
        onArtifact: async (art) => {
          const { data: savedArt } = await supabase.from('artifacts').insert({ conversation_id: conversationId, ...art }).select().single();
          if (savedArt) { createdArtifacts.push(savedArt); send('artifact', savedArt); }
        },
      });
      routedVia = localRes.routedVia;
      resolvedModel = localRes.model;
      usage = localRes.usage;
    }

    if (createdArtifacts.length === 0 && fullContent) {
      const extracted = extractArtifactsFromMarkdown(fullContent);
      for (const art of extracted.slice(0, 2)) {
        const { data: savedArt } = await supabase.from('artifacts').insert({ conversation_id: conversationId, ...art }).select().single();
        if (savedArt) { createdArtifacts.push(savedArt); send('artifact', savedArt); }
      }
    }

    const thinkingDurationMs = fullThinking ? Math.max(400, Date.now() - streamStartMs) : 0;

    let savedAssistant = {
      id: `ephemeral-${Date.now()}`,
      conversation_id: conversationId || '',
      role: 'assistant',
      content: fullContent,
      thinking: fullThinking,
      thinking_duration_ms: thinkingDurationMs,
      sources: webSources,
      routed_via: routedVia,
      model: resolvedModel,
      tool_calls: toolCallsLog,
      artifacts: createdArtifacts.map((a) => ({ id: a.id, title: a.title, artifact_type: a.artifact_type, language: a.language })),
      usage,
      created_at: new Date().toISOString(),
    };

    if (!ephemeral && conversationId) {
      const { data } = await supabase.from('messages').insert({
        conversation_id: conversationId,
        role: 'assistant',
        content: fullContent,
        thinking: fullThinking,
        thinking_duration_ms: thinkingDurationMs,
        sources: webSources,
        routed_via: routedVia,
        model: resolvedModel,
        tool_calls: toolCallsLog,
        artifacts: createdArtifacts.map((a) => ({ id: a.id, title: a.title, artifact_type: a.artifact_type, language: a.language })),
        usage,
      }).select().single();
      if (data) savedAssistant = data;
      await supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId);
    }

    send('done', { message: savedAssistant, artifacts: createdArtifacts, sources: webSources, routedVia, model: resolvedModel, usage });
    res.end();
  } catch (err) {
    send('error', { message: err.message });
    res.end();
  }
});

// ---------- Artifacts ----------
app.get('/api/artifacts', async (_req, res) => {
  const { data, error } = await supabase.from('artifacts').select('*').order('updated_at', { ascending: false }).limit(50);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/artifacts', async (req, res) => {
  try {
    const { data, error } = await supabase.from('artifacts').insert({
      conversation_id: req.body.conversation_id || null,
      title: req.body.title || 'Untitled Artifact',
      artifact_type: req.body.artifact_type || 'code',
      language: req.body.language || 'text',
      content: req.body.content || '',
      version: 1,
    }).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/artifacts/:id', async (req, res) => {
  try {
    const { data: existing } = await supabase.from('artifacts').select('version').eq('id', req.params.id).single();
    const nextVersion = (existing?.version || 1) + 1;
    const { data, error } = await supabase
      .from('artifacts')
      .update({
        title: req.body.title,
        content: req.body.content,
        version: nextVersion,
        updated_at: new Date().toISOString(),
      })
      .eq('id', req.params.id)
      .select()
      .single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/artifacts/:id/save-to-workspace', async (req, res) => {
  try {
    const { data: art, error } = await supabase.from('artifacts').select('*').eq('id', req.params.id).single();
    if (error || !art) return res.status(404).json({ error: 'Artifact not found' });
    const workspacePath = req.body.workspacePath || '/home/user/workspace';
    const extMap = { html: 'html', svg: 'svg', react: 'tsx', mermaid: 'mmd', code: art.language || 'txt' };
    const ext = extMap[art.artifact_type] || 'txt';
    const fileName = req.body.fileName || `${art.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ext}`;
    const result = await writeWorkspaceFile(fileName, art.content, workspacePath);
    await supabase.from('artifacts').update({ file_path: result.path, updated_at: new Date().toISOString() }).eq('id', art.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- Workspace / Claude Code Endpoints ----------
app.get('/api/workspace/tree', async (req, res) => {
  try { res.json(await listDirectoryTree(String(req.query.path || '/home/user/workspace'), Math.min(4, Number(req.query.depth || 3)))); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.get('/api/workspace/file', async (req, res) => {
  try { res.json(await readWorkspaceFile(String(req.query.path || ''), Number(req.query.start || 1), Number(req.query.end || 1000))); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.put('/api/workspace/file', async (req, res) => {
  try { res.json(await writeWorkspaceFile(req.body.path, req.body.content, req.body.baseDir)); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/workspace/edit', async (req, res) => {
  try { res.json(await editWorkspaceFile(req.body.path, req.body.oldText, req.body.newText, req.body.baseDir)); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.get('/api/workspace/search', async (req, res) => {
  try { res.json(await searchCodebase(String(req.query.path || '/home/user/workspace'), String(req.query.q || ''))); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.get('/api/workspace/git', async (req, res) => {
  try { res.json(await getGitInfo(String(req.query.path || '/home/user/verdant-desktop'))); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/terminal/exec', async (req, res) => {
  try {
    if (!req.body.command) return res.status(400).json({ error: 'command required' });
    res.json(await runShellCommand(req.body.command, req.body.cwd || '/home/user/workspace', 15000));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/web/fetch', async (req, res) => {
  try { res.json(await webFetchUrl(req.body.url)); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

// ---------- Cowork Autonomous Tasks ----------
app.get('/api/cowork/tasks', async (_req, res) => {
  const { data, error } = await supabase.from('cowork_tasks').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/cowork/tasks', async (req, res) => {
  try {
    const { data, error } = await supabase.from('cowork_tasks').insert({
      title: req.body.title || 'New Cowork Task',
      goal: req.body.goal || '',
      workspace_path: req.body.workspace_path || '/home/user/workspace',
      status: 'queued',
      autonomy_mode: req.body.autonomy_mode || 'ask_destructive',
      schedule_label: req.body.schedule_label || 'On demand',
      plan: req.body.plan || [
        { id: 'p1', title: 'Explore workspace & read context files', status: 'pending' },
        { id: 'p2', title: 'Browse live docs & run REA analysis', status: 'pending' },
        { id: 'p3', title: 'Write deliverable to workspace', status: 'pending' },
        { id: 'p4', title: 'Verify outputs & summarize', status: 'pending' },
      ],
      files_touched: [],
    }).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/cowork/tasks/:id', async (req, res) => {
  const { error } = await supabase.from('cowork_tasks').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

app.post('/api/cowork/tasks/:id/run', async (req, res) => {
  try {
    const { data: task, error } = await supabase.from('cowork_tasks').select('*').eq('id', req.params.id).single();
    if (error || !task) return res.status(404).json({ error: 'Task not found' });
    const { data: activeProvider } = await supabase.from('provider_configs').select('*').eq('is_active', true).limit(1).single();
    await supabase.from('cowork_tasks').update({ status: 'running', updated_at: new Date().toISOString() }).eq('id', task.id);

    const run = await launchMultiAgentRun({
      title: `Cowork: ${task.title}`,
      mission: task.goal,
      mode: 'cowork',
      workspacePath: task.workspace_path || '/home/user/workspace',
      targetInspectPath: task.goal.toLowerCase().includes('rea') ? '/home/user/rea' : (task.workspace_path || '/home/user/workspace'),
      provider: activeProvider,
      model: activeProvider?.default_model || 'auto',
      autonomyMode: IS_VERCEL ? 'autonomous' : (req.body.autonomyMode || task.autonomy_mode || 'ask_destructive'),
      roster: ['orchestrator', 'explorer', 'browser_agent', 'rea_analyst', 'coder', 'verifier', 'reviewer'],
      coworkTaskId: task.id,
      syncWait: IS_VERCEL,
    });

    await supabase.from('cowork_tasks').update({ agent_run_id: run.id }).eq('id', task.id);
    res.json({ ok: true, task, run });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- Multi-Agent Runs & Live Step-by-Step SSE Stream ----------
app.get('/api/agents/runs', async (_req, res) => {
  const { data, error } = await supabase.from('agent_runs').select('*').order('started_at', { ascending: false }).limit(30);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.get('/api/agents/runs/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const [runRes, nodesRes, stepsRes] = await Promise.all([
      supabase.from('agent_runs').select('*').eq('id', id).single(),
      supabase.from('agent_nodes').select('*').eq('run_id', id).order('started_at', { ascending: true }),
      supabase.from('agent_steps').select('*').eq('run_id', id).order('step_index', { ascending: true }),
    ]);
    if (runRes.error) return res.status(404).json({ error: 'Run not found' });
    res.json({ run: runRes.data, nodes: nodesRes.data || [], steps: stepsRes.data || [], pendingApprovals: listPendingApprovals(id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/agents/runs', async (req, res) => {
  try {
    const {
      title,
      mission,
      mode = 'agents',
      workspacePath = '/home/user/workspace',
      targetInspectPath = '/home/user/rea',
      browseUrl = '',
      autonomyMode = 'autonomous',
      roster,
      customAgentKeys = [],
      providerId,
      model,
    } = req.body;

    let provider = null;
    if (providerId) {
      const { data } = await supabase.from('provider_configs').select('*').eq('id', providerId).single();
      provider = data;
    } else {
      const { data } = await supabase.from('provider_configs').select('*').eq('is_active', true).limit(1).single();
      provider = data;
    }

    const run = await launchMultiAgentRun({
      title: title || (mission || 'Multi-Agent Swarm Mission').slice(0, 72),
      mission: mission || 'Inspect /home/user/rea, visit https://rea.tools with the Web Browser Subagent, write an audit summary, and verify via terminal.',
      mode,
      workspacePath,
      targetInspectPath,
      browseUrl,
      provider,
      model: model || provider?.default_model || 'auto',
      autonomyMode: IS_VERCEL ? 'autonomous' : autonomyMode,
      roster: Array.isArray(roster) && roster.length ? roster : ['orchestrator', 'explorer', 'browser_agent', 'rea_analyst', 'coder', 'verifier', 'reviewer'],
      customAgentKeys: Array.isArray(customAgentKeys) ? customAgentKeys : [],
      syncWait: IS_VERCEL,
    });
    res.json(run);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/agents/runs/:id/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ runId: req.params.id })}\n\n`);
  const unsub = subscribeToRun(req.params.id, res);
  const keepalive = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 15000);
  req.on('close', () => { clearInterval(keepalive); unsub(); });
});

app.get('/api/agents/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ global: true })}\n\n`);
  const unsub = subscribeGlobal(res);
  const keepalive = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 15000);
  req.on('close', () => { clearInterval(keepalive); unsub(); });
});

app.post('/api/agents/runs/:id/pause', (req, res) => res.json(pauseRun(req.params.id)));
app.post('/api/agents/runs/:id/resume', (req, res) => res.json(resumeRun(req.params.id)));
app.post('/api/agents/steps/:stepId/approve', (req, res) => {
  const { approved = true, approveAll = false } = req.body || {};
  res.json(resolveApproval(req.params.stepId, approved, approveAll));
});

// ---------- MCP Servers & Built-in REA Bridge ----------
app.get('/api/mcp/servers', async (_req, res) => {
  const { data, error } = await supabase.from('mcp_servers').select('*').order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/mcp/servers', async (req, res) => {
  const id = req.body.id || `mcp_${Date.now()}`;
  const { data, error } = await supabase.from('mcp_servers').upsert({
    id, name: req.body.name || 'Custom MCP Server', description: req.body.description || '',
    transport: req.body.transport || 'http', command: req.body.command || '', args: req.body.args || [],
    url: req.body.url || '', enabled: req.body.enabled !== false, builtin: false,
    tool_families: req.body.tool_families || ['custom'], status: 'ready',
  }, { onConflict: 'id' }).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.put('/api/mcp/servers/:id', async (req, res) => {
  const { data, error } = await supabase.from('mcp_servers').update(req.body).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/mcp/servers/:id', async (req, res) => {
  const { error } = await supabase.from('mcp_servers').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

app.get('/api/rea/doctor', async (_req, res) => res.json(await reaDoctor()));
app.post('/api/rea/inspect', async (req, res) => {
  try { res.json(await reaInspectApplication(req.body.targetPath || '/home/user/rea')); }
  catch (err) { res.status(400).json({ error: err.message }); }
});
app.post('/api/rea/evidence', async (req, res) => {
  try { res.json(await reaCaptureEvidence(req.body.filePath, req.body.startLine, req.body.endLine, req.body.claim)); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

if (!IS_VERCEL) {
  const distPath = path.resolve(__dirname, '../dist');
  app.use(express.static(distPath));

  (async () => {
    const seedStatus = await seedDatabaseIfNeeded();
    console.log('[verdant-api] Seed check:', JSON.stringify(seedStatus));
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[verdant-api] Running on http://0.0.0.0:${PORT}`);
    });
  })();
}

export default app;
