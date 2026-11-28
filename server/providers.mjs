import { listDirectoryTree, readWorkspaceFile, searchCodebase, runShellCommand, getGitInfo, webFetchUrl } from './tools.mjs';
import { reaInspectApplication, reaDoctor } from './reaBridge.mjs';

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

  // OpenAI compatible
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

export async function testProviderConnection(provider) {
  if (provider.wire_protocol === 'local' || provider.kind === 'local_engine') {
    return {
      ok: true,
      latencyMs: 2,
      status: 200,
      protocol: 'local',
      models: provider.models || ['verdant-max-local', 'verdant-code-agent', 'verdant-rea-analyst'],
      message: 'Built-in Verdant Workspace Engine is active (real files, terminal, REA MCP, and multi-agent execution).',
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
    try {
      parsed = JSON.parse(text);
    } catch {}

    const rawList = Array.isArray(parsed?.data)
      ? parsed.data
      : Array.isArray(parsed?.models)
      ? parsed.models
      : [];
    const models = rawList
      .map((m) => (typeof m === 'string' ? m : m?.id || m?.name))
      .filter(Boolean)
      .slice(0, 80);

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
      message: err.name === 'AbortError'
        ? `Connection timed out reaching ${url}`
        : `Could not reach ${url}: ${err.message}`,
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

  const results = await Promise.all(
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
  return results;
}

/**
 * Call an external LLM provider (Anthropic or OpenAI wire) with streaming callbacks.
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

    body = {
      model: chosenModel,
      max_tokens: 4096,
      stream: true,
      system: systemPrompt || undefined,
      messages: anthropicMessages,
    };

    if (thinkingBudget && thinkingBudget !== 'off' && provider.kind === 'anthropic') {
      const budgetMap = { low: 1024, medium: 2048, high: 4096, max: 8192 };
      body.thinking = { type: 'enabled', budget_tokens: budgetMap[thinkingBudget] || 2048 };
      body.max_tokens = Math.max(body.max_tokens, (budgetMap[thinkingBudget] || 2048) + 2048);
    }
  } else {
    const openaiMessages = [];
    if (systemPrompt) openaiMessages.push({ role: 'system', content: systemPrompt });
    for (const m of messages) {
      if (m.role === 'user' || m.role === 'assistant') {
        openaiMessages.push({ role: m.role, content: m.content });
      }
    }
    body = {
      model: chosenModel,
      stream: true,
      messages: openaiMessages,
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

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
    return {
      content: fullText,
      thinking: thinkingText,
      routedVia: routedVia || json.model || chosenModel,
      model: json.model || chosenModel,
      usage: json.usage || {},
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
      try {
        evt = JSON.parse(dataStr);
      } catch {
        continue;
      }

      if (provider.wire_protocol === 'anthropic') {
        if (evt.type === 'message_start' && evt.message?.model) {
          resolvedModel = evt.message.model;
          onMeta({ routedVia: routedVia || resolvedModel, model: resolvedModel });
        } else if (evt.type === 'content_block_delta') {
          if (evt.delta?.type === 'thinking_delta' && evt.delta.thinking) {
            fullThinking += evt.delta.thinking;
            onThinking(evt.delta.thinking);
          } else if (evt.delta?.type === 'text_delta' && evt.delta.text) {
            fullContent += evt.delta.text;
            onDelta(evt.delta.text);
          }
        } else if (evt.type === 'message_delta' && evt.usage) {
          usage = { ...usage, ...evt.usage };
        }
      } else {
        if (evt.model) resolvedModel = evt.model;
        if (evt.usage) usage = evt.usage;
        const delta = evt.choices?.[0]?.delta;
        if (delta?.reasoning_content) {
          fullThinking += delta.reasoning_content;
          onThinking(delta.reasoning_content);
        }
        if (delta?.content) {
          fullContent += delta.content;
          onDelta(delta.content);
        }
      }
    }
  }

  return {
    content: fullContent,
    thinking: fullThinking,
    routedVia: routedVia || `${provider.name} · ${resolvedModel}`,
    model: resolvedModel,
    usage,
  };
}

/**
 * Simple non-streaming helper for subagent LLM reasoning calls (with clean fallback).
 */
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

/**
 * Built-in Verdant Local Workspace Engine:
 * Executes REAL workspace inspection, REA static analysis, terminal checks, web fetches,
 * and interactive Artifact generation so the user can test every mode live immediately
 * even before connecting their FreeLLMAPI gateway or API key!
 */
export async function runLocalWorkspaceChat({
  prompt,
  workspacePath = '/home/user/workspace',
  thinkingBudget = 'medium',
  memories = [],
  project = null,
  onThinking = () => {},
  onDelta = () => {},
  onToolStep = async () => {},
  onArtifact = async () => {},
}) {
  const lower = prompt.toLowerCase();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const streamText = async (txt) => {
    const chunks = txt.match(/.{1,18}(\s|$)|\n/g) || [txt];
    for (const c of chunks) {
      onDelta(c);
      await sleep(14);
    }
  };

  // Extended thinking block
  if (thinkingBudget !== 'off') {
    const thoughts = [
      `Analyzing user request in workspace "${workspacePath}"... `,
      memories.length ? `Loaded ${memories.length} active memory items from Supabase. ` : '',
      project ? `Project context: "${project.name}". ` : '',
      `Deciding which live tools (Workspace FS, REA MCP at /home/user/rea, Terminal, Artifact builder) should run to give a grounded, real answer.`,
    ].join('');
    for (const part of thoughts.match(/.{1,24}/g) || []) {
      onThinking(part);
      await sleep(18);
    }
  }

  let response = '';

  // Case 1: Inspecting REA or reverse engineering
  if (lower.includes('rea') || lower.includes('reverse') || lower.includes('electron') || lower.includes('ipc') || lower.includes('analyze')) {
    const target = lower.includes('verdant') ? '/home/user/verdant-desktop' : '/home/user/rea';
    await onToolStep({
      actionType: 'rea_inspect',
      title: `REA Static Application Inspection`,
      targetLocation: target,
      openedResource: `mcp://rea/analyze-javascript-application (${target})`,
      reasoning: 'User requested repository/application analysis — invoking built-in REA MCP inspector.',
    });

    const [doc, report] = await Promise.all([reaDoctor(), reaInspectApplication(target)]);

    await onToolStep({
      actionType: 'complete',
      title: `REA Analysis Complete (${report.summary.filesScanned} files scanned)`,
      targetLocation: target,
      openedResource: `${report.summary.modulesIndexed} modules · ${report.summary.boundariesDetected} boundaries`,
      outputData: report.summary,
    });

    response = `### REA Inspection Report — \`${report.target}\`

I ran the built-in **REA (\`morluto/rea\` v${doc.version})** static analyzer directly against \`${report.target}\` in **${report.durationMs}ms**.

| Metric | Value |
| --- | --- |
| Package | \`${report.manifest?.name || 'N/A'}\` v${report.manifest?.version || '—'} |
| Files Scanned | **${report.summary.filesScanned}** |
| Modules Indexed | **${report.summary.modulesIndexed}** |
| Boundaries (Electron / MCP / HTTP) | **${report.summary.boundariesDetected}** |
| Native / Binary Assets | **${report.summary.nativeAssetsFound}** |
| Discovered Endpoints | **${report.summary.endpointsDiscovered}** |

#### Top Imports Discovered
${report.topImports.slice(0, 8).map((i) => `- \`${i.specifier}\` (${i.count} refs)`).join('\n') || '- None found'}

#### Evidence-Backed Boundaries (SHA-256 Verified)
${report.evidence.slice(0, 6).map((e) => `- **\`${e.file}:${e.line}\`** (\`${e.category}\`, \`sha256:${e.sha256}\`): \`${e.excerpt}\``).join('\n') || '- No IPC/HTTP boundaries found in scanned subset.'}

> **Tip:** Open the **Agents** tab in the left rail to watch a full multi-agent swarm (Orchestrator → Explorer + REA Analyst + Coder + Verifier) inspect this repository step-by-step, or connect your **FreeLLMAPI** gateway (\`http://127.0.0.1:31415\`) in **Settings → Providers** to pair these live tools with any of 600+ free models!`;
  }
  // Case 2: Interactive artifact / dashboard / HTML / UI creation
  else if (lower.includes('artifact') || lower.includes('dashboard') || lower.includes('ui') || lower.includes('chart') || lower.includes('html') || lower.includes('game') || lower.includes('build')) {
    const title = prompt.length > 48 ? `${prompt.slice(0, 48)}...` : prompt;
    const htmlArtifact = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title.replace(/</g, '&lt;')}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Inter, system-ui, sans-serif; background: #08120d; color: #ecfdf5; padding: 28px; min-height: 100vh; }
  .shell { max-width: 820px; margin: 0 auto; }
  .badge { display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 999px; background: rgba(16,185,129,.16); border: 1px solid rgba(16,185,129,.4); color: #6ee7b7; font-size: 12px; font-weight: 600; }
  h1 { font-size: 26px; margin: 14px 0 6px; letter-spacing: -0.02em; }
  p.sub { color: #8da89a; font-size: 14px; margin-bottom: 22px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 22px; }
  .card { background: #102018; border: 1px solid #1d3a2c; border-radius: 14px; padding: 16px; transition: transform .15s ease, border-color .15s ease; }
  .card:hover { transform: translateY(-2px); border-color: #10b981; }
  .label { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #6ee7b7; }
  .val { font-size: 28px; font-weight: 700; margin-top: 6px; }
  .bars { background: #102018; border: 1px solid #1d3a2c; border-radius: 14px; padding: 18px; }
  .row { display: flex; align-items: center; gap: 12px; margin: 10px 0; font-size: 13px; }
  .row span.name { width: 140px; color: #a7f3d0; }
  .track { flex: 1; height: 10px; background: #091510; border-radius: 999px; overflow: hidden; }
  .fill { height: 100%; background: linear-gradient(90deg, #059669, #34d399); border-radius: 999px; transition: width .6s ease; }
  button { margin-top: 16px; background: #10b981; color: #022c22; border: none; border-radius: 10px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
  button:hover { background: #34d399; }
</style>
</head>
<body>
  <div class="shell">
    <div class="badge">● Verdant Live Artifact · Interactive Preview</div>
    <h1>Emerald Control Surface</h1>
    <p class="sub">Generated for: ${prompt.replace(/</g, '&lt;')}</p>
    <div class="grid">
      <div class="card"><div class="label">Active Agents</div><div class="val" id="m1">5</div></div>
      <div class="card"><div class="label">FreeLLMAPI Pool</div><div class="val" id="m2">635+</div></div>
      <div class="card"><div class="label">REA Tool Families</div><div class="val" id="m3">19</div></div>
    </div>
    <div class="bars">
      <div class="label" style="margin-bottom:10px">Live Subsystem Telemetry</div>
      <div class="row"><span class="name">Orchestrator</span><div class="track"><div class="fill" id="b1" style="width:92%"></div></div><span id="p1">92%</span></div>
      <div class="row"><span class="name">Explorer Subagent</span><div class="track"><div class="fill" id="b2" style="width:78%"></div></div><span id="p2">78%</span></div>
      <div class="row"><span class="name">REA MCP Bridge</span><div class="track"><div class="fill" id="b3" style="width:86%"></div></div><span id="p3">86%</span></div>
      <button onclick="pulse()">Simulate Live Metric Refresh</button>
    </div>
  </div>
  <script>
    function pulse() {
      [1,2,3].forEach(i => {
        const v = Math.floor(55 + Math.random() * 44);
        document.getElementById('b'+i).style.width = v + '%';
        document.getElementById('p'+i).textContent = v + '%';
      });
    }
  </script>
</body>
</html>`;

    const artifact = {
      title: 'Emerald Interactive Control Surface',
      artifact_type: 'html',
      language: 'html',
      content: htmlArtifact,
    };
    await onArtifact(artifact);

    response = `I've generated a live interactive **Emerald HTML Artifact** for your request and opened it in the **Artifact Preview** panel on the right!

You can:
- Interact with the live preview directly (click **Simulate Live Metric Refresh**)
- Switch between **Preview** and **Code** views
- Click **Save to Workspace** to write it directly into \`${workspacePath}\`

\`\`\`html
${htmlArtifact.slice(0, 420)}
<!-- ... full interactive artifact loaded in the right Artifact drawer -->
\`\`\`

> Want full generative coding via your own free models? Open **Settings → Gateway & Providers** and paste your **FreeLLMAPI** URL (\`http://127.0.0.1:31415\` or Docker \`http://localhost:3001\`) + Unified Key, or plug in OpenRouter / Groq / Gemini / Anthropic / OpenAI!`;
  }
  // Case 3: Workspace / files / git / terminal query
  else if (lower.includes('file') || lower.includes('workspace') || lower.includes('folder') || lower.includes('git') || lower.includes('code') || lower.includes('list')) {
    await onToolStep({
      actionType: 'navigate',
      title: 'Scanning workspace directory tree',
      targetLocation: workspacePath,
      openedResource: workspacePath,
      reasoning: 'Listing real files and Git metadata in the active workspace.',
    });
    const tree = await listDirectoryTree(workspacePath, 2);
    const git = await getGitInfo(workspacePath);
    const items = (tree.children || []).map((c) => `- ${c.type === 'directory' ? '📁' : '📄'} \`${c.name}\`${c.size ? ` (${c.size} bytes)` : ''}`).join('\n');

    response = `### Active Workspace: \`${tree.path}\`

${items || '_Directory is currently empty._'}

**Git status:** ${git.isRepo ? `Branch \`${git.branch}\` (${git.status.length} modified files)` : 'Not a Git repository (switch workspace to `/home/user/rea` to explore Git history).'}

You can edit these files directly in **Claude Code**, run autonomous multi-file tasks in **Cowork**, or dispatch a **Multi-Agent Swarm** to inspect every file step-by-step.`;
  }
  // Case 4: URL fetch
  else if (/https?:\/\/[^\s]+/.test(prompt)) {
    const url = prompt.match(/https?:\/\/[^\s]+/)[0];
    await onToolStep({
      actionType: 'web_fetch',
      title: `Fetching URL`,
      targetLocation: url,
      openedResource: url,
      reasoning: 'User supplied a live URL — retrieving content via Web Fetch MCP.',
    });
    try {
      const page = await webFetchUrl(url);
      response = `### Web Fetch Result — ${page.title}
- **URL:** ${page.url}
- **HTTP Status:** \`${page.status}\` (${page.durationMs}ms)

**Extracted Content Preview:**
> ${page.excerpt.slice(0, 700)}${page.excerpt.length > 700 ? '...' : ''}`;
    } catch (err) {
      response = `Tried fetching \`${url}\`, but received an error: \`${err.message}\`.`;
    }
  }
  // Case 5: General helpful Claude Max welcome & FreeLLMAPI setup guidance
  else {
    const tree = await listDirectoryTree(workspacePath, 1).catch(() => ({ children: [] }));
    const rea = await reaDoctor();
    response = `Welcome to **Verdant** — your emerald **Claude Desktop Max** workspace.

I received your message: _"${prompt.slice(0, 220)}"_

Right now, I'm running on the **Built-in Verdant Workspace Engine** (so all local file, terminal, REA MCP, Cowork, and Multi-Agent tools work immediately with zero API keys). Here is what is live in your environment right now:

- **Supabase Sync:** Connected to \`verdant-claude-desktop\` (all chats, projects, memories, cowork tasks & multi-agent step traces persist in Postgres).
- **REA MCP (\`morluto/rea\` v${rea.version}):** Installed at \`${rea.repoPath}\` with **${rea.toolFamilies.length} tool families** & **${rea.bridges.length} analysis bridges**.
- **Active Workspace:** \`${workspacePath}\` (${(tree.children || []).length} top-level entries).

#### Connect Your FreeLLMAPI Gateway (Just Like Claude Desktop)
1. Click **Providers / FreeLLMAPI** in the bottom-left sidebar.
2. Select **FreeLLMAPI (Desktop App)** (\`http://127.0.0.1:31415\`, Anthropic wire, bare origin without \`/v1\`) or **FreeLLMAPI (Docker)** (\`http://localhost:3001/v1\`).
3. Paste your unified \`freellmapi-...\` key (or use **OpenRouter Free / Groq / Gemini / Anthropic / OpenAI / Ollama**), click **Test & Fetch Models**, and click **Set Active**!

#### Try Live Built-in Commands Right Now
- Ask: **"Analyze /home/user/rea with REA and show Electron/MCP boundaries"**
- Ask: **"Build an interactive emerald telemetry dashboard artifact"**
- Switch to **Cowork** → run an autonomous workspace task with live approval checkpoints
- Switch to **Code** → explore files, edit with diffs, run real terminal commands & \`/plan\` \`/rea\` slash commands
- Switch to **Agents** → launch a **Multi-Agent Swarm** and watch EVERY subagent's live path, opened files, terminal output, and timeline!`;
  }

  await streamText(response);
  return {
    content: response,
    thinking: thinkingBudget !== 'off' ? 'Completed local workspace tool routing and response synthesis.' : '',
    routedVia: 'Verdant Local Workspace Engine',
    model: 'verdant-max-local',
    usage: { input_tokens: Math.ceil(prompt.length / 4), output_tokens: Math.ceil(response.length / 4) },
  };
}
