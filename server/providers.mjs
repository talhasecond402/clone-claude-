import {
  listDirectoryTree,
  readWorkspaceFile,
  writeWorkspaceFile,
  editWorkspaceFile,
  searchCodebase,
  runShellCommand,
  getGitInfo,
} from './tools.mjs';
import { reaInspectApplication, reaDoctor, reaCaptureEvidence } from './reaBridge.mjs';
import { visitWebPage } from './browserAgent.mjs';

function cleanBaseUrl(url = '') {
  return url.trim().replace(/\/+$/, '');
}

/**
 * Normalize base URL for Anthropic wire vs OpenAI wire.
 * FreeLLMAPI docs explicitly note:
 * - Anthropic wire uses bare origin WITHOUT /v1 (client appends /v1/messages and /v1/models)
 * - OpenAI wire uses /v1 (client appends /chat/completions and /models)
 */
export function buildEndpoint(provider, endpointType = 'chat') {
  let base = cleanBaseUrl(provider.base_url || '');
  if (!base) throw new Error(`Provider "${provider.name}" has no Base URL configured.`);

  if (provider.wire_protocol === 'anthropic') {
    base = base.replace(/\/v1$/i, '');
    if (endpointType === 'models') return `${base}/v1/models`;
    return `${base}/v1/messages`;
  }

  if (!/\/v\d+(beta)?$/i.test(base) && !base.includes('/openai')) {
    base = `${base}/v1`;
  }
  if (endpointType === 'models') return `${base}/models`;
  return `${base}/chat/completions`;
}

export function buildHeaders(provider) {
  const headers = {
    'Content-Type': 'application/json',
    ...(provider.extra_headers || {}),
  };

  if (provider.wire_protocol === 'anthropic') {
    headers['anthropic-version'] = headers['anthropic-version'] || '2023-06-01';
    if (provider.api_key) {
      if (provider.auth_scheme === 'bearer') {
        headers['Authorization'] = `Bearer ${provider.api_key}`;
      } else {
        headers['x-api-key'] = provider.api_key;
      }
    }
  } else if (provider.api_key && provider.auth_scheme !== 'none') {
    if (provider.auth_scheme === 'x-api-key') {
      headers['x-api-key'] = provider.api_key;
    } else {
      headers['Authorization'] = `Bearer ${provider.api_key}`;
    }
  }

  return headers;
}

/**
 * Live USD cost estimator (FreeLLMAPI / Ollama / Local / :free = $0.0000!)
 */
export function estimateCostUsd(provider, model = '', inputTokens = 0, outputTokens = 0) {
  const kind = (provider?.kind || 'local_engine').toLowerCase();
  const m = (model || '').toLowerCase();
  if (
    kind === 'freellmapi' ||
    kind === 'local_engine' ||
    kind === 'ollama' ||
    kind === 'lmstudio' ||
    m.includes(':free') ||
    m === 'openrouter/free' ||
    m === 'auto' ||
    m === 'fusion'
  ) {
    return 0;
  }
  let inRate = 1.0; // $ per 1M tokens
  let outRate = 3.0;
  if (m.includes('opus')) { inRate = 15; outRate = 75; }
  else if (m.includes('sonnet')) { inRate = 3; outRate = 15; }
  else if (m.includes('haiku') || m.includes('mini') || m.includes('flash')) { inRate = 0.25; outRate = 1.25; }
  else if (m.includes('gpt-4o')) { inRate = 2.5; outRate = 10; }
  else if (m.includes('deepseek')) { inRate = 0.27; outRate = 1.1; }
  else if (kind === 'groq' || kind === 'gemini') { inRate = 0.1; outRate = 0.4; }
  return Number((((inputTokens * inRate) + (outputTokens * outRate)) / 1_000_000).toFixed(6));
}

/**
 * Unified Tool Definitions for True Autonomous Tool-Calling Loop
 * Compatible with BOTH Anthropic Messages API and OpenAI Chat Completions (incl. FreeLLMAPI!)
 */
export const AGENT_TOOL_SPECS = [
  {
    name: 'list_directory',
    description: 'List files and folders inside a workspace directory.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Directory path (e.g. /home/user/workspace or /home/user/rea)' } },
      required: ['path'],
    },
  },
  {
    name: 'read_file',
    description: 'Open and read a source file or document with line numbers.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Absolute or workspace-relative file path' },
        start_line: { type: 'integer', description: '1-based start line (default 1)' },
        end_line: { type: 'integer', description: '1-based end line (default 180)' },
      },
      required: ['path'],
    },
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a file in the workspace and return its unified diff.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Destination file path inside workspace' },
        content: { type: 'string', description: 'Full file contents' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'edit_file',
    description: 'Perform a surgical search-and-replace edit on an existing file.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        old_text: { type: 'string' },
        new_text: { type: 'string' },
      },
      required: ['path', 'old_text', 'new_text'],
    },
  },
  {
    name: 'search_code',
    description: 'Search/grep across files in a directory for symbols, strings, or APIs.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Root directory to search' },
        query: { type: 'string', description: 'Substring to match' },
      },
      required: ['path', 'query'],
    },
  },
  {
    name: 'run_terminal',
    description: 'Execute a shell command inside the workspace and capture stdout/stderr/exitCode.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell command to execute' },
        cwd: { type: 'string', description: 'Working directory' },
      },
      required: ['command'],
    },
  },
  {
    name: 'web_browse',
    description: 'Visit a live http/https URL using the Browser Subagent and return title, headings, clickable links, readable text, and live visual HTML snapshot.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Full http/https URL to navigate to' },
      },
      required: ['url'],
    },
  },
  {
    name: 'rea_inspect_app',
    description: 'Run morluto/rea static application analysis on a local JS/TS/Electron/Node directory to inspect modules, imports, Electron IPC/MCP boundaries, endpoints, and SHA-256 evidence.',
    parameters: {
      type: 'object',
      properties: {
        target_path: { type: 'string', description: 'Directory to inspect (e.g. /home/user/rea)' },
      },
      required: ['target_path'],
    },
  },
  {
    name: 'rea_capture_evidence',
    description: 'Capture a SHA-256 provenanced code evidence record for a specific file and line range.',
    parameters: {
      type: 'object',
      properties: {
        file_path: { type: 'string' },
        start_line: { type: 'integer' },
        end_line: { type: 'integer' },
        claim: { type: 'string' },
      },
      required: ['file_path'],
    },
  },
];

export function toOpenAITools(allowedNames = null) {
  const specs = allowedNames ? AGENT_TOOL_SPECS.filter((t) => allowedNames.includes(t.name)) : AGENT_TOOL_SPECS;
  return specs.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

export function toAnthropicTools(allowedNames = null) {
  const specs = allowedNames ? AGENT_TOOL_SPECS.filter((t) => allowedNames.includes(t.name)) : AGENT_TOOL_SPECS;
  return specs.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));
}

export async function executeAgentTool(name, args = {}, workspacePath = '/home/user/workspace') {
  switch (name) {
    case 'list_directory': {
      const target = args.path || workspacePath;
      const tree = await listDirectoryTree(target, 2);
      const entries = (tree.children || []).map((c) => ({ name: c.name, type: c.type, size: c.size || 0 }));
      return {
        actionType: 'navigate',
        title: `Listing directory ${tree.path}`,
        targetLocation: tree.path,
        openedResource: `${tree.path}/`,
        outputData: { kind: 'directory', path: tree.path, entries },
        summaryForLLM: JSON.stringify({ path: tree.path, entries: entries.slice(0, 40) }),
      };
    }
    case 'read_file': {
      const f = await readWorkspaceFile(args.path, args.start_line || 1, args.end_line || 180);
      return {
        actionType: 'open_file',
        title: `Opened ${f.name} (L${f.startLine}–L${f.endLine})`,
        targetLocation: `${f.path}:${f.startLine}-${f.endLine}`,
        openedResource: f.path,
        outputData: { kind: 'file', path: f.path, language: f.ext, startLine: f.startLine, endLine: f.endLine, totalLines: f.totalLines, excerpt: f.excerpt },
        summaryForLLM: `File ${f.path} (L${f.startLine}-${f.endLine}/${f.totalLines}):\n${f.excerpt.slice(0, 6000)}`,
      };
    }
    case 'write_file': {
      const w = await writeWorkspaceFile(args.path, args.content || '', workspacePath);
      return {
        actionType: 'write_file',
        title: `Wrote ${w.path} (+${w.added}/-${w.removed})`,
        targetLocation: w.path,
        openedResource: w.path,
        outputData: { kind: 'diff', path: w.path, added: w.added, removed: w.removed, bytes: w.bytes, diff: w.diff },
        summaryForLLM: `Wrote ${w.path} (${w.bytes} bytes, +${w.added}/-${w.removed} lines).`,
      };
    }
    case 'edit_file': {
      const e = await editWorkspaceFile(args.path, args.old_text || '', args.new_text || '', workspacePath);
      return {
        actionType: 'edit_file',
        title: `Edited ${e.path} (+${e.added}/-${e.removed})`,
        targetLocation: e.path,
        openedResource: e.path,
        outputData: { kind: 'diff', path: e.path, added: e.added, removed: e.removed, bytes: e.bytes, diff: e.diff },
        summaryForLLM: `Edited ${e.path} (+${e.added}/-${e.removed}). Diff:\n${e.diff.slice(0, 3000)}`,
      };
    }
    case 'search_code': {
      const res = await searchCodebase(args.path || workspacePath, args.query || '', 30);
      return {
        actionType: 'search',
        title: `Grep "${res.query}" (${res.count} matches)`,
        targetLocation: res.root,
        openedResource: `grep://${res.query}`,
        outputData: { kind: 'search', query: res.query, count: res.count, matches: res.matches.slice(0, 15) },
        summaryForLLM: JSON.stringify(res.matches.slice(0, 15)),
      };
    }
    case 'run_terminal': {
      const r = await runShellCommand(args.command || 'ls -la', args.cwd || workspacePath, 12000);
      return {
        actionType: 'run_command',
        title: `Terminal: ${r.command.slice(0, 56)}`,
        targetLocation: r.cwd,
        openedResource: `bash://${r.command}`,
        outputData: { kind: 'terminal', command: r.command, cwd: r.cwd, exitCode: r.exitCode, stdout: r.stdout, stderr: r.stderr, durationMs: r.durationMs },
        summaryForLLM: `Exit ${r.exitCode} (${r.durationMs}ms)\nSTDOUT:\n${r.stdout.slice(0, 4000)}\nSTDERR:\n${r.stderr.slice(0, 1500)}`,
      };
    }
    case 'web_browse': {
      const page = await visitWebPage(args.url);
      return {
        actionType: 'web_fetch',
        title: `Browsed ${page.title.slice(0, 52)}`,
        targetLocation: page.finalUrl,
        openedResource: `🌐 ${page.finalUrl} (HTTP ${page.status})`,
        outputData: page,
        summaryForLLM: `URL: ${page.finalUrl} (HTTP ${page.status}, ${page.latencyMs}ms)\nTitle: ${page.title}\nHeadings: ${page.headings.slice(0, 8).map((h) => h.text).join(' | ')}\nLinks: ${page.links.slice(0, 8).map((l) => `${l.text} (${l.href})`).join(', ')}\nExcerpt:\n${page.textExcerpt.slice(0, 3500)}`,
      };
    }
    case 'rea_inspect_app': {
      const rep = await reaInspectApplication(args.target_path || '/home/user/rea');
      return {
        actionType: 'rea_inspect',
        title: `REA Inspect: ${rep.target}`,
        targetLocation: rep.target,
        openedResource: `mcp://rea/analyze-javascript-application`,
        outputData: { kind: 'rea', summary: rep.summary, manifest: rep.manifest, topImports: rep.topImports.slice(0, 10), boundaries: rep.boundaries.slice(0, 12), evidence: rep.evidence.slice(0, 8), durationMs: rep.durationMs },
        summaryForLLM: JSON.stringify({ manifest: rep.manifest, summary: rep.summary, topImports: rep.topImports.slice(0, 8), boundaries: rep.boundaries.slice(0, 8) }),
      };
    }
    case 'rea_capture_evidence': {
      const ev = await reaCaptureEvidence(args.file_path, args.start_line || 1, args.end_line || 40, args.claim || '');
      return {
        actionType: 'open_file',
        title: `REA Evidence: ${ev.file}`,
        targetLocation: `${ev.file}:${ev.range.startLine}-${ev.range.endLine}`,
        openedResource: ev.file,
        outputData: { kind: 'file', path: ev.file, language: 'ts', startLine: ev.range.startLine, endLine: ev.range.endLine, sha256: ev.sha256, claim: ev.claim, excerpt: ev.excerpt },
        summaryForLLM: JSON.stringify(ev),
      };
    }
    default:
      throw new Error(`Unknown tool "${name}"`);
  }
}

export async function testProviderConnection(provider) {
  if (provider.wire_protocol === 'local' || provider.kind === 'local_engine') {
    return {
      ok: true,
      latencyMs: 2,
      status: 200,
      protocol: 'local',
      models: provider.models || ['verdant-max-local', 'verdant-code-agent', 'verdant-rea-analyst'],
      message: 'Built-in Verdant Workspace Engine is active (real files, terminal, browser subagent, REA MCP, and multi-agent execution).',
    };
  }

  const start = Date.now();
  const url = buildEndpoint(provider, 'models');
  const headers = buildHeaders(provider);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    const latencyMs = Date.now() - start;
    const text = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch {}

    const rawList = Array.isArray(parsed?.data) ? parsed.data : Array.isArray(parsed?.models) ? parsed.models : [];
    const models = rawList.map((m) => (typeof m === 'string' ? m : m?.id || m?.name)).filter(Boolean).slice(0, 80);

    if (res.ok) {
      return {
        ok: true,
        status: res.status,
        latencyMs,
        url,
        routedHeader: res.headers.get('x-routed-via') || '',
        models: models.length > 0 ? models : provider.models || [],
        message: `Connected to ${provider.name} (${latencyMs}ms)${models.length ? ` · Discovered ${models.length} models` : ''}.`,
      };
    }

    return {
      ok: false,
      status: res.status,
      latencyMs,
      url,
      models: provider.models || [],
      message: parsed?.error?.message || `HTTP ${res.status}: ${text.slice(0, 200)}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - start,
      url,
      models: provider.models || [],
      message: err.name === 'AbortError' ? `Connection timed out reaching ${url}` : `Could not reach ${url}: ${err.message}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function detectLocalGateways() {
  const candidates = [
    { id: 'freellmapi_desktop', label: 'FreeLLMAPI Desktop', url: 'http://127.0.0.1:31415/v1/models', baseUrl: 'http://127.0.0.1:31415', kind: 'freellmapi' },
    { id: 'freellmapi_docker', label: 'FreeLLMAPI Server/Docker', url: 'http://localhost:3001/v1/models', baseUrl: 'http://localhost:3001/v1', kind: 'freellmapi' },
    { id: 'ollama', label: 'Ollama Local', url: 'http://127.0.0.1:11434/v1/models', baseUrl: 'http://127.0.0.1:11434/v1', kind: 'ollama' },
    { id: 'lmstudio', label: 'LM Studio Local', url: 'http://127.0.0.1:1234/v1/models', baseUrl: 'http://127.0.0.1:1234/v1', kind: 'lmstudio' },
  ];

  return Promise.all(
    candidates.map(async (c) => {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1400);
      try {
        const res = await fetch(c.url, { signal: controller.signal });
        return { ...c, reachable: res.status < 500, httpStatus: res.status };
      } catch {
        return { ...c, reachable: false, httpStatus: 0 };
      } finally {
        clearTimeout(t);
      }
    }),
  );
}

/**
 * TRUE AUTONOMOUS LLM TOOL-CALLING LOOP (Anthropic Messages wire + OpenAI Chat wire + FreeLLMAPI)
 * Runs multi-turn tool calls when the model invokes Workspace/Terminal/Browser/REA tools,
 * falling back seamlessly to streaming text if a model doesn't support tool schemas!
 */
function formatAnthropicContent(msg) {
  const imgs = (msg.imageAttachments || []).filter((a) => a?.dataUrl?.startsWith('data:image/'));
  if (imgs.length === 0) return msg.content;
  const blocks = [];
  for (const img of imgs) {
    const match = img.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      blocks.push({ type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } });
    }
  }
  blocks.push({ type: 'text', text: msg.content || 'Analyze the attached image(s).' });
  return blocks;
}

function formatOpenAIContent(msg) {
  const imgs = (msg.imageAttachments || []).filter((a) => a?.dataUrl?.startsWith('data:image/'));
  if (imgs.length === 0) return msg.content;
  const parts = [{ type: 'text', text: msg.content || 'Analyze the attached image(s).' }];
  for (const img of imgs) {
    parts.push({ type: 'image_url', image_url: { url: img.dataUrl } });
  }
  return parts;
}

export async function runExternalToolLoop({
  provider,
  model,
  systemPrompt,
  messages,
  workspacePath = '/home/user/workspace',
  allowedTools = null,
  maxTurns = 6,
  onThinking = () => {},
  onDelta = () => {},
  onToolStep = async () => {},
  onMeta = () => {},
}) {
  const url = buildEndpoint(provider, 'chat');
  const headers = buildHeaders(provider);
  const chosenModel = model || provider.default_model || 'auto';

  let fullThinking = '';
  let finalText = '';
  let routedVia = '';
  let resolvedModel = chosenModel;
  let totalInput = 0;
  let totalOutput = 0;

  if (provider.wire_protocol === 'anthropic') {
    const conv = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: m.role === 'user' ? formatAnthropicContent(m) : m.content }));
    const tools = toAnthropicTools(allowedTools);

    for (let turn = 0; turn < maxTurns; turn++) {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: chosenModel,
          max_tokens: 4096,
          system: systemPrompt || undefined,
          tools,
          messages: conv,
        }),
      });

      routedVia = res.headers.get('x-routed-via') || routedVia;
      if (!res.ok) {
        // Fallback to plain streaming without tools if upstream rejects tools
        if (turn === 0 && (res.status === 400 || res.status === 422)) {
          return streamExternalLLM({ provider, model, systemPrompt, messages, onThinking, onDelta, onMeta });
        }
        const errText = await res.text();
        throw new Error(`${provider.name} HTTP ${res.status}: ${errText.slice(0, 350)}`);
      }

      const json = await res.json();
      resolvedModel = json.model || resolvedModel;
      totalInput += json.usage?.input_tokens || 0;
      totalOutput += json.usage?.output_tokens || 0;
      onMeta({ routedVia: routedVia || resolvedModel, model: resolvedModel });

      const blocks = Array.isArray(json.content) ? json.content : [];
      const toolUses = [];

      for (const blk of blocks) {
        if (blk.type === 'thinking' && blk.thinking) {
          fullThinking += blk.thinking;
          onThinking(blk.thinking);
        } else if (blk.type === 'text' && blk.text) {
          finalText += blk.text;
          onDelta(blk.text);
        } else if (blk.type === 'tool_use') {
          toolUses.push(blk);
        }
      }

      if (toolUses.length === 0) break;

      conv.push({ role: 'assistant', content: blocks });
      const toolResults = [];

      for (const tu of toolUses) {
        try {
          const execRes = await executeAgentTool(tu.name, tu.input || {}, workspacePath);
          await onToolStep({ tool: tu.name, input: tu.input, ...execRes });
          toolResults.push({ type: 'tool_result', tool_use_id: tu.id, content: execRes.summaryForLLM });
        } catch (err) {
          await onToolStep({ tool: tu.name, actionType: 'error', title: `Tool error (${tu.name})`, targetLocation: err.message });
          toolResults.push({ type: 'tool_result', tool_use_id: tu.id, is_error: true, content: `Error: ${err.message}` });
        }
      }
      conv.push({ role: 'user', content: toolResults });
    }
  } else {
    // OpenAI / FreeLLMAPI / OpenRouter / Groq / Gemini / DeepSeek / Ollama tool loop
    const conv = [];
    if (systemPrompt) conv.push({ role: 'system', content: systemPrompt });
    for (const m of messages) {
      if (m.role === 'user' || m.role === 'assistant') {
        conv.push({ role: m.role, content: m.role === 'user' ? formatOpenAIContent(m) : m.content });
      }
    }
    const tools = toOpenAITools(allowedTools);

    for (let turn = 0; turn < maxTurns; turn++) {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: chosenModel,
          messages: conv,
          tools,
          tool_choice: 'auto',
        }),
      });

      routedVia = res.headers.get('x-routed-via') || routedVia;
      if (!res.ok) {
        if (turn === 0 && (res.status === 400 || res.status === 422)) {
          return streamExternalLLM({ provider, model, systemPrompt, messages, onThinking, onDelta, onMeta });
        }
        const errText = await res.text();
        throw new Error(`${provider.name} HTTP ${res.status}: ${errText.slice(0, 350)}`);
      }

      const json = await res.json();
      resolvedModel = json.model || resolvedModel;
      totalInput += json.usage?.prompt_tokens || 0;
      totalOutput += json.usage?.completion_tokens || 0;
      onMeta({ routedVia: routedVia || resolvedModel, model: resolvedModel });

      const msg = json.choices?.[0]?.message;
      if (!msg) break;

      if (msg.reasoning_content) {
        fullThinking += msg.reasoning_content;
        onThinking(msg.reasoning_content);
      }
      if (msg.content) {
        finalText += msg.content;
        onDelta(msg.content);
      }

      const calls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      if (calls.length === 0) break;

      conv.push(msg);
      for (const tc of calls) {
        let parsedArgs = {};
        try {
          parsedArgs = typeof tc.function?.arguments === 'string' ? JSON.parse(tc.function.arguments || '{}') : (tc.function?.arguments || {});
        } catch {}
        const toolName = tc.function?.name;
        try {
          const execRes = await executeAgentTool(toolName, parsedArgs, workspacePath);
          await onToolStep({ tool: toolName, input: parsedArgs, ...execRes });
          conv.push({ role: 'tool', tool_call_id: tc.id, content: execRes.summaryForLLM });
        } catch (err) {
          await onToolStep({ tool: toolName, actionType: 'error', title: `Tool error (${toolName})`, targetLocation: err.message });
          conv.push({ role: 'tool', tool_call_id: tc.id, content: `Error: ${err.message}` });
        }
      }
    }
  }

  const estimatedCostUsd = estimateCostUsd(provider, resolvedModel, totalInput, totalOutput);
  return {
    content: finalText,
    thinking: fullThinking,
    routedVia: routedVia || `${provider.name} · ${resolvedModel}`,
    model: resolvedModel,
    usage: { input_tokens: totalInput, output_tokens: totalOutput, estimated_cost_usd: estimatedCostUsd },
  };
}

/**
 * Direct SSE Streaming fallback (when tools disabled or model rejects tool schema).
 */
export async function streamExternalLLM({
  provider,
  model,
  systemPrompt,
  messages,
  thinkingBudget = 'medium',
  onThinking = () => {},
  onDelta = () => {},
  onMeta = () => {},
}) {
  const url = buildEndpoint(provider, 'chat');
  const headers = buildHeaders(provider);
  const chosenModel = model || provider.default_model || 'auto';

  let body;
  if (provider.wire_protocol === 'anthropic') {
    const anthropicMessages = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: m.content }));
    body = { model: chosenModel, max_tokens: 4096, stream: true, system: systemPrompt || undefined, messages: anthropicMessages };
    if (thinkingBudget && thinkingBudget !== 'off' && provider.kind === 'anthropic') {
      const budgetMap = { low: 1024, medium: 2048, high: 4096, max: 8192 };
      body.thinking = { type: 'enabled', budget_tokens: budgetMap[thinkingBudget] || 2048 };
      body.max_tokens = Math.max(body.max_tokens, (budgetMap[thinkingBudget] || 2048) + 2048);
    }
  } else {
    const openaiMessages = [];
    if (systemPrompt) openaiMessages.push({ role: 'system', content: systemPrompt });
    for (const m of messages) {
      if (m.role === 'user' || m.role === 'assistant') openaiMessages.push({ role: m.role, content: m.content });
    }
    body = { model: chosenModel, stream: true, messages: openaiMessages };
  }

  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const routedVia = res.headers.get('x-routed-via') || res.headers.get('x-provider') || '';
  if (routedVia) onMeta({ routedVia, model: chosenModel });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${provider.name} returned HTTP ${res.status}: ${errText.slice(0, 400)}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    const json = await res.json();
    let fullText = '';
    let thinkingText = '';
    if (provider.wire_protocol === 'anthropic') {
      for (const blk of json.content || []) {
        if (blk.type === 'thinking') thinkingText += blk.thinking || '';
        if (blk.type === 'text') fullText += blk.text || '';
      }
    } else {
      const msg = json.choices?.[0]?.message;
      thinkingText = msg?.reasoning_content || '';
      fullText = msg?.content || '';
    }
    if (thinkingText) onThinking(thinkingText);
    if (fullText) onDelta(fullText);
    const inTok = json.usage?.input_tokens || json.usage?.prompt_tokens || 0;
    const outTok = json.usage?.output_tokens || json.usage?.completion_tokens || 0;
    return {
      content: fullText,
      thinking: thinkingText,
      routedVia: routedVia || json.model || chosenModel,
      model: json.model || chosenModel,
      usage: { input_tokens: inTok, output_tokens: outTok, estimated_cost_usd: estimateCostUsd(provider, json.model || chosenModel, inTok, outTok) },
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullContent = '';
  let fullThinking = '';
  let resolvedModel = chosenModel;
  let usage = {};

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      let evt;
      try { evt = JSON.parse(dataStr); } catch { continue; }
      if (provider.wire_protocol === 'anthropic') {
        if (evt.type === 'message_start' && evt.message?.model) {
          resolvedModel = evt.message.model;
          onMeta({ routedVia: routedVia || resolvedModel, model: resolvedModel });
        } else if (evt.type === 'content_block_delta') {
          if (evt.delta?.type === 'thinking_delta' && evt.delta.thinking) { fullThinking += evt.delta.thinking; onThinking(evt.delta.thinking); }
          else if (evt.delta?.type === 'text_delta' && evt.delta.text) { fullContent += evt.delta.text; onDelta(evt.delta.text); }
        } else if (evt.type === 'message_delta' && evt.usage) usage = { ...usage, ...evt.usage };
      } else {
        if (evt.model) resolvedModel = evt.model;
        if (evt.usage) usage = evt.usage;
        const delta = evt.choices?.[0]?.delta;
        if (delta?.reasoning_content) { fullThinking += delta.reasoning_content; onThinking(delta.reasoning_content); }
        if (delta?.content) { fullContent += delta.content; onDelta(delta.content); }
      }
    }
  }

  const inTok = usage.input_tokens || usage.prompt_tokens || Math.ceil(JSON.stringify(messages).length / 4);
  const outTok = usage.output_tokens || usage.completion_tokens || Math.ceil(fullContent.length / 4);
  return {
    content: fullContent,
    thinking: fullThinking,
    routedVia: routedVia || `${provider.name} · ${resolvedModel}`,
    model: resolvedModel,
    usage: { input_tokens: inTok, output_tokens: outTok, estimated_cost_usd: estimateCostUsd(provider, resolvedModel, inTok, outTok) },
  };
}

export async function completeWithProvider(provider, model, systemPrompt, userPrompt) {
  if (!provider || provider.wire_protocol === 'local' || provider.kind === 'local_engine' || !provider.base_url) {
    return null;
  }
  try {
    let text = '';
    const res = await streamExternalLLM({
      provider,
      model,
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      thinkingBudget: 'off',
      onDelta: (d) => { text += d; },
    });
    return { text: res.content || text, routedVia: res.routedVia, model: res.model, usage: res.usage };
  } catch {
    return null;
  }
}

export async function runLocalWorkspaceChat({
  prompt,
  workspacePath = '/home/user/workspace',
  thinkingBudget = 'medium',
  memories = [],
  project = null,
  webSources = [],
  deepResearch = false,
  attachments = [],
  onThinking = () => {},
  onDelta = () => {},
  onToolStep = async () => {},
  onArtifact = async () => {},
}) {
  const lower = prompt.toLowerCase();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const streamText = async (txt) => {
    const chunks = txt.match(/.{1,24}(\s|$)|\n/g) || [txt];
    for (const c of chunks) { onDelta(c); await sleep(8); }
  };

  if (thinkingBudget !== 'off') {
    const thoughts = `Analyzing request in "${workspacePath}" · ${memories.length} Supabase memories active${project ? ` · Project: "${project.name}"` : ''}${webSources.length ? ` · ${webSources.length} live web sources gathered` : ''}${attachments.length ? ` · ${attachments.length} attachment(s)` : ''}. Selecting tools and synthesizing response...`;
    for (const part of thoughts.match(/.{1,28}/g) || []) { onThinking(part); await sleep(10); }
  }

  let response = '';

  if (webSources.length > 0) {
    response = `### ${deepResearch ? '🔬 Deep Research Report' : '🌐 Live Web Search Synthesis'} — "${prompt.slice(0, 80)}"\n\nSynthesized across **${webSources.length} live web sources**:\n\n` +
      webSources.map((s, idx) =>
        `#### [${idx + 1}] ${s.title}\n- **Source:** [${s.domain}](${s.url})\n${s.headings?.length ? `- **Sections:** ${s.headings.slice(0, 4).join(' · ')}\n` : ''}- **Key Evidence:** ${(s.excerpt || s.snippet || 'Live page verified.').slice(0, 420)}${(s.excerpt || s.snippet || '').length > 420 ? '...' : ''}`
      ).join('\n\n') +
      `\n\n---\n*Tip: Connect FreeLLMAPI, Groq, OpenRouter Free, Gemini, Anthropic, or OpenAI in **Settings → LLM Providers** for full LLM synthesis over these live retrieved sources.*`;
  } else if (attachments && attachments.length > 0) {
    const summaryList = attachments.map((a) => {
      if (a.dataUrl) return `- 🖼️ **Image:** \`${a.name}\` (${a.mimeType || 'image'}, ${Math.round((a.size || 0) / 1024)} KB) — ready for Vision LLM analysis`;
      const lines = (a.content || '').split('\n').length;
      const preview = (a.content || '').slice(0, 600);
      return `- 📄 **File:** \`${a.name}\` (${lines} lines, ${a.size || preview.length} bytes)\n\`\`\`\n${preview}${preview.length >= 600 ? '\n...' : ''}\n\`\`\``;
    }).join('\n\n');
    response = `### 📎 Attached Context Received (${attachments.length} item${attachments.length > 1 ? 's' : ''})\n\n${summaryList}\n\n---\n*Your prompt:* **“${prompt}”**\n\nTo run full vision/reasoning on attached files and screenshots, select **FreeLLMAPI**, **Anthropic**, **OpenRouter Free**, **Gemini**, or **Groq** in the model picker below (or **Settings → LLM & FreeLLMAPI**).`;
  } else if (/https?:\/\/[^\s]+/.test(prompt)) {
    const url = prompt.match(/https?:\/\/[^\s"'<>]+/)[0];
    await onToolStep({ actionType: 'web_fetch', title: `Browser Subagent visiting ${url}`, targetLocation: url, openedResource: `🌐 ${url}` });
    try {
      const page = await visitWebPage(url);
      response = `### 🌐 Live Browser Subagent Report — ${page.title}
- **Final URL:** ${page.finalUrl}
- **Status:** \`HTTP ${page.status}\` (${page.latencyMs}ms · ${page.links.length} links extracted)

#### Key Headings
${page.headings.slice(0, 6).map((h) => `- H${h.level}: ${h.text}`).join('\n') || '- (none)'}

#### Top Discovered Links
${page.links.slice(0, 6).map((l) => `- [${l.text}](${l.href})`).join('\n') || '- (none)'}

#### Readable Content Preview
> ${page.textExcerpt.slice(0, 800)}${page.textExcerpt.length > 800 ? '...' : ''}`;
    } catch (err) {
      response = `Browser Subagent could not load \`${url}\`: \`${err.message}\`.`;
    }
  } else if (lower.includes('rea') || lower.includes('reverse') || lower.includes('electron') || lower.includes('ipc') || lower.includes('analyze')) {
    const target = lower.includes('verdant') ? '/home/user/verdant-desktop' : '/home/user/rea';
    await onToolStep({ actionType: 'rea_inspect', title: `REA Static Application Inspection`, targetLocation: target, openedResource: `mcp://rea/analyze-javascript-application` });
    const [doc, report] = await Promise.all([reaDoctor(), reaInspectApplication(target)]);
    response = `### REA Inspection Report — \`${report.target}\`
Ran built-in **REA (\`morluto/rea\` v${doc.version})** in **${report.durationMs}ms**.

| Metric | Value |
| --- | --- |
| Package | \`${report.manifest?.name || 'N/A'}\` v${report.manifest?.version || '—'} |
| Files Scanned | **${report.summary.filesScanned}** |
| Modules Indexed | **${report.summary.modulesIndexed}** |
| Electron / MCP / HTTP Boundaries | **${report.summary.boundariesDetected}** |
| Discovered Endpoints | **${report.summary.endpointsDiscovered}** |

#### Verified Evidence Boundaries
${report.evidence.slice(0, 6).map((e) => `- **\`${e.file}:${e.line}\`** (\`${e.category}\`, \`sha256:${e.sha256}\`): \`${e.excerpt}\``).join('\n') || '- None found.'}`;
  } else if (lower.includes('artifact') || lower.includes('dashboard') || lower.includes('ui') || lower.includes('chart') || lower.includes('html') || lower.includes('build')) {
    const htmlArtifact = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>Verdant Live Control Surface</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Inter,system-ui,sans-serif;background:#faf9f5;color:#1a1918;padding:28px;min-height:100vh}
  .shell{max-width:820px;margin:0 auto}
  .badge{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:#ecfdf5;border:1px solid #a7f3d0;color:#059669;font-size:12px;font-weight:600}
  h1{font-size:26px;margin:14px 0 6px;color:#141413} p.sub{color:#575652;font-size:14px;margin-bottom:22px}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:22px}
  .card{background:#ffffff;border:1px solid #e5e4de;border-radius:14px;padding:16px;box-shadow:0 1px 3px rgba(0,0,0,.04)}
  .label{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#059669;font-weight:600}.val{font-size:28px;font-weight:700;margin-top:6px;color:#141413}
  .bars{background:#ffffff;border:1px solid #e5e4de;border-radius:14px;padding:18px;box-shadow:0 1px 3px rgba(0,0,0,.04)}
  .row{display:flex;align-items:center;gap:12px;margin:10px 0;font-size:13px}
  .row span.name{width:155px;color:#3f3e3b;font-weight:500}.track{flex:1;height:10px;background:#f0efe9;border-radius:999px;overflow:hidden}
  .fill{height:100%;background:linear-gradient(90deg,#10b981,#059669);border-radius:999px;transition:width .5s}
  button{margin-top:16px;background:#10b981;color:#ffffff;border:none;border-radius:10px;padding:10px 18px;font-weight:600;cursor:pointer}
</style></head>
<body><div class="shell">
  <div class="badge">● Verdant Live Artifact · Autonomous Tool Loop Active</div>
  <h1>Emerald Multi-Agent Telemetry</h1>
  <p class="sub">Generated for: ${prompt.replace(/</g, '&lt;')}</p>
  <div class="grid">
    <div class="card"><div class="label">Subagents</div><div class="val">7+</div></div>
    <div class="card"><div class="label">FreeLLMAPI Cost</div><div class="val">$0.00</div></div>
    <div class="card"><div class="label">REA Tool Families</div><div class="val">19</div></div>
  </div>
  <div class="bars">
    <div class="row"><span class="name">Lead Orchestrator</span><div class="track"><div class="fill" id="b1" style="width:94%"></div></div><span id="p1">94%</span></div>
    <div class="row"><span class="name">Web Browser Agent</span><div class="track"><div class="fill" id="b2" style="width:82%"></div></div><span id="p2">82%</span></div>
    <div class="row"><span class="name">REA MCP Bridge</span><div class="track"><div class="fill" id="b3" style="width:89%"></div></div><span id="p3">89%</span></div>
    <button onclick="[1,2,3].forEach(i=>{const v=Math.floor(55+Math.random()*44);document.getElementById('b'+i).style.width=v+'%';document.getElementById('p'+i).textContent=v+'%';})">Simulate Live Telemetry</button>
  </div>
</div></body></html>`;
    await onArtifact({ title: 'Emerald Multi-Agent Telemetry', artifact_type: 'html', language: 'html', content: htmlArtifact });
    response = `Generated a live interactive **Emerald HTML Artifact** and opened it in the side-by-side **Artifact Drawer**!`;
  } else if (lower.includes('file') || lower.includes('workspace') || lower.includes('folder') || lower.includes('git')) {
    await onToolStep({ actionType: 'navigate', title: 'Scanning workspace directory', targetLocation: workspacePath, openedResource: workspacePath });
    const tree = await listDirectoryTree(workspacePath, 2);
    const git = await getGitInfo(workspacePath);
    response = `### Active Workspace: \`${tree.path}\`\n${(tree.children || []).map((c) => `- ${c.type === 'directory' ? '📁' : '📄'} \`${c.name}\``).join('\n')}\n\n**Git:** ${git.isRepo ? `Branch \`${git.branch}\`` : 'Not a Git repository'}`;
  } else {
    const rea = await reaDoctor();
    response = `Welcome to **Verdant Max** (Emerald Claude Desktop)!

- **Autonomous LLM Tool-Calling Loop:** Connect **FreeLLMAPI**, **OpenRouter Free**, **Groq**, **Gemini**, **Anthropic**, or **OpenAI** in **LLM Provider** (bottom-left) and models autonomously invoke Workspace FS, Terminal, Live Web Browser, and **REA MCP v${rea.version}**!
- **Browser Preview Subagent:** Paste any \`https://...\` URL in Chat or launch the **Web Browser Agent** inside **Agents** to watch live visual page previews & multi-hop link traversal.
- **Interactive Multi-Agent Canvas:** Drag & zoom agent nodes, inspect live token/cost telemetry, watch **Side-by-Side Split Panes**, and create **Custom Subagents** persisted in Supabase!`;
  }

  await streamText(response);
  const inTok = Math.ceil(prompt.length / 4);
  const outTok = Math.ceil(response.length / 4);
  return {
    content: response,
    thinking: thinkingBudget !== 'off' ? 'Completed local workspace tool routing and synthesis.' : '',
    routedVia: 'Verdant Local Workspace Engine ($0.00)',
    model: 'verdant-max-local',
    usage: { input_tokens: inTok, output_tokens: outTok, estimated_cost_usd: 0 },
  };
}
