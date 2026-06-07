'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PanelShell } from '@/components/app/panel-shell';

interface MemoryState {
  open: boolean;
  query: string;
}

interface ProfileFact {
  key: string;
  value: string;
}

interface EpisodicMemory {
  date: string;
  topic: string;
  summary: string;
  emotional_tone: string;
}

interface MemorySnapshot {
  profile: ProfileFact[];
  episodic: EpisodicMemory[];
  session_summary: string;
}

interface MemoryPanelProps {
  state: MemoryState | null;
  roomName?: string;
  onClose: () => void;
}

function titleCase(key: string) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Visual memory browser: shows Sarah's stored profile facts and past sessions. */
export function MemoryPanel({ state, roomName, onClose }: MemoryPanelProps) {
  const [snapshot, setSnapshot] = useState<MemorySnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const query = state?.query ?? '';
  const isOpen = state?.open ?? false;

  const load = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query) params.set('query', query);
      if (roomName) params.set('room_name', roomName);
      const response = await fetch(`/api/memory/browse?${params.toString()}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Could not load memory.');
      setSnapshot(payload as MemorySnapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load memory.');
    } finally {
      setIsLoading(false);
    }
  }, [query, roomName]);

  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  const hasMemories = (snapshot?.profile.length ?? 0) > 0 || (snapshot?.episodic.length ?? 0) > 0;

  return (
    <PanelShell isOpen={isOpen} title="Memory" onClose={onClose}>
      {isLoading && (
        <div className="flex items-center gap-2 px-1 py-8 text-sm text-[var(--text-tertiary)]">
          <Loader2 className="size-4 animate-spin" />
          Recalling…
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-[var(--radius-md)] border border-[var(--border)] px-4 py-3 text-sm text-[var(--text-secondary)]">
          {error}
        </div>
      )}

      {!isLoading && !error && !hasMemories && (
        <p className="px-1 py-8 text-center text-sm text-[var(--text-tertiary)]">
          Nothing stored yet. As you talk, Sarah will remember the things that matter.
        </p>
      )}

      {!isLoading && hasMemories && snapshot && (
        <div className="space-y-6">
          {snapshot.profile.length > 0 && (
            <section>
              <h3 className="mb-2 text-[11px] font-medium tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                What I know about you
              </h3>
              <ul className="space-y-1.5">
                {snapshot.profile.map((fact) => (
                  <li
                    key={fact.key}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 text-[13px] text-[var(--text-primary)]"
                  >
                    <span className="text-[var(--text-tertiary)]">{titleCase(fact.key)}: </span>
                    {fact.value}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {snapshot.episodic.length > 0 && (
            <section>
              <h3 className="mb-2 text-[11px] font-medium tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Past sessions
              </h3>
              <ul className="space-y-2">
                {snapshot.episodic.map((memory, index) => (
                  <li
                    key={`${memory.date}-${index}`}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-primary)] p-3"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-[var(--text-primary)]">
                        {memory.topic}
                      </span>
                      <span className="text-[11px] text-[var(--text-tertiary)]">{memory.date}</span>
                    </div>
                    <p className="text-[13px] leading-[1.6] text-[var(--text-secondary)]">
                      {memory.summary}
                    </p>
                    <span className="mt-1.5 inline-block rounded-full border border-[var(--border)] px-2 py-0.5 text-[10px] tracking-wide text-[var(--text-tertiary)] uppercase">
                      {memory.emotional_tone}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </PanelShell>
  );
}
