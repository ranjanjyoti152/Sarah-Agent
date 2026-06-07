'use client';

import { useEffect, useRef } from 'react';
import type { ReceivedMessage } from '@livekit/components-react';

interface UseSarahMemoryOptions {
  messages: ReceivedMessage[];
  roomName?: string;
  isConnected: boolean;
}

export function useSarahMemory({ messages, roomName, isConnected }: UseSarahMemoryOptions) {
  const savedMessageTexts = useRef(new Map<string, string>());
  const pendingRequests = useRef(new Set<Promise<void>>());
  const wasConnected = useRef(false);
  const lastRoomName = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (roomName) lastRoomName.current = roomName;
  }, [roomName]);

  useEffect(() => {
    savedMessageTexts.current.clear();
    pendingRequests.current.clear();
  }, [roomName]);

  useEffect(() => {
    if (!roomName) return;

    messages.forEach((message) => {
      const text = message.message.trim();
      if (!text) return;
      if (message.from?.isLocal) return;
      if (!message.id) return;

      const lastSavedText = savedMessageTexts.current.get(message.id);
      if (lastSavedText === text) return;

      savedMessageTexts.current.set(message.id, text);

      const request = fetch('/api/memory/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room_name: roomName,
          speaker: 'sarah',
          text,
          external_id: message.id,
          metadata: {
            source: 'frontend_session_messages',
            timestamp: message.timestamp,
          },
        }),
        keepalive: true,
      })
        .then(() => undefined)
        .catch(() => undefined)
        .finally(() => {
          pendingRequests.current.delete(request);
        });

      pendingRequests.current.add(request);
    });
  }, [messages, roomName]);

  useEffect(() => {
    if (isConnected) {
      wasConnected.current = true;
      return;
    }

    if (!wasConnected.current) return;
    wasConnected.current = false;

    const resolvedRoomName = lastRoomName.current;
    if (!resolvedRoomName) return;

    const flushAndEnd = async () => {
      const inflight = [...pendingRequests.current];
      if (inflight.length > 0) {
        await Promise.allSettled(inflight);
      }

      await fetch('/api/memory/session/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room_name: resolvedRoomName }),
        keepalive: true,
      }).catch(() => undefined);
    };

    void flushAndEnd();
  }, [isConnected]);
}
