'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReceivedMessage } from '@livekit/components-react';

export interface LiveNotes {
  keyPoints: string[];
  actionItems: string[];
  questionsAsked: string[];
  summary: string;
}

export const EMPTY_NOTES: LiveNotes = {
  keyPoints: [],
  actionItems: [],
  questionsAsked: [],
  summary: '',
};

function toTranscript(messages: ReceivedMessage[]) {
  return messages
    .filter((message) => message.message.trim().length > 0)
    .map((message) => `${message.from?.isLocal ? 'User' : 'Sarah'}: ${message.message}`)
    .join('\n');
}

function cleanJsonText(value: string) {
  const withoutFence = value
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  const firstBrace = withoutFence.indexOf('{');
  if (firstBrace === -1) return withoutFence;
  return withoutFence.slice(firstBrace);
}

function decodeJsonString(value: string) {
  try {
    return JSON.parse(`"${value}"`) as string;
  } catch {
    return value.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
  }
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
}

function extractPartialArray(raw: string, key: keyof Omit<LiveNotes, 'summary'>) {
  const match = raw.match(new RegExp(`"${key}"\\s*:\\s*\\[([\\s\\S]*?)(?:\\]|$)`));
  if (!match) return [];

  return Array.from(match[1].matchAll(/"((?:\\.|[^"\\])*)"/g))
    .map((item) => decodeJsonString(item[1]).trim())
    .filter(Boolean);
}

function extractPartialString(raw: string, key: keyof Pick<LiveNotes, 'summary'>) {
  const match = raw.match(new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)`));
  return match ? decodeJsonString(match[1]).trim() : '';
}

function parseNotesJson(rawValue: string): LiveNotes {
  const raw = cleanJsonText(rawValue);
  const lastBrace = raw.lastIndexOf('}');

  if (lastBrace !== -1) {
    try {
      const parsed = JSON.parse(raw.slice(0, lastBrace + 1)) as Partial<LiveNotes>;
      return {
        keyPoints: normalizeStringArray(parsed.keyPoints),
        actionItems: normalizeStringArray(parsed.actionItems),
        questionsAsked: normalizeStringArray(parsed.questionsAsked),
        summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
      };
    } catch {
      // Fall through to partial parsing while the JSON is still streaming.
    }
  }

  return {
    keyPoints: extractPartialArray(raw, 'keyPoints'),
    actionItems: extractPartialArray(raw, 'actionItems'),
    questionsAsked: extractPartialArray(raw, 'questionsAsked'),
    summary: extractPartialString(raw, 'summary'),
  };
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
            : 'Could not generate notes.'
        );
      }
      if (event === 'token' && typeof payload === 'string') {
        onToken(payload);
      }
    }
  }
}

function formatNotes(notes: LiveNotes) {
  const formatList = (items: string[]) =>
    items.length > 0 ? items.map((item) => `- ${item}`).join('\n') : '- None yet.';

  return [
    'Key Points',
    formatList(notes.keyPoints),
    '',
    'Action Items',
    formatList(notes.actionItems),
    '',
    'Questions Asked',
    formatList(notes.questionsAsked),
    '',
    'Summary',
    notes.summary || 'Notes will appear as your conversation grows...',
  ].join('\n');
}

export function useLiveNotes(messages: ReceivedMessage[]) {
  const [notes, setNotes] = useState<LiveNotes>(EMPTY_NOTES);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const lastGeneratedAgentTurns = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const transcript = useMemo(() => toTranscript(messages), [messages]);
  const agentTurnCount = useMemo(
    () =>
      messages.filter(
        (message) => message.from?.isLocal === false && message.message.trim().length > 0
      ).length,
    [messages]
  );
  const lastMessageIsAgent = messages.at(-1)?.from?.isLocal === false;

  const generateNotes = useCallback(async () => {
    if (!transcript.trim()) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setError('');

    try {
      const response = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        const message =
          response.status === 429
            ? 'OpenRouter rate limit reached. Notes will retry after more conversation.'
            : payload.error || payload.detail || 'Could not generate notes.';
        throw new Error(message);
      }

      let raw = '';
      await readSseTokens(response, (token) => {
        raw += token;
        setNotes(parseNotesJson(raw));
      });

      if (raw.trim()) {
        setNotes(parseNotesJson(raw));
      }
      lastGeneratedAgentTurns.current = agentTurnCount;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Could not generate notes.');
    } finally {
      setIsGenerating(false);
    }
  }, [agentTurnCount, transcript]);

  useEffect(() => {
    const newAgentTurns = agentTurnCount - lastGeneratedAgentTurns.current;
    if (!lastMessageIsAgent || agentTurnCount < 2 || newAgentTurns < 2) return;

    const timeout = window.setTimeout(() => {
      generateNotes();
    }, 900);

    return () => window.clearTimeout(timeout);
  }, [agentTurnCount, generateNotes, lastMessageIsAgent]);

  const notesText = useMemo(() => formatNotes(notes), [notes]);
  const hasNotes =
    notes.keyPoints.length > 0 ||
    notes.actionItems.length > 0 ||
    notes.questionsAsked.length > 0 ||
    notes.summary.length > 0;

  const copyNotes = useCallback(async () => {
    await navigator.clipboard.writeText(notesText);
  }, [notesText]);

  const downloadNotes = useCallback(() => {
    const blob = new Blob([notesText], { type: 'text/plain;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = `sarah-notes-${new Date().toISOString().slice(0, 10)}.txt`;
    anchor.click();
    URL.revokeObjectURL(href);
  }, [notesText]);

  return {
    notes,
    notesText,
    hasNotes,
    isGenerating,
    error,
    copyNotes,
    downloadNotes,
    generateNotes,
  };
}
