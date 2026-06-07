'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import type { ReceivedMessage } from '@livekit/components-react';
import { readSseTokens } from '@/lib/sse';

function toTranscript(messages: ReceivedMessage[]) {
  return messages
    .filter((message) => message.message.trim().length > 0)
    .map((message) => `${message.from?.isLocal ? 'User' : 'Sarah'}: ${message.message}`)
    .join('\n');
}

export interface TaskOutputState {
  isOpen: boolean;
  content: string;
  isStreaming: boolean;
  error: string;
  /** Generate output from the latest agent message and open the panel. */
  open: () => void;
  close: () => void;
  copy: () => Promise<void>;
}

/**
 * On-demand task output. Unlike the old heuristic version, this never auto-opens;
 * it streams the latest Sarah response into a clean panel only when `open()` is
 * called (by Sarah's show_task_output tool or the manual toolbar).
 */
export function useTaskOutput(messages: ReceivedMessage[]): TaskOutputState {
  const [isOpen, setIsOpen] = useState(false);
  const [content, setContent] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const transcript = useMemo(() => toTranscript(messages), [messages]);
  const latestAgentMessage = useMemo(
    () =>
      [...messages]
        .reverse()
        .find((message) => message.from?.isLocal === false && message.message.trim().length > 0),
    [messages]
  );

  const open = useCallback(() => {
    const agentResponse = latestAgentMessage?.message ?? '';
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsOpen(true);
    setContent('');
    setError('');
    setIsStreaming(true);

    void (async () => {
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
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Could not generate output.');
      } finally {
        setIsStreaming(false);
      }
    })();
  }, [latestAgentMessage?.message, transcript]);

  const close = useCallback(() => {
    abortRef.current?.abort();
    setIsOpen(false);
    setIsStreaming(false);
  }, []);

  const copy = useCallback(async () => {
    await navigator.clipboard.writeText(content);
  }, [content]);

  return { isOpen, content, isStreaming, error, open, close, copy };
}
