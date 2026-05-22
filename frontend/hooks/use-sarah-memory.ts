'use client';

import { useEffect, useRef } from 'react';
import type { ReceivedMessage } from '@livekit/components-react';

interface UseSarahMemoryOptions {
  messages: ReceivedMessage[];
  roomName?: string;
  isConnected: boolean;
}

export function useSarahMemory({ messages, roomName, isConnected }: UseSarahMemoryOptions) {
  const savedMessageIds = useRef(new Set<string>());
  const wasConnected = useRef(false);
  const lastRoomName = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (roomName) lastRoomName.current = roomName;
  }, [roomName]);

  useEffect(() => {
    if (!roomName) return;

    messages.forEach((message) => {
      if (!message.message.trim()) return;
      if (message.from?.isLocal) return;
      if (savedMessageIds.current.has(message.id)) return;

      savedMessageIds.current.add(message.id);
      fetch('/api/memory/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          room_name: roomName,
          speaker: 'sarah',
          text: message.message,
          external_id: message.id,
          metadata: {
            source: 'frontend_session_messages',
            timestamp: message.timestamp,
          },
        }),
      }).catch(() => undefined);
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

    fetch('/api/memory/session/end', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room_name: resolvedRoomName }),
    }).catch(() => undefined);
  }, [isConnected]);
}
