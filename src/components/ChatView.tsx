import React, { useState, useRef, useEffect, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowUp,
  Square,
  Plus,
  Sparkles,
  Brain,
  ChevronDown,
  ChevronRight,
  Globe,
  Microscope,
  Mic,
  MicOff,
  Copy,
  Check,
  X,
  RotateCcw,
  ThumbsUp,
  ThumbsDown,
  Volume2,
  VolumeX,
  Pencil,
  Star,
  Download,
  Minimize2,
  Wrench,
  BookOpen,
  Code2,
  PenLine,
  Blocks,
  Network,
  ExternalLink,
  BookmarkPlus,
  SlidersHorizontal,
  Paperclip,
  Image as ImageIcon,
} from 'lucide-react';
import {
  Artifact,
  AttachmentItem,
  Conversation,
  Memory,
  Message,
  Project,
  PromptTemplate,
  ProviderConfig,
  WebSource,
  WritingStyle,
} from '../types';
import { api, streamChat } from '../lib/api';
import { ClaudeEmeraldLogo } from './Sidebar';

interface ChatViewProps {
  conversation: Conversation | null;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  providers: ProviderConfig[];
  activeProvider: ProviderConfig | undefined;
  projects: Project[];
  memories: Memory[];
  styles: WritingStyle[];
  prompts: PromptTemplate[];
  capabilities: Record<string, boolean>;
  workspacePath: string;
  displayName: string;
  externalDraft: string | null;
  clearExternalDraft: () => void;
  onConversationCreated: (c: Conversation) => void;
  onConversationUpdated: (c: Conversation) => void;
  onArtifactCreated: (a: Artifact) => void;
  onOpenArtifactById: (id: string) => void;
  onOpenCodeAsArtifact: (code: string, lang: string) => void;
  onSaveToMemory: (content: string) => Promise<void>;
  onDispatchSwarm: (mission: string) => void;
  onOpenSettings: (tab?: string) => void;
  onExportConversation: (id: string) => Promise<void>;
  onNotify?: (msg: string, tone?: 'success' | 'error') => void;
}

const CodeBlock: React.FC<{
  lang: string;
  code: string;
  className?: string;
  onOpenArtifact: (code: string, lang: string) => void;
}> = ({ lang, code, className, onOpenArtifact }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-3 rounded-xl overflow-hidden border border-black/10 dark:border-white/10 bg-[#1e1e1c]">
      <div className="px-3.5 py-1.5 bg-[#2a2a27] border-b border-white/10 flex items-center justify-between text-[11px] font-mono text-[#b5b3ab]">
        <span>{lang}</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenArtifact(code, lang)}
            className="hover:text-emerald-400 flex items-center gap-1 transition"
          >
            <Sparkles className="w-3 h-3" /> Artifact
          </button>
          <button
            type="button"
            onClick={async () => {
              try { await navigator.clipboard.writeText(code); } catch {}
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }}
            className="hover:text-white flex items-center gap-1 transition"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <pre className="!m-0 !rounded-none !border-0">
        <code className={className}>{code}</code>
      </pre>
    </div>
  );
};

const CATEGORY_PROMPTS: Record<string, Array<{ title: string; prompt: string }>> = {
  Write: [
    { title: 'Executive Launch Memo', prompt: 'Draft a crisp, persuasive executive memo announcing our new AI desktop workspace.' },
    { title: 'Polish & Rewrite Email', prompt: 'Rewrite my technical update into a warm, concise note for leadership with clear action items.' },
    { title: 'Product Spec Document', prompt: 'Write a structured Product Requirements Document (PRD) with milestones and edge cases.' },
  ],
  Learn: [
    { title: 'Explain MCP Architecture', prompt: 'Explain the Model Context Protocol (MCP) from first principles with a clear mental model and Mermaid diagram.' },
    { title: 'Compare LLM Wire Protocols', prompt: 'Compare Anthropic Messages API vs OpenAI Chat Completions wire protocols with concrete examples.' },
    { title: 'Interactive Study Guide', prompt: 'Build an interactive HTML flashcard study guide artifact for distributed systems concepts.' },
  ],
  Code: [
    { title: 'Build Interactive Artifact', prompt: 'Create a clean interactive HTML dashboard artifact showing live agent metrics with emerald accents.' },
    { title: 'Inspect Active Workspace', prompt: 'List the files and git status in my active workspace folder and summarize the architecture.' },
    { title: 'Code Review & Refactor', prompt: 'Review my workspace code for edge cases, security boundaries, and clean modularization.' },
  ],
  Research: [
    { title: 'Live Web Deep Research', prompt: 'Research the latest Model Context Protocol (MCP) specification and ecosystem tools with cited sources.' },
    { title: 'Browse Live Documentation', prompt: 'Visit https://rea.tools/ with the live Browser Subagent and summarize its capabilities and links.' },
    { title: 'Compare AI Coding Agents', prompt: 'Search the web and compare modern agentic desktop workflows, tool calling loops, and local gateways.' },
  ],
  'REA & Agents': [
    { title: 'Audit morluto/rea with REA MCP', prompt: 'Analyze /home/user/rea using REA static inspection and show its Electron/MCP boundaries and top imports.' },
    { title: 'Self-Audit Verdant Desktop', prompt: 'Analyze /home/user/verdant-desktop using REA static inspection and report HTTP routes and Electron IPC channels.' },
    { title: 'Dispatch Multi-Agent Swarm', prompt: 'Inspect /home/user/rea, visit https://rea.tools/, write an executive audit report, and verify via terminal.' },
  ],
};

function getGreeting(name: string) {
  const hr = new Date().getHours();
  const prefix = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  return name && name !== 'User' ? `${prefix}, ${name}` : `${prefix}`;
}

export const ChatView: React.FC<ChatViewProps> = ({
  conversation,
  messages,
  setMessages,
  providers,
  activeProvider,
  projects,
  memories,
  styles,
  prompts,
  capabilities,
  workspacePath,
  displayName,
  externalDraft,
  clearExternalDraft,
  onConversationCreated,
  onConversationUpdated,
  onArtifactCreated,
  onOpenArtifactById,
  onOpenCodeAsArtifact,
  onSaveToMemory,
  onDispatchSwarm,
  onOpenSettings,
  onExportConversation,
  onNotify,
}) => {
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState('');
  const [streamThinking, setStreamThinking] = useState('');
  const [streamTools, setStreamTools] = useState<any[]>([]);
  const [streamSources, setStreamSources] = useState<WebSource[]>([]);
  const [streamMeta, setStreamMeta] = useState<{ routedVia?: string; model?: string }>({});

  const [selectedProviderId, setSelectedProviderId] = useState<string>(activeProvider?.id || 'local_engine');
  const [selectedModel, setSelectedModel] = useState<string>(activeProvider?.default_model || 'verdant-max-local');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(conversation?.project_id || '');
  const [writingStyle, setWritingStyle] = useState(conversation?.writing_style || 'normal');
  const [thinkingBudget, setThinkingBudget] = useState(conversation?.thinking_budget || 'medium');
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [deepResearch, setDeepResearch] = useState(false);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [reaEnabled, setReaEnabled] = useState(true);
  const [agenticTools, setAgenticTools] = useState(true);

  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [renamingHeader, setRenamingHeader] = useState(false);
  const [headerTitleDraft, setHeaderTitleDraft] = useState('');
  const [compacting, setCompacting] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [savedMemId, setSavedMemId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (activeProvider) {
      setSelectedProviderId(activeProvider.id);
      setSelectedModel(activeProvider.default_model);
    }
  }, [activeProvider?.id, activeProvider?.default_model]);

  useEffect(() => {
    setSelectedProjectId(conversation?.project_id || '');
    if (conversation?.writing_style) setWritingStyle(conversation.writing_style);
    if (conversation?.thinking_budget) setThinkingBudget(conversation.thinking_budget);
  }, [conversation?.id]);

  // Sync Settings → Capabilities toggles into live ChatView state
  useEffect(() => {
    if (!capabilities || Object.keys(capabilities).length === 0) return;
    if (typeof capabilities.memory === 'boolean') setMemoryEnabled(capabilities.memory);
    if (typeof capabilities.reaMcp === 'boolean') setReaEnabled(capabilities.reaMcp);
    if (typeof capabilities.autoTools === 'boolean') setAgenticTools(capabilities.autoTools);
    if (capabilities.extendedThinking === false) setThinkingBudget('off');
    else if (capabilities.extendedThinking === true && thinkingBudget === 'off') setThinkingBudget('medium');
    if (capabilities.webSearch === false) setWebSearchEnabled(false);
    if (capabilities.deepResearch === false) setDeepResearch(false);
  }, [capabilities]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (externalDraft) {
      setInput(externalDraft);
      clearExternalDraft();
      setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }, [externalDraft]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamContent, streamThinking]);

  const currentProvider = providers.find((p) => p.id === selectedProviderId) || activeProvider;

  // Estimate live context window usage (like Claude's 200K context window!)
  const contextStats = useMemo(() => {
    const chars = messages.reduce((acc, m) => acc + (m.content?.length || 0) + (m.thinking?.length || 0), 0);
    const estTokens = Math.round(chars / 4);
    const maxTokens = 200000;
    const pct = Math.min(100, Math.round((estTokens / maxTokens) * 100));
    return { estTokens, maxTokens, pct };
  }, [messages]);

  // Live `/` slash command suggestions
  const slashSuggestions = useMemo(() => {
    if (!input.startsWith('/') || input.includes(' ')) return [];
    const q = input.toLowerCase();
    return prompts.filter((p) => p.slash_command.toLowerCase().startsWith(q) || p.title.toLowerCase().includes(q.slice(1)));
  }, [input, prompts]);

  const processFiles = async (fileList: FileList | File[]) => {
    const loaded: AttachmentItem[] = [];
    for (const file of Array.from(fileList)) {
      if (file.type.startsWith('image/')) {
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        loaded.push({ name: file.name, size: file.size, mimeType: file.type, dataUrl, content: `[Image attached: ${file.name}]` });
      } else {
        const content = await file.text();
        loaded.push({ name: file.name, size: file.size, mimeType: file.type || 'text/plain', content: content.slice(0, 24000) });
      }
    }
    setAttachments((prev) => [...prev, ...loaded]);
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      await processFiles(files);
    }
  };

  const toggleVoice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      alert('Voice dictation is not supported in this browser. Try Chrome, Edge, or Electron Desktop.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (ev: any) => {
      let transcript = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        transcript += ev.results[i][0].transcript;
      }
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}`.trim() : transcript));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const toggleSpeak = (msg: Message) => {
    if (!('speechSynthesis' in window)) return;
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(msg.content.replace(/[#*`>_]/g, ' '));
    utter.onend = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utter);
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleSend = async (customPrompt?: string, overrideWebSearch?: boolean, overrideDeep?: boolean) => {
    const rawText = (customPrompt ?? input).trim();
    const currentAttachments = attachments;
    const text = rawText || (currentAttachments.length > 0 ? 'Analyze the attached file(s).' : '');
    if (!text || streaming) return;

    // Built-in /compact command
    if (text === '/compact' && conversation) {
      setInput('');
      await handleCompact();
      return;
    }

    setInput('');
    setActiveCategory(null);
    setPlusMenuOpen(false);
    setStreaming(true);
    setStreamContent('');
    setStreamThinking('');
    setStreamTools([]);
    setStreamSources([]);
    setStreamMeta({});
    setAttachments([]);

    const tempUserId = `temp-u-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        conversation_id: conversation?.id || 'pending',
        role: 'user',
        content: text,
        attachments: currentAttachments,
        created_at: new Date().toISOString(),
      },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    // Local accumulators avoid stale React closure if user clicks Stop (■)
    let accContent = '';
    let accThinking = '';
    let activeConvId = conversation?.id || '';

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
        agenticTools,
        webSearchEnabled: overrideWebSearch ?? webSearchEnabled,
        deepResearch: overrideDeep ?? deepResearch,
      },
      {
        onConversation: (conv) => {
          activeConvId = conv.id;
          onConversationCreated(conv);
        },
        onUserMessage: (savedUser) => {
          setMessages((prev) => prev.map((m) => (m.id === tempUserId ? savedUser : m)));
        },
        onThinking: (delta) => {
          accThinking += delta;
          setStreamThinking(accThinking);
        },
        onDelta: (delta) => {
          accContent += delta;
          setStreamContent(accContent);
        },
        onToolStep: (st) => setStreamTools((prev) => [...prev, st]),
        onSources: (srcs) => setStreamSources(srcs),
        onMeta: (m) => setStreamMeta((prev) => ({ ...prev, ...m })),
        onArtifact: (art) => onArtifactCreated(art),
        onDone: (data) => {
          if (data?.message) {
            setMessages((prev) => [...prev, data.message]);
          } else if (data?.aborted) {
            setMessages((prev) => [
              ...prev,
              {
                id: `stopped-${Date.now()}`,
                conversation_id: activeConvId || 'stopped',
                role: 'assistant',
                content: (accContent ? accContent + '\n\n' : '') + '*(Generation stopped)*',
                thinking: accThinking,
                created_at: new Date().toISOString(),
              },
            ]);
          }
          setStreaming(false);
          setStreamContent('');
          setStreamThinking('');
          setStreamTools([]);
          setStreamSources([]);
          abortRef.current = null;
        },
        onError: (err) => {
          setMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              conversation_id: activeConvId || 'err',
              role: 'assistant',
              content: `**Error:** ${err}`,
              created_at: new Date().toISOString(),
            },
          ]);
          onNotify?.(err, 'error');
          setStreaming(false);
          abortRef.current = null;
        },
      },
      controller.signal,
    );
  };

  // Real Edit & Branch from ANY user message
  const handleSubmitEditedUserMsg = async (msg: Message) => {
    if (!editingMsgText.trim() || streaming) return;
    const newText = editingMsgText.trim();
    setEditingMsgId(null);
    if (!msg.id.startsWith('temp-')) {
      const res = await api.truncateFromMessage(msg.id, true);
      setMessages(res.messages || []);
    }
    await handleSend(newText);
  };

  // Real Regenerate / Retry ANY assistant message
  const handleRegenerate = async (assistantMsg: Message, index: number) => {
    if (streaming) return;
    const prevUser = [...messages.slice(0, index)].reverse().find((m) => m.role === 'user');
    if (!prevUser) return;
    if (!prevUser.id.startsWith('temp-')) {
      const res = await api.truncateFromMessage(prevUser.id, true);
      setMessages(res.messages || []);
    } else {
      setMessages((prev) => prev.slice(0, index - 1));
    }
    await handleSend(prevUser.content);
  };

  const handleFeedback = async (msg: Message, val: 'up' | 'down') => {
    const next = msg.feedback === val ? null : val;
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: next } : m)));
    if (!msg.id.startsWith('temp-')) {
      api.setMessageFeedback(msg.id, next).catch(() => {});
    }
  };

  const handleCompact = async () => {
    if (!conversation || compacting) return;
    setCompacting(true);
    try {
      const res = await api.compactConversation(conversation.id);
      if (res.messages) setMessages(res.messages);
      onNotify?.(res.compacted ? 'Context compacted cleanly' : 'Conversation is already compact');
    } catch (e: any) {
      onNotify?.(e.message || 'Compact failed', 'error');
    } finally {
      setCompacting(false);
    }
  };

  const isEmptyHome = messages.length === 0 && !streaming;

  // Shared Authentic Floating White Claude Composer
  const renderComposer = (centered = false) => (
    <div
      className={`w-full ${centered ? 'max-w-[680px] mx-auto' : 'max-w-[760px] mx-auto'} relative`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) processFiles(e.dataTransfer.files);
      }}
    >
      {/* Live Slash Command Autocomplete Popover */}
      {slashSuggestions.length > 0 && (
        <div className="absolute bottom-full mb-2 left-0 right-0 z-30 rounded-2xl v-surface border v-border shadow-xl p-1.5 max-h-60 overflow-y-auto">
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider v-text-muted">
            Slash Commands & Prompt Library
          </div>
          {slashSuggestions.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                setInput(p.prompt);
                textareaRef.current?.focus();
              }}
              className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 flex items-center gap-2.5 transition"
            >
              <span className="font-mono text-xs px-1.5 py-0.5 rounded bg-emerald-600/12 text-emerald-700 dark:text-emerald-400">
                {p.slash_command}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium v-text truncate">{p.title}</div>
                <div className="text-[11px] v-text-muted truncate">{p.prompt}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      <div
        className={`rounded-2xl v-surface border transition-all shadow-[0_2px_14px_rgba(0,0,0,0.05)] ${
          dragOver
            ? 'border-emerald-500 ring-2 ring-emerald-500/20'
            : 'v-border focus-within:v-border-strong focus-within:shadow-[0_4px_20px_rgba(0,0,0,0.08)]'
        }`}
      >
        {/* Attached Files & Image Thumbnails */}
        {attachments.length > 0 && (
          <div className="px-3.5 pt-3 flex flex-wrap gap-2">
            {attachments.map((a, idx) => (
              <div
                key={idx}
                className="relative group flex items-center gap-2 px-2.5 py-1.5 rounded-xl v-rail border v-border text-xs"
              >
                {a.dataUrl ? (
                  <img src={a.dataUrl} alt={a.name} className="w-8 h-8 rounded-md object-cover border v-border" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                )}
                <span className="max-w-[140px] truncate v-text font-medium">{a.name}</span>
                <button
                  onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 v-text-muted"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={centered ? 3 : 2}
          placeholder="How can I help you today? (Type / for commands, paste images or drop files)"
          className="w-full bg-transparent px-4 pt-3.5 pb-2 text-[14.5px] v-text placeholder:text-[#8a8882] outline-none resize-none leading-relaxed"
        />

        {/* Authentic Claude Composer Footer Bar */}
        <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap relative">
            <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(e) => { if (e.target.files) processFiles(e.target.files); e.target.value = ''; }} />
            <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) processFiles(e.target.files); e.target.value = ''; }} />

            {/* Authentic `+` Attachment & Tools Popover */}
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setPlusMenuOpen((v) => !v); }}
                className={`p-1.5 rounded-lg border transition ${
                  plusMenuOpen
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'v-border hover:bg-black/5 dark:hover:bg-white/5 v-text-sub'
                }`}
                title="Add files, images, or tools"
              >
                <Plus className="w-4 h-4" />
              </button>
              {plusMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-full mb-2 left-0 z-40 w-56 rounded-xl v-surface border v-border shadow-xl py-1.5 text-xs"
                >
                  <button
                    onClick={() => { fileInputRef.current?.click(); setPlusMenuOpen(false); }}
                    className="w-full px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center gap-2"
                  >
                    <Paperclip className="w-3.5 h-3.5 v-text-muted" /> Upload files / code / PDF
                  </button>
                  <button
                    onClick={() => { imageInputRef.current?.click(); setPlusMenuOpen(false); }}
                    className="w-full px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center gap-2"
                  >
                    <ImageIcon className="w-3.5 h-3.5 v-text-muted" /> Upload image (Vision)
                  </button>
                  <button
                    onClick={() => { setInput('/'); setPlusMenuOpen(false); textareaRef.current?.focus(); }}
                    className="w-full px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center gap-2"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Prompt library (/)
                  </button>
                  <div className="my-1 border-t v-border" />
                  <button
                    onClick={() => { setReaEnabled((v) => !v); setPlusMenuOpen(false); }}
                    className="w-full px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2"><Blocks className="w-3.5 h-3.5 text-emerald-600" /> REA MCP</span>
                    <span className={`text-[10px] font-semibold ${reaEnabled ? 'text-emerald-600' : 'v-text-muted'}`}>{reaEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    onClick={() => { setMemoryEnabled((v) => !v); setPlusMenuOpen(false); }}
                    className="w-full px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2"><Brain className="w-3.5 h-3.5 text-emerald-600" /> Memory ({memories.filter((m) => m.enabled).length})</span>
                    <span className={`text-[10px] font-semibold ${memoryEnabled ? 'text-emerald-600' : 'v-text-muted'}`}>{memoryEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    onClick={() => { setAgenticTools((v) => !v); setPlusMenuOpen(false); }}
                    className="w-full px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5 v-text flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2"><Wrench className="w-3.5 h-3.5 text-emerald-600" /> Autonomous Tools</span>
                    <span className={`text-[10px] font-semibold ${agenticTools ? 'text-emerald-600' : 'v-text-muted'}`}>{agenticTools ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Web Search Toggle */}
            <button
              onClick={() => {
                setWebSearchEnabled((v) => !v);
                if (!webSearchEnabled) setDeepResearch(false);
              }}
              className={`px-2 py-1 rounded-lg border text-[11.5px] font-medium flex items-center gap-1 transition ${
                webSearchEnabled
                  ? 'v-accent-soft text-emerald-700 dark:text-emerald-300'
                  : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5 v-text-sub'
              }`}
              title="Search live web sources"
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Web search</span>
            </button>

            {/* Deep Research Toggle */}
            <button
              onClick={() => {
                setDeepResearch((v) => !v);
                if (!deepResearch) setWebSearchEnabled(false);
              }}
              className={`px-2 py-1 rounded-lg border text-[11.5px] font-medium flex items-center gap-1 transition ${
                deepResearch
                  ? 'v-accent-soft text-emerald-700 dark:text-emerald-300'
                  : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5 v-text-sub'
              }`}
              title="Run multi-source Deep Research"
            >
              <Microscope className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Research</span>
            </button>

            {/* Extended Thinking Toggle */}
            <button
              type="button"
              onClick={async () => {
                const next = thinkingBudget === 'off' ? 'medium' : thinkingBudget === 'medium' ? 'high' : thinkingBudget === 'high' ? 'max' : 'off';
                setThinkingBudget(next);
                if (conversation) {
                  try {
                    const upd = await api.updateConversation(conversation.id, { thinking_budget: next });
                    onConversationUpdated(upd);
                  } catch {}
                }
              }}
              className={`px-2 py-1 rounded-lg border text-[11.5px] font-medium flex items-center gap-1 transition ${
                thinkingBudget !== 'off'
                  ? 'v-accent-soft text-emerald-700 dark:text-emerald-300'
                  : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5 v-text-sub'
              }`}
              title="Cycle Extended Thinking budget (Off → Medium → High → Max)"
            >
              <Brain className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {thinkingBudget === 'off' ? 'Thinking' : `Thinking: ${thinkingBudget}`}
              </span>
            </button>

            {/* Writing Style Selector (Built-in + Custom Styles!) */}
            <select
              value={writingStyle}
              onChange={async (e) => {
                if (e.target.value === '__create__') {
                  onOpenSettings('styles');
                } else {
                  const nextStyle = e.target.value;
                  setWritingStyle(nextStyle);
                  if (conversation) {
                    try {
                      const upd = await api.updateConversation(conversation.id, { writing_style: nextStyle });
                      onConversationUpdated(upd);
                    } catch {}
                  }
                }
              }}
              title="Choose Claude Writing Style"
              className="px-2 py-1 rounded-lg border border-transparent hover:bg-black/5 dark:hover:bg-white/5 bg-transparent text-[11.5px] v-text-sub outline-none cursor-pointer max-w-[125px]"
            >
              {(styles.length > 0 ? styles : [{ slug: 'normal', name: 'Normal' }]).map((s) => (
                <option key={s.slug} value={s.slug}>{s.name}</option>
              ))}
              <option value="__create__">+ Custom style...</option>
            </select>
          </div>

          {/* Right side of Composer: Voice, Model Picker, Swarm, Emerald Send / Stop */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={toggleVoice}
              title={listening ? 'Stop voice dictation' : 'Voice dictation'}
              className={`p-1.5 rounded-lg transition ${
                listening
                  ? 'bg-emerald-600 text-white animate-pulse'
                  : 'v-text-muted hover:v-text hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            {/* Clean Claude Model Selector */}
            <select
              value={`${selectedProviderId}::${selectedModel}`}
              onChange={(e) => {
                const [pid, mod] = e.target.value.split('::');
                setSelectedProviderId(pid);
                setSelectedModel(mod);
              }}
              className="text-[11.5px] font-medium px-2 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 bg-transparent v-text-sub outline-none cursor-pointer max-w-[175px]"
            >
              {providers.map((p) => (
                <optgroup key={p.id} label={p.name}>
                  {(p.models || [p.default_model]).map((m) => (
                    <option key={`${p.id}::${m}`} value={`${p.id}::${m}`}>
                      {m} ({p.name.split(' ')[0]})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {input.trim() && !streaming && (
              <button
                onClick={() => { onDispatchSwarm(input.trim()); setInput(''); }}
                title="Dispatch directly to Multi-Agent Swarm"
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-emerald-700 dark:text-emerald-400 transition"
              >
                <Network className="w-4 h-4" />
              </button>
            )}

            {streaming ? (
              <button
                type="button"
                onClick={handleStop}
                title="Stop generating"
                className="w-8 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-sm transition"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={!input.trim() && attachments.length === 0}
                title="Send message (Enter)"
                className="w-8 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-sm transition disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ArrowUp className="w-4 h-4 stroke-[2.5]" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // Custom Code Block Renderer with Copy + Open as Artifact
  const markdownComponents = useMemo(
    () => ({
      code({ inline, className, children, ...props }: any) {
        const match = /language-(\w+)/.exec(className || '');
        const codeStr = String(children).replace(/\n$/, '');
        if (inline || !match) {
          return <code className={className} {...props}>{children}</code>;
        }
        return (
          <CodeBlock
            lang={match[1]}
            code={codeStr}
            className={className}
            onOpenArtifact={onOpenCodeAsArtifact}
          />
        );
      },
    }),
    [onOpenCodeAsArtifact],
  );

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 v-canvas" onClick={() => plusMenuOpen && setPlusMenuOpen(false)}>
      {/* Authentic Minimal Top Header */}
      <header className="h-12 px-5 border-b v-border flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {conversation ? (
            renamingHeader ? (
              <div className="flex items-center gap-1.5">
                <input
                  autoFocus
                  value={headerTitleDraft}
                  onChange={(e) => setHeaderTitleDraft(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter' && headerTitleDraft.trim()) {
                      const upd = await api.updateConversation(conversation.id, { title: headerTitleDraft.trim() });
                      onConversationUpdated(upd);
                      setRenamingHeader(false);
                    }
                    if (e.key === 'Escape') setRenamingHeader(false);
                  }}
                  className="px-2 py-1 rounded-lg v-surface border border-emerald-500 text-xs font-medium v-text outline-none"
                />
                <button
                  onClick={async () => {
                    if (headerTitleDraft.trim()) {
                      const upd = await api.updateConversation(conversation.id, { title: headerTitleDraft.trim() });
                      onConversationUpdated(upd);
                    }
                    setRenamingHeader(false);
                  }}
                  className="p-1 text-emerald-600"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  setHeaderTitleDraft(conversation.title);
                  setRenamingHeader(true);
                }}
                className="text-[13.5px] font-medium v-text hover:underline truncate max-w-[260px]"
                title="Click to rename conversation"
              >
                {conversation.title}
              </button>
            )
          ) : (
            <span className="text-[13px] font-medium v-text-sub">New Chat</span>
          )}

          <select
            value={selectedProjectId}
            onChange={async (e) => {
              const pid = e.target.value;
              setSelectedProjectId(pid);
              if (conversation) {
                const upd = await api.updateConversation(conversation.id, { project_id: pid || null });
                onConversationUpdated(upd);
              }
            }}
            className="text-[11px] px-2 py-1 rounded-lg v-rail border v-border v-text-sub outline-none cursor-pointer max-w-[160px]"
          >
            <option value="">No Project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          {/* Context Window Meter & /compact button */}
          {messages.length > 0 && (
            <div className="hidden md:flex items-center gap-1.5 px-2 py-1 rounded-lg v-rail border v-border v-text-muted font-mono">
              <div className="w-12 h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${Math.max(3, contextStats.pct)}%` }} />
              </div>
              <span>{(contextStats.estTokens / 1000).toFixed(1)}k/200k</span>
              {conversation && messages.length > 2 && (
                <button
                  onClick={handleCompact}
                  disabled={compacting}
                  title="Compact conversation context (/compact)"
                  className="ml-1 text-emerald-700 dark:text-emerald-400 hover:underline font-sans font-medium flex items-center gap-0.5"
                >
                  <Minimize2 className="w-3 h-3" /> {compacting ? '...' : 'Compact'}
                </button>
              )}
            </div>
          )}

          {conversation && (
            <>
              <button
                onClick={async () => {
                  const upd = await api.updateConversation(conversation.id, { pinned: !conversation.pinned });
                  onConversationUpdated(upd);
                }}
                title={conversation.pinned ? 'Unstar chat' : 'Star chat'}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 v-text-muted transition"
              >
                <Star className={`w-3.5 h-3.5 ${conversation.pinned ? 'text-emerald-600 fill-emerald-600' : ''}`} />
              </button>
              <button
                onClick={() => onExportConversation(conversation.id)}
                title="Export chat as Markdown"
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 v-text-muted hover:v-text transition"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            onClick={() => onOpenSettings('providers')}
            className="px-2.5 py-1 rounded-lg v-rail border v-border hover:v-border-strong v-text-sub flex items-center gap-1.5"
            title="Configure LLM Providers & Capabilities"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">{currentProvider?.name.split(' ')[0]}</span>
          </button>
        </div>
      </header>

      {/* BODY: Authentic Claude Centered Empty Home OR Full Conversation Thread */}
      {isEmptyHome ? (
        <div className="flex-1 overflow-y-auto px-4 flex flex-col items-center justify-center pb-16">
          <div className="w-full max-w-[680px] space-y-6">
            {/* Iconic Centered Claude Greeting with Emerald Starburst */}
            <div className="flex items-center justify-center gap-3">
              <ClaudeEmeraldLogo className="w-9 h-9 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h1 className="font-serif text-3xl md:text-[38px] font-normal tracking-tight v-text">
                {getGreeting(displayName)}
              </h1>
            </div>

            {/* Centered Crisp White Composer */}
            {renderComposer(true)}

            {/* Authentic Claude Category Suggestion Pills */}
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {[
                { key: 'Write', icon: <PenLine className="w-3.5 h-3.5" /> },
                { key: 'Learn', icon: <BookOpen className="w-3.5 h-3.5" /> },
                { key: 'Code', icon: <Code2 className="w-3.5 h-3.5" /> },
                { key: 'Research', icon: <Globe className="w-3.5 h-3.5" /> },
                { key: 'REA & Agents', icon: <Blocks className="w-3.5 h-3.5" /> },
              ].map((cat) => {
                const selected = activeCategory === cat.key;
                return (
                  <button
                    key={cat.key}
                    onClick={() => setActiveCategory(selected ? null : cat.key)}
                    className={`px-3.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${
                      selected
                        ? 'v-accent-soft text-emerald-700 dark:text-emerald-300'
                        : 'v-surface v-border hover:v-border-strong v-text-sub'
                    }`}
                  >
                    <span className={selected ? 'text-emerald-600 dark:text-emerald-400' : 'v-text-muted'}>{cat.icon}</span>
                    {cat.key}
                  </button>
                );
              })}
            </div>

            {/* Expandable Starter Prompts for Selected Category */}
            {activeCategory && CATEGORY_PROMPTS[activeCategory] && (
              <div className="rounded-2xl v-surface border v-border divide-y v-border overflow-hidden shadow-sm">
                {CATEGORY_PROMPTS[activeCategory].map((item) => (
                  <button
                    key={item.title}
                    onClick={() => {
                      const useSearch = activeCategory === 'Research' && !item.prompt.includes('https://');
                      handleSend(item.prompt, useSearch, false);
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.03] flex items-center justify-between gap-3 transition group"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold v-text group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                        {item.title}
                      </div>
                      <div className="text-xs v-text-muted truncate">{item.prompt}</div>
                    </div>
                    <ChevronRight className="w-4 h-4 v-text-muted group-hover:text-emerald-600 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
            <div className="max-w-[760px] mx-auto space-y-6 pb-8">
              {messages.map((m, idx) => (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {m.role === 'user' ? (
                    <div className="max-w-[84%] group space-y-1">
                      {editingMsgId === m.id ? (
                        <div className="w-[520px] max-w-full rounded-2xl v-surface border border-emerald-500 p-3 space-y-2 shadow-sm">
                          <textarea
                            autoFocus
                            value={editingMsgText}
                            onChange={(e) => setEditingMsgText(e.target.value)}
                            rows={3}
                            className="w-full bg-transparent text-sm v-text outline-none resize-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button onClick={() => setEditingMsgId(null)} className="px-3 py-1 rounded-lg v-rail border v-border text-xs v-text-sub">
                              Cancel
                            </button>
                            <button onClick={() => handleSubmitEditedUserMsg(m)} className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium">
                              Save & Submit
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="rounded-2xl px-4 py-3 v-user-bubble border v-border v-text text-[14.5px] leading-relaxed">
                            {m.attachments && m.attachments.length > 0 && (
                              <div className="mb-2 flex flex-wrap gap-2">
                                {m.attachments.map((a, aIdx) =>
                                  a.dataUrl ? (
                                    <img key={aIdx} src={a.dataUrl} alt={a.name} className="max-h-40 rounded-xl border v-border object-cover" />
                                  ) : (
                                    <span key={aIdx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md v-surface border v-border text-[11px] font-mono v-text-sub">
                                      <Paperclip className="w-3 h-3 text-emerald-600" /> {a.name}
                                    </span>
                                  ),
                                )}
                              </div>
                            )}
                            <div className="whitespace-pre-wrap">{m.content}</div>
                          </div>
                          <div className="flex justify-end gap-1 opacity-0 group-hover:opacity-100 transition pr-1">
                            <button
                              onClick={() => { setEditingMsgId(m.id); setEditingMsgText(m.content); }}
                              className="px-2 py-0.5 rounded-md hover:bg-black/5 dark:hover:bg-white/5 text-[11px] v-text-muted flex items-center gap-1"
                              title="Edit message and branch"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button
                              onClick={async () => {
                                try { await navigator.clipboard.writeText(m.content); } catch {}
                                setCopiedId(m.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="px-2 py-0.5 rounded-md hover:bg-black/5 dark:hover:bg-white/5 text-[11px] v-text-muted flex items-center gap-1"
                            >
                              {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              {copiedId === m.id ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="w-full space-y-2.5 group">
                      {/* Authentic Claude Collapsible Thinking Block */}
                      {m.thinking && (
                        <div className="rounded-xl v-rail border v-border overflow-hidden">
                          <button
                            onClick={() => setExpandedThinking((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                            className="w-full px-3.5 py-2 flex items-center gap-2 text-xs font-medium v-text-sub hover:v-text transition"
                          >
                            {expandedThinking[m.id] ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            <Brain className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>
                              Thought for {m.thinking_duration_ms ? `${(m.thinking_duration_ms / 1000).toFixed(1)}s` : 'a moment'}
                            </span>
                          </button>
                          {expandedThinking[m.id] && (
                            <div className="px-4 pb-3 pt-1.5 text-xs v-text-sub font-mono whitespace-pre-wrap border-t v-border v-surface">
                              {m.thinking}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Live Web Search / Deep Research Clickable Sources */}
                      {m.sources && m.sources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium v-text-muted mr-1 flex items-center gap-1">
                            <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Sources ({m.sources.length}):
                          </span>
                          {m.sources.map((s, sIdx) => (
                            <a
                              key={sIdx}
                              href={s.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full v-surface border v-border hover:border-emerald-500/50 text-[11px] v-text-sub hover:v-text transition max-w-[200px]"
                            >
                              <span className="text-[10px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">[{sIdx + 1}]</span>
                              <span className="truncate">{s.domain || s.title}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-60" />
                            </a>
                          ))}
                        </div>
                      )}

                      {/* Tool Execution Badges */}
                      {m.tool_calls && m.tool_calls.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {m.tool_calls.map((tc, i) => (
                            <span key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg v-rail border v-border text-[11px] font-mono v-text-sub">
                              <Wrench className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              {tc.title || tc.tool}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Assistant Editorial Markdown */}
                      <div className="verdant-prose">
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                          {m.content}
                        </ReactMarkdown>
                      </div>

                      {/* Artifact Attachment Cards */}
                      {m.artifacts && m.artifacts.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {m.artifacts.map((a) => (
                            <button
                              key={a.id}
                              onClick={() => onOpenArtifactById(a.id)}
                              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl v-surface border v-border hover:border-emerald-500 shadow-sm transition group"
                            >
                              <div className="w-8 h-8 rounded-lg bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                                <Sparkles className="w-4 h-4" />
                              </div>
                              <div className="text-left">
                                <div className="text-xs font-semibold v-text group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                                  {a.title}
                                </div>
                                <div className="text-[10.5px] v-text-muted">Click to open {a.artifact_type.toUpperCase()} artifact</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Authentic Claude Assistant Action Toolbar */}
                      <div className="flex items-center gap-1 pt-1 text-xs v-text-muted flex-wrap">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(m.content);
                            setCopiedId(m.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 hover:v-text transition"
                          title="Copy response"
                        >
                          {copiedId === m.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => handleRegenerate(m, idx)}
                          className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 hover:v-text transition"
                          title="Retry / Regenerate response"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleFeedback(m, 'up')}
                          className={`p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition ${
                            m.feedback === 'up' ? 'text-emerald-600' : 'hover:v-text'
                          }`}
                          title="Good response"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleFeedback(m, 'down')}
                          className={`p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition ${
                            m.feedback === 'down' ? 'text-red-500' : 'hover:v-text'
                          }`}
                          title="Bad response"
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => toggleSpeak(m)}
                          className={`p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition ${
                            speakingId === m.id ? 'text-emerald-600' : 'hover:v-text'
                          }`}
                          title={speakingId === m.id ? 'Stop reading aloud' : 'Read aloud'}
                        >
                          {speakingId === m.id ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={async () => {
                            await onSaveToMemory(m.content.slice(0, 320));
                            setSavedMemId(m.id);
                            setTimeout(() => setSavedMemId(null), 1800);
                          }}
                          className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 hover:v-text transition"
                          title="Save insight to Memory"
                        >
                          {savedMemId === m.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                        </button>

                        <div className="ml-auto flex items-center gap-2 text-[10.5px] font-mono v-text-muted">
                          {m.model && <span>{m.model}</span>}
                          {m.routed_via && <span className="hidden sm:inline truncate max-w-[180px]">· {m.routed_via}</span>}
                          {m.usage && (m.usage.input_tokens || m.usage.output_tokens) && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {!m.usage.estimated_cost_usd ? '$0.00' : `$${m.usage.estimated_cost_usd.toFixed(4)}`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {/* Active Streaming Turn */}
              {streaming && (
                <div className="space-y-2.5">
                  {streamThinking && (
                    <div className="rounded-xl v-rail border v-border p-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <Brain className="w-3.5 h-3.5 animate-pulse" /> Thinking...
                      </div>
                      <div className="text-xs font-mono v-text-sub whitespace-pre-wrap">{streamThinking}</div>
                    </div>
                  )}
                  {streamSources.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {streamSources.map((s, i) => (
                        <span key={i} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full v-surface border v-border text-[11px] v-text-sub">
                          <Globe className="w-3 h-3 text-emerald-600" /> {s.domain}
                        </span>
                      ))}
                    </div>
                  )}
                  {streamTools.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {streamTools.map((t, i) => (
                        <span key={i} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg v-rail border v-border text-[11px] font-mono v-text-sub">
                          <Wrench className="w-3 h-3 text-emerald-600 animate-spin" /> {t.title}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="verdant-prose">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {streamContent || '●'}
                    </ReactMarkdown>
                  </div>
                  {streamMeta.routedVia && (
                    <div className="text-[11px] font-mono v-text-muted">Routed via {streamMeta.routedVia}</div>
                  )}
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* Bottom Docked Crisp White Composer */}
          <div className="px-4 md:px-8 pb-4 pt-1 shrink-0">
            {renderComposer(false)}
            <div className="max-w-[760px] mx-auto text-center pt-1.5 text-[11px] v-text-muted">
              Verdant can make mistakes. Double-check critical code, evidence, and outputs.
            </div>
          </div>
        </>
      )}
    </div>
  );
};
