import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send,
  Paperclip,
  Sparkles,
  Brain,
  ChevronDown,
  ChevronRight,
  Blocks,
  Network,
  FolderKanban,
  Copy,
  Check,
  X,
  Cpu,
  Route,
  Wrench,
} from 'lucide-react';
import { Artifact, Conversation, Memory, Message, Project, ProviderConfig } from '../types';
import { streamChat } from '../lib/api';

interface ChatViewProps {
  conversation: Conversation | null;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  providers: ProviderConfig[];
  activeProvider: ProviderConfig | undefined;
  projects: Project[];
  memories: Memory[];
  workspacePath: string;
  onConversationCreated: (c: Conversation) => void;
  onArtifactCreated: (a: Artifact) => void;
  onOpenArtifactById: (id: string) => void;
  onDispatchSwarm: (mission: string) => void;
  onOpenSettings: () => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  conversation,
  messages,
  setMessages,
  providers,
  activeProvider,
  projects,
  memories,
  workspacePath,
  onConversationCreated,
  onArtifactCreated,
  onOpenArtifactById,
  onDispatchSwarm,
  onOpenSettings,
}) => {
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState('');
  const [streamThinking, setStreamThinking] = useState('');
  const [streamTools, setStreamTools] = useState<any[]>([]);
  const [streamMeta, setStreamMeta] = useState<{ routedVia?: string; model?: string }>({});

  const [selectedProviderId, setSelectedProviderId] = useState<string>(activeProvider?.id || 'local_engine');
  const [selectedModel, setSelectedModel] = useState<string>(activeProvider?.default_model || 'verdant-max-local');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(conversation?.project_id || '');
  const [writingStyle, setWritingStyle] = useState('normal');
  const [thinkingBudget, setThinkingBudget] = useState('medium');
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [reaEnabled, setReaEnabled] = useState(true);
  const [attachments, setAttachments] = useState<Array<{ name: string; content: string; size: number }>>([]);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (activeProvider) {
      setSelectedProviderId(activeProvider.id);
      setSelectedModel(activeProvider.default_model);
    }
  }, [activeProvider?.id, activeProvider?.default_model]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamContent, streamThinking]);

  const currentProvider = providers.find((p) => p.id === selectedProviderId) || activeProvider;

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const loaded: Array<{ name: string; content: string; size: number }> = [];
    for (const file of Array.from(files)) {
      const content = await file.text();
      loaded.push({ name: file.name, content: content.slice(0, 20000), size: file.size });
    }
    setAttachments((prev) => [...prev, ...loaded]);
    e.target.value = '';
  };

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? input).trim();
    if (!text || streaming) return;

    setInput('');
    setStreaming(true);
    setStreamContent('');
    setStreamThinking('');
    setStreamTools([]);
    setStreamMeta({});

    const tempUserId = `temp-u-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        conversation_id: conversation?.id || 'pending',
        role: 'user',
        content: text,
        attachments,
        created_at: new Date().toISOString(),
      },
    ]);

    const currentAttachments = attachments;
    setAttachments([]);

    await streamChat(
      {
        conversationId: conversation?.id || null,
        prompt: text,
        providerId: selectedProviderId,
        model: selectedModel,
        projectId: selectedProjectId || null,
        writingStyle,
        thinkingBudget,
        workspacePath,
        attachments: currentAttachments,
        memoryEnabled,
        reaEnabled,
      },
      {
        onConversation: (conv) => onConversationCreated(conv),
        onThinking: (delta) => setStreamThinking((prev) => prev + delta),
        onDelta: (delta) => setStreamContent((prev) => prev + delta),
        onToolStep: (st) => setStreamTools((prev) => [...prev, st]),
        onMeta: (m) => setStreamMeta((prev) => ({ ...prev, ...m })),
        onArtifact: (art) => onArtifactCreated(art),
        onDone: (data) => {
          if (data?.message) {
            setMessages((prev) => [...prev, data.message]);
          }
          setStreaming(false);
          setStreamContent('');
          setStreamThinking('');
          setStreamTools([]);
        },
        onError: (err) => {
          setMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              conversation_id: conversation?.id || 'err',
              role: 'assistant',
              content: `**Error:** ${err}`,
              created_at: new Date().toISOString(),
            },
          ]);
          setStreaming(false);
        },
      },
    );
  };

  const quickPrompts = [
    {
      title: 'Inspect morluto/rea with REA MCP',
      prompt: 'Analyze /home/user/rea using REA static inspection and show its Electron/MCP boundaries and top imports.',
    },
    {
      title: 'Generate Emerald HTML Artifact',
      prompt: 'Build an interactive emerald AI multi-agent telemetry dashboard artifact.',
    },
    {
      title: 'Explore Active Workspace',
      prompt: 'List the files and git status in my active workspace folder.',
    },
    {
      title: 'FreeLLMAPI Setup Check',
      prompt: 'Show me how Verdant connects to my FreeLLMAPI gateway and all available modes.',
    },
  ];

  const activeMemoryCount = memories.filter((m) => m.enabled).length;

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 v-canvas">
      {/* Top Chat Context Bar */}
      <header className="px-5 py-2.5 border-b v-border flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="text-sm font-semibold v-text truncate">
            {conversation?.title || 'New Claude Max Chat'}
          </h1>
          <div className="flex items-center gap-1.5">
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="text-[11px] px-2.5 py-1 rounded-lg v-surface border v-border v-text-sub outline-none focus:border-emerald-500/60"
            >
              <option value="">No Project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  Project: {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <button
            onClick={() => setMemoryEnabled((v) => !v)}
            className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 transition ${
              memoryEnabled
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400'
                : 'v-surface v-border v-text-muted'
            }`}
            title="Toggle Claude Memory injection"
          >
            <Brain className="w-3.5 h-3.5" />
            Memory ({activeMemoryCount})
          </button>
          <button
            onClick={() => setReaEnabled((v) => !v)}
            className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 transition ${
              reaEnabled
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400'
                : 'v-surface v-border v-text-muted'
            }`}
            title="Toggle built-in morluto/rea MCP tools"
          >
            <Blocks className="w-3.5 h-3.5" />
            REA MCP
          </button>
          <button
            onClick={onOpenSettings}
            className="px-2.5 py-1 rounded-lg v-surface border v-border hover:border-emerald-500/40 v-text-sub flex items-center gap-1.5"
          >
            <Cpu className="w-3.5 h-3.5 text-emerald-400" />
            <span className="font-mono max-w-[130px] truncate">{currentProvider?.name.split(' ')[0]} · {selectedModel}</span>
          </button>
        </div>
      </header>

      {/* Message Stream or Empty Editorial Welcome */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
        {messages.length === 0 && !streaming ? (
          <div className="max-w-3xl mx-auto pt-10 md:pt-16 space-y-8">
            <div className="text-center space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/30 text-emerald-400 text-xs font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                Verdant Max · FreeLLMAPI Ready · REA v6.10.1 Connected
              </div>
              <h2 className="font-serif text-3xl md:text-4xl font-medium tracking-tight v-text">
                What shall we build or investigate today?
              </h2>
              <p className="text-sm v-text-sub max-w-xl mx-auto">
                Full Claude Desktop Max workspace in emerald green — stream from FreeLLMAPI or any provider, render live Artifacts, automate folders in Cowork, edit code in Claude Code, and inspect every subagent step live.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {quickPrompts.map((q) => (
                <button
                  key={q.title}
                  onClick={() => handleSend(q.prompt)}
                  className="text-left p-4 rounded-2xl v-surface border v-border hover:border-emerald-500/50 hover:bg-emerald-500/5 transition group"
                >
                  <div className="text-xs font-semibold text-emerald-400 mb-1 flex items-center justify-between">
                    <span>{q.title}</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition" />
                  </div>
                  <p className="text-xs v-text-sub line-clamp-2">{q.prompt}</p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-6 pb-6">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {m.role === 'user' ? (
                  <div className="max-w-[82%] rounded-2xl rounded-tr-md px-4 py-3 bg-emerald-600/18 border border-emerald-500/30 v-text text-sm leading-relaxed">
                    <div className="whitespace-pre-wrap">{m.content}</div>
                    {m.attachments && m.attachments.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.attachments.map((a, idx) => (
                          <span key={idx} className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">
                            📎 {a.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="w-full space-y-2.5">
                    {/* Extended Thinking Accordion */}
                    {m.thinking && (
                      <div className="rounded-xl v-surface border v-border overflow-hidden">
                        <button
                          onClick={() =>
                            setExpandedThinking((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                          }
                          className="w-full px-3.5 py-2 flex items-center gap-2 text-xs font-medium text-emerald-400 hover:bg-emerald-500/5 transition"
                        >
                          {expandedThinking[m.id] ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <Brain className="w-3.5 h-3.5" />
                          <span>Extended Thinking</span>
                          <span className="ml-auto text-[10px] v-text-muted font-mono">
                            {m.thinking.length} chars
                          </span>
                        </button>
                        {expandedThinking[m.id] && (
                          <div className="px-4 pb-3 pt-1 text-xs v-text-sub font-mono whitespace-pre-wrap border-t v-border bg-emerald-950/20">
                            {m.thinking}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Tool Calls Executed */}
                    {m.tool_calls && m.tool_calls.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.tool_calls.map((tc, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] font-mono text-emerald-300"
                          >
                            <Wrench className="w-3 h-3" />
                            {tc.title || tc.tool} · {tc.targetLocation || tc.target}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Assistant Markdown Response */}
                    <div className="verdant-prose">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                    </div>

                    {/* Linked Artifacts Cards */}
                    {m.artifacts && m.artifacts.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {m.artifacts.map((a) => (
                          <button
                            key={a.id}
                            onClick={() => onOpenArtifactById(a.id)}
                            className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl v-surface border border-emerald-500/35 hover:border-emerald-400 transition group"
                          >
                            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                              <Sparkles className="w-4 h-4" />
                            </div>
                            <div className="text-left">
                              <div className="text-xs font-semibold v-text group-hover:text-emerald-300">
                                {a.title}
                              </div>
                              <div className="text-[10px] v-text-muted font-mono">
                                Click to open live {a.artifact_type.toUpperCase()} artifact
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Footer Meta + x-routed-via */}
                    <div className="flex items-center gap-3 pt-1 text-[11px] v-text-muted">
                      {m.routed_via && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 font-mono">
                          <Route className="w-3 h-3" /> {m.routed_via}
                        </span>
                      )}
                      {m.model && <span className="font-mono">{m.model}</span>}
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(m.content);
                          setCopiedId(m.id);
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="ml-auto hover:text-emerald-400 flex items-center gap-1"
                      >
                        {copiedId === m.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === m.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Live Streaming Assistant Bubble */}
            {streaming && (
              <div className="space-y-2.5">
                {streamThinking && (
                  <div className="rounded-xl v-surface border border-emerald-500/35 p-3 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                      <Brain className="w-3.5 h-3.5 animate-pulse" />
                      Thinking...
                    </div>
                    <div className="text-xs font-mono v-text-sub whitespace-pre-wrap">{streamThinking}</div>
                  </div>
                )}
                {streamTools.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {streamTools.map((t, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-mono">
                        <Wrench className="w-3 h-3 animate-spin" />
                        {t.title} ({t.targetLocation})
                      </span>
                    ))}
                  </div>
                )}
                <div className="verdant-prose">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {streamContent || '▌'}
                  </ReactMarkdown>
                </div>
                {streamMeta.routedVia && (
                  <div className="text-[11px] text-emerald-400 font-mono">Routed via: {streamMeta.routedVia}</div>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Claude Desktop Composer */}
      <div className="px-4 md:px-8 pb-4 pt-2 shrink-0">
        <div className="max-w-3xl mx-auto rounded-2xl v-surface border border-emerald-500/25 focus-within:border-emerald-500/60 shadow-lg shadow-emerald-950/20 transition">
          {attachments.length > 0 && (
            <div className="px-3.5 pt-2.5 flex flex-wrap gap-1.5">
              {attachments.map((a, idx) => (
                <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-mono">
                  📎 {a.name}
                  <button onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            rows={2}
            placeholder="Message Verdant Max... (Enter to send · Shift+Enter for newline)"
            className="w-full bg-transparent px-4 pt-3.5 pb-2 text-sm v-text placeholder:text-emerald-500/40 outline-none resize-none"
          />

          <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileAttach} />
              <button
                onClick={() => fileInputRef.current?.click()}
                title="Attach files"
                className="p-1.5 rounded-lg v-text-sub hover:bg-emerald-500/10 hover:text-emerald-400 transition"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              {/* Provider + Model Picker */}
              <select
                value={selectedProviderId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedProviderId(id);
                  const p = providers.find((x) => x.id === id);
                  if (p) setSelectedModel(p.default_model);
                }}
                className="text-[11px] px-2 py-1 rounded-lg v-elevated border v-border v-text outline-none max-w-[165px]"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>

              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="text-[11px] px-2 py-1 rounded-lg v-elevated border v-border text-emerald-400 font-mono outline-none max-w-[155px]"
              >
                {(currentProvider?.models || ['auto']).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>

              <select
                value={thinkingBudget}
                onChange={(e) => setThinkingBudget(e.target.value)}
                title="Extended Thinking Budget"
                className="text-[11px] px-2 py-1 rounded-lg v-elevated border v-border v-text-sub outline-none"
              >
                <option value="off">Thinking: Off</option>
                <option value="low">Thinking: Low</option>
                <option value="medium">Thinking: Med</option>
                <option value="high">Thinking: High</option>
                <option value="max">Thinking: Max</option>
              </select>

              <select
                value={writingStyle}
                onChange={(e) => setWritingStyle(e.target.value)}
                title="Writing Style"
                className="text-[11px] px-2 py-1 rounded-lg v-elevated border v-border v-text-sub outline-none"
              >
                <option value="normal">Style: Normal</option>
                <option value="concise">Style: Concise</option>
                <option value="explanatory">Style: Explanatory</option>
                <option value="architect">Style: Architect</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              {input.trim() && (
                <button
                  onClick={() => {
                    onDispatchSwarm(input.trim());
                    setInput('');
                  }}
                  title="Run this prompt as a Multi-Agent Swarm and inspect every step"
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-xs font-medium flex items-center gap-1 transition"
                >
                  <Network className="w-3.5 h-3.5" /> Swarm
                </button>
              )}
              <button
                onClick={() => handleSend()}
                disabled={streaming || !input.trim()}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-40 shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                {streaming ? 'Streaming' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
