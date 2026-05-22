'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConnectionState } from 'livekit-client';
import { ClipboardIcon, XIcon } from 'lucide-react';
import { AnimatePresence, type MotionProps, motion } from 'motion/react';
import {
  type ReceivedMessage,
  useAgent,
  useConnectionState,
  useSessionContext,
  useSessionMessages,
} from '@livekit/components-react';
import { AgentChatTranscript } from '@/components/agents-ui/agent-chat-transcript';
import {
  AgentControlBar,
  type AgentControlBarControls,
} from '@/components/agents-ui/agent-control-bar';
import { LiveNotesPanel } from '@/components/app/live-notes-panel';
import { Button } from '@/components/ui/button';
import { useSarahMemory } from '@/hooks/use-sarah-memory';
import { cn } from '@/lib/shadcn/utils';
import { TileLayout } from './tile-view';

const MotionMessage = motion.p;

const BOTTOM_VIEW_MOTION_PROPS: MotionProps = {
  variants: {
    visible: {
      opacity: 1,
    },
    hidden: {
      opacity: 0,
    },
  },
  initial: 'hidden',
  animate: 'visible',
  exit: 'hidden',
  transition: {
    duration: 0.25,
    delay: 0.2,
    ease: 'linear',
  },
};

const CHAT_MOTION_PROPS: MotionProps = {
  variants: {
    hidden: {
      opacity: 0,
      transition: {
        ease: 'linear',
        duration: 0.2,
      },
    },
    visible: {
      opacity: 1,
      transition: {
        delay: 0.1,
        ease: 'linear',
        duration: 0.2,
      },
    },
  },
  initial: 'hidden',
  animate: 'visible',
  exit: 'hidden',
};

const SHIMMER_MOTION_PROPS: MotionProps = {
  variants: {
    visible: {
      opacity: 1,
      transition: {
        ease: 'linear',
        duration: 0.2,
        delay: 0.4,
      },
    },
    hidden: {
      opacity: 0,
      transition: {
        ease: 'linear',
        duration: 0.2,
        delay: 0,
      },
    },
  },
  initial: 'hidden',
  animate: 'visible',
  exit: 'hidden',
};

declare global {
  interface Window {
    marked?: {
      parse: (value: string, options?: Record<string, unknown>) => string;
    };
    hljs?: {
      highlightElement: (element: Element) => void;
    };
  }
}

interface TaskOutputState {
  isOpen: boolean;
  content: string;
  isStreaming: boolean;
  error: string;
  close: () => void;
  copy: () => Promise<void>;
}

interface FadeProps {
  top?: boolean;
  bottom?: boolean;
  className?: string;
}

function toTranscript(messages: ReceivedMessage[]) {
  return messages
    .filter((message) => message.message.trim().length > 0)
    .map((message) => `${message.from?.isLocal ? 'User' : 'Sarah'}: ${message.message}`)
    .join('\n');
}

function isTaskLikeResponse(response: string) {
  const trimmed = response.trim();
  if (!trimmed) return false;

  return (
    trimmed.length > 400 ||
    /```[\s\S]*?```/.test(trimmed) ||
    /<!doctype html|<html[\s>]|<body[\s>]|<style[\s>]|<script[\s>]/i.test(trimmed) ||
    /\n\s*(#{1,3}\s|[-*]\s|\d+\.\s)/.test(trimmed) ||
    /^\s*\{[\s\S]*\}\s*$/.test(trimmed)
  );
}

async function readSseTokens(response: Response, onToken: (token: string) => void) {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const event = chunk.match(/^event:\s*(.+)$/m)?.[1]?.trim();
      const data = chunk
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.replace(/^data:\s?/, ''))
        .join('\n');

      if (!data) continue;

      const payload = JSON.parse(data) as string | { detail?: string };
      if (event === 'error') {
        throw new Error(
          typeof payload === 'object' && payload?.detail
            ? payload.detail
            : 'Could not generate output.'
        );
      }
      if (event === 'token' && typeof payload === 'string') {
        onToken(payload);
      }
    }
  }
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (typeof document === 'undefined') {
      resolve();
      return;
    }

    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function extractHtmlOutput(content: string) {
  const fencedHtml = content.match(/```html\s*([\s\S]*?)```/i);
  if (fencedHtml?.[1]) return fencedHtml[1].trim();
  return /<!doctype html|<html[\s>]|<body[\s>]/i.test(content) ? content.trim() : '';
}

function useTaskOutput(messages: ReceivedMessage[]): TaskOutputState {
  const [isOpen, setIsOpen] = useState(false);
  const [content, setContent] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const lastGeneratedSignature = useRef('');

  const transcript = useMemo(() => toTranscript(messages), [messages]);
  const agentTurnCount = useMemo(
    () =>
      messages.filter(
        (message) => message.from?.isLocal === false && message.message.trim().length > 0
      ).length,
    [messages]
  );
  const latestAgentMessage = useMemo(
    () =>
      [...messages]
        .reverse()
        .find((message) => message.from?.isLocal === false && message.message.trim().length > 0),
    [messages]
  );

  const generateOutput = useCallback(
    async (agentResponse: string, signature: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsOpen(true);
      setContent('');
      setError('');
      setIsStreaming(true);

      try {
        const response = await fetch('/api/output', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ transcript, agent_response: agentResponse }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error || payload.detail || 'Could not generate output.');
        }

        await readSseTokens(response, (token) => {
          setContent((current) => current + token);
        });
        lastGeneratedSignature.current = signature;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Could not generate output.');
      } finally {
        setIsStreaming(false);
      }
    },
    [transcript]
  );

  useEffect(() => {
    const agentResponse = latestAgentMessage?.message ?? '';
    const signature = `${agentTurnCount}:${agentResponse}`;
    if (!isTaskLikeResponse(agentResponse) || lastGeneratedSignature.current === signature) return;

    const timeout = window.setTimeout(() => {
      generateOutput(agentResponse, signature);
    }, 900);

    return () => window.clearTimeout(timeout);
  }, [agentTurnCount, generateOutput, latestAgentMessage?.message]);

  const close = useCallback(() => {
    abortRef.current?.abort();
    setIsOpen(false);
    setIsStreaming(false);
  }, []);

  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(content);
  }, [content]);

  return { isOpen, content, isStreaming, error, close, copy };
}

function TaskOutputPanel({ isOpen, content, isStreaming, error, close, copy }: TaskOutputState) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [rendererReady, setRendererReady] = useState(false);
  const htmlOutput = useMemo(() => extractHtmlOutput(content), [content]);

  useEffect(() => {
    if (!isOpen) return;

    Promise.all([
      loadScript('https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js'),
      loadScript('https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js'),
    ])
      .then(() => setRendererReady(true))
      .catch(() => setRendererReady(false));
  }, [isOpen]);

  useEffect(() => {
    if (!contentRef.current) return;
    contentRef.current.scrollTop = contentRef.current.scrollHeight;
  }, [content]);

  useEffect(() => {
    if (!rendererReady || htmlOutput || typeof window === 'undefined') return;
    contentRef.current?.querySelectorAll('pre code').forEach((block) => {
      window.hljs?.highlightElement(block);
    });
  }, [content, htmlOutput, rendererReady]);

  const renderedMarkdown = useMemo(() => {
    if (typeof window === 'undefined' || !rendererReady || !window.marked) {
      return `<pre>${escapeHtml(content)}</pre>`;
    }

    return window.marked.parse(content, { gfm: true, breaks: true });
  }, [content, rendererReady]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: 'linear' }}
          className="absolute top-16 right-4 left-4 z-[65] max-h-[60vh] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--bg-secondary)] p-5 min-[1400px]:right-6 min-[1400px]:left-auto min-[1400px]:w-[480px]"
        >
          <header className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-xs font-medium tracking-[0.06em] text-[var(--text-secondary)] uppercase">
              Output
            </h2>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                title="Copy output"
                disabled={!content}
                onClick={copy}
                className="size-8 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-transparent hover:text-[var(--text-primary)]"
              >
                <ClipboardIcon className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                title="Close output"
                onClick={close}
                className="size-8 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-transparent hover:text-[var(--text-primary)]"
              >
                <XIcon className="size-3.5" />
              </Button>
            </div>
          </header>

          {error && (
            <div className="mb-4 rounded-[var(--radius-md)] border border-[var(--border)] px-4 py-3 text-sm text-[var(--text-secondary)]">
              {error}
            </div>
          )}

          <div ref={contentRef} className="max-h-[calc(60vh-96px)] overflow-y-auto">
            {htmlOutput ? (
              <iframe
                title="Sarah output preview"
                srcDoc={htmlOutput}
                sandbox=""
                className="min-h-[300px] w-full rounded-[var(--radius-md)] border-0 bg-white"
              />
            ) : (
              <div
                className="sarah-output-content text-[15px] leading-[1.7] text-[var(--text-primary)]"
                dangerouslySetInnerHTML={{
                  __html: `${renderedMarkdown}${
                    isStreaming ? '<span class="sarah-streaming-cursor"></span>' : ''
                  }`,
                }}
              />
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

export function Fade({ top = false, bottom = false, className }: FadeProps) {
  return (
    <div
      className={cn(
        'pointer-events-none h-4 bg-transparent',
        top && 'bg-transparent',
        bottom && 'bg-transparent',
        className
      )}
    />
  );
}

export interface AgentSessionView_01Props {
  /**
   * Message shown above the controls before the first chat message is sent.
   *
   * @default 'Agent is listening, ask it a question'
   */
  preConnectMessage?: string;
  /**
   * Enables or disables the chat toggle and transcript input controls.
   *
   * @default true
   */
  supportsChatInput?: boolean;
  /**
   * Enables or disables camera controls in the bottom control bar.
   *
   * @default true
   */
  supportsVideoInput?: boolean;
  /**
   * Enables or disables screen sharing controls in the bottom control bar.
   *
   * @default true
   */
  supportsScreenShare?: boolean;
  /**
   * Shows a pre-connect buffer state with a shimmer message before messages appear.
   *
   * @default true
   */
  isPreConnectBufferEnabled?: boolean;

  /** Selects the visualizer style rendered in the main tile area. */
  audioVisualizerType?: 'bar' | 'wave' | 'grid' | 'radial' | 'aura';
  /** Primary hex color used by supported audio visualizer variants. */
  audioVisualizerColor?: `#${string}`;
  /** Hue shift intensity used by certain visualizers. */
  audioVisualizerColorShift?: number;
  /** Number of bars to render when `audioVisualizerType` is `bar`. */
  audioVisualizerBarCount?: number;
  /** Number of rows in the visualizer when `audioVisualizerType` is `grid`. */
  audioVisualizerGridRowCount?: number;
  /** Number of columns in the visualizer when `audioVisualizerType` is `grid`. */
  audioVisualizerGridColumnCount?: number;
  /** Number of radial bars when `audioVisualizerType` is `radial`. */
  audioVisualizerRadialBarCount?: number;
  /** Base radius of the radial visualizer when `audioVisualizerType` is `radial`. */
  audioVisualizerRadialRadius?: number;
  /** Stroke width of the wave path when `audioVisualizerType` is `wave`. */
  audioVisualizerWaveLineWidth?: number;
  /** Optional class name merged onto the outer `<section>` container. */
  className?: string;
}

export function AgentSessionView_01({
  preConnectMessage = 'Sarah is listening...',
  supportsChatInput = true,
  supportsVideoInput = true,
  supportsScreenShare = true,
  isPreConnectBufferEnabled = true,

  audioVisualizerType,
  audioVisualizerColor,
  audioVisualizerColorShift,
  audioVisualizerBarCount,
  audioVisualizerGridRowCount,
  audioVisualizerGridColumnCount,
  audioVisualizerRadialBarCount,
  audioVisualizerRadialRadius,
  audioVisualizerWaveLineWidth,
  ref,
  className,
  ...props
}: React.ComponentProps<'section'> & AgentSessionView_01Props) {
  const session = useSessionContext();
  const { messages } = useSessionMessages(session);
  const [chatOpen, setChatOpen] = useState(true);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const { state: agentState } = useAgent();
  const connectionState = useConnectionState(session.room);
  const isRoomConnected = connectionState === ConnectionState.Connected;
  const taskOutput = useTaskOutput(messages);
  useSarahMemory({
    messages,
    roomName: session.room.name,
    isConnected: isRoomConnected,
  });

  const controls: AgentControlBarControls = {
    leave: true,
    microphone: true,
    chat: supportsChatInput,
    camera: supportsVideoInput,
    screenShare: supportsScreenShare,
  };
  const turnCount = messages.filter((message) => message.message.trim().length > 0).length;

  useEffect(() => {
    const lastMessage = messages.at(-1);
    const lastMessageIsLocal = lastMessage?.from?.isLocal === true;

    if (scrollAreaRef.current && lastMessageIsLocal) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  }, [messages]);

  return (
    <section
      ref={ref}
      className={cn(
        'sarah-panel relative z-10 h-full w-full overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)]',
        className
      )}
      {...props}
    >
      <div className="grid h-full grid-rows-[minmax(0,1fr)_minmax(320px,40svh)] lg:grid-cols-[60%_40%] lg:grid-rows-1">
        <div className="relative min-h-0 overflow-hidden bg-[var(--bg-primary)] lg:border-r lg:border-[var(--border)]">
          <Fade top className="absolute inset-x-4 top-0 z-10 h-4" />
          <div className="sarah-status-chip pointer-events-none absolute top-3 right-4 z-[70]">
            <span>{turnCount} turns</span>
          </div>

          <div className="absolute top-0 bottom-[112px] flex w-full flex-col md:bottom-[132px]">
            <AnimatePresence>
              {chatOpen && (
                <motion.div
                  {...CHAT_MOTION_PROPS}
                  className="flex h-full w-full flex-col transition-opacity duration-150 ease-linear"
                >
                  <AgentChatTranscript
                    agentState={agentState}
                    messages={messages}
                    className="mx-auto w-full max-w-3xl bg-transparent [&>div>div]:gap-5 [&>div>div]:px-5 [&>div>div]:pt-32 md:[&>div>div]:px-5"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <TaskOutputPanel {...taskOutput} />

          <TileLayout
            chatOpen={chatOpen}
            audioVisualizerType={audioVisualizerType}
            audioVisualizerColor={audioVisualizerColor}
            audioVisualizerColorShift={audioVisualizerColorShift}
            audioVisualizerBarCount={audioVisualizerBarCount}
            audioVisualizerRadialBarCount={audioVisualizerRadialBarCount}
            audioVisualizerRadialRadius={audioVisualizerRadialRadius}
            audioVisualizerGridRowCount={audioVisualizerGridRowCount}
            audioVisualizerGridColumnCount={audioVisualizerGridColumnCount}
            audioVisualizerWaveLineWidth={audioVisualizerWaveLineWidth}
          />

          <motion.div
            {...BOTTOM_VIEW_MOTION_PROPS}
            className="absolute inset-x-3 bottom-0 z-50 md:inset-x-12"
          >
            {isPreConnectBufferEnabled && (
              <AnimatePresence>
                {messages.length === 0 && (
                  <MotionMessage
                    key="pre-connect-message"
                    aria-hidden={messages.length > 0}
                    {...SHIMMER_MOTION_PROPS}
                    className="pointer-events-none mx-auto block w-full max-w-2xl pb-4 text-center text-[13px] font-normal text-[var(--text-tertiary)]"
                  >
                    {preConnectMessage}
                  </MotionMessage>
                )}
              </AnimatePresence>
            )}
            <div className="relative mx-auto max-w-2xl bg-transparent pb-4 md:pb-8">
              <Fade bottom className="absolute inset-x-0 top-0 h-4 -translate-y-full" />
              <AgentControlBar
                variant="livekit"
                controls={controls}
                isChatOpen={chatOpen}
                isConnected={isRoomConnected}
                onDisconnect={session.end}
                onIsChatOpenChange={setChatOpen}
              />
            </div>
          </motion.div>
        </div>

        <LiveNotesPanel messages={messages} />
      </div>
    </section>
  );
}
