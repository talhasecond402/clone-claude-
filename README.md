# Verdant — Emerald Claude Desktop Max Clone

A full-featured green-themed Claude Desktop Max clone featuring:
- **Claude Max Chat**: Streaming responses, Extended Thinking blocks, Live Interactive Artifacts (HTML/SVG/React/Code), Projects with custom instructions, Persistent Memory synced to Supabase, Writing Styles, Attachments.
- **Cowork**: Autonomous local/workspace task runner with plan checklists, live approval checkpoints (`Approve` / `Approve All` / `Deny`), file diffs, and recurring task definitions.
- **Claude Code**: Live workspace file explorer, integrated editor with inline Unified Diffs, real Shell Terminal, Git branch/status/commit inspector, codebase search, and slash commands (`/plan`, `/rea`, `/git`, `/test`, `/diff`, `/agents`).
- **Multi-Agent Live Step-by-Step Inspector**: Real-time SSE mission control showing every single move of the Lead Orchestrator and every Subagent (`Explorer`, `REA Analyst`, `Coder`, `Terminal Verifier`, `QA Reviewer`) — live SVG agent topology DAG, granular step stream showing **where each agent went** and **what it opened**, Live "What's Opening Now" viewport (Code Peek / Terminal Peek / Diff Peek / REA Evidence Peek), Execution Gantt Timeline, Pause/Resume & Export JSON trace.
- **Universal LLM Gateway + First-Class FreeLLMAPI Support**:
  - Works out of the box with **FreeLLMAPI Desktop** (`http://127.0.0.1:31415` Anthropic Messages wire — bare origin without `/v1`, `x-api-key` or `Bearer`), **FreeLLMAPI Docker** (`http://localhost:3001/v1`), **Anthropic**, **OpenAI**, **OpenRouter (free models)**, **Groq**, **Google Gemini**, **DeepSeek**, **Ollama**, **LM Studio**, and custom gateways.
  - Displays `x-routed-via` badges showing which free model FreeLLMAPI routed each turn through.
- **Built-in `morluto/rea` MCP Integration**: Directly connected to `/home/user/rea` (v6.10.1) with all 19 tool families, static JS/Electron/IPC boundary inspection, and SHA-256 provenance evidence capture.
- **Supabase Cloud Sync**: All chats, projects, artifacts, memories, cowork tasks, provider configs, MCP servers, and multi-agent step traces persist in Supabase (`verdant-claude-desktop`).

## Running Locally & Packaging as Desktop App

```bash
cd verdant-desktop
npm install
npm run dev
```

To run as a native **Electron Desktop App** (which connects directly to your local `FreeLLMAPI` on `http://127.0.0.1:31415` with zero CORS limits):

```bash
npm install -D electron electron-builder
# Terminal 1:
npm run dev
# Terminal 2:
npm run electron:dev

# Package installer (.exe / .dmg / .AppImage):
npm run electron:build
```
