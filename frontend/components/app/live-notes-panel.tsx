'use client';

import { Clipboard, Download, Loader2, RefreshCcw } from 'lucide-react';
import { PanelShell } from '@/components/app/panel-shell';
import { Button } from '@/components/ui/button';
import type { LiveNotes } from '@/hooks/use-live-notes';

interface NotesPanelProps {
  isOpen: boolean;
  notes: LiveNotes;
  hasNotes: boolean;
  isGenerating: boolean;
  error: string;
  onRefresh: () => void;
  onCopy: () => void;
  onDownload: () => void;
  onClose: () => void;
}

function NotesList({ items }: { items: string[] }) {
  if (items.length === 0) {
    return <p>None yet.</p>;
  }
  return (
    <ul className="space-y-1">
      {items.map((item, index) => (
        <li key={`${item}-${index}`}>- {item}</li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="sarah-note-section">
      <h3 className="mb-2 border-b border-[var(--border)] pb-1.5 text-[11px] leading-5 font-medium tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
        {title}
      </h3>
      <div className="font-mono text-[13px] leading-[1.7] whitespace-pre-wrap text-[var(--text-primary)]">
        {children}
      </div>
    </section>
  );
}

/**
 * Presentational notes panel. State/generation is owned by PanelManager via
 * useLiveNotes so the panel can be opened on demand by Sarah's tool.
 */
export function NotesPanel({
  isOpen,
  notes,
  hasNotes,
  isGenerating,
  error,
  onRefresh,
  onCopy,
  onDownload,
  onClose,
}: NotesPanelProps) {
  return (
    <PanelShell
      isOpen={isOpen}
      title="Conversation Notes"
      onClose={onClose}
      actions={
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          title="Refresh notes"
          onClick={onRefresh}
          disabled={isGenerating}
          className="size-8 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
        >
          {isGenerating ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <RefreshCcw className="size-3.5" />
          )}
        </Button>
      }
    >
      {error && (
        <div className="mb-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent px-4 py-3 text-sm text-[var(--text-secondary)]">
          {error}
        </div>
      )}

      {!hasNotes ? (
        <div className="px-5 py-10 text-center text-sm text-[var(--text-tertiary)]">
          {isGenerating ? 'Writing notes…' : 'No notes yet for this session.'}
        </div>
      ) : (
        <div className="space-y-5">
          <Section title="Key points">
            <NotesList items={notes.keyPoints} />
          </Section>
          <Section title="Action items">
            <NotesList items={notes.actionItems} />
          </Section>
          <Section title="Questions asked">
            <NotesList items={notes.questionsAsked} />
          </Section>
          <Section title="Summary">
            <p>{notes.summary || 'None yet.'}</p>
          </Section>
        </div>
      )}

      <footer className="mt-5 flex gap-2 border-t border-[var(--border)] pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onCopy}
          disabled={!hasNotes}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent px-3.5 py-1.5 text-[13px] font-normal text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-transparent hover:text-[var(--text-primary)]"
        >
          <Clipboard className="size-3.5" />
          Copy
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onDownload}
          disabled={!hasNotes}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent px-3.5 py-1.5 text-[13px] font-normal text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-transparent hover:text-[var(--text-primary)]"
        >
          <Download className="size-3.5" />
          Download
        </Button>
      </footer>
    </PanelShell>
  );
}
