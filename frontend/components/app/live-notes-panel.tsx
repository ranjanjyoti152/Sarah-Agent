'use client';

import { Clipboard, Download, Loader2, RefreshCcw } from 'lucide-react';
import type { ReceivedMessage } from '@livekit/components-react';
import { Button } from '@/components/ui/button';
import { useLiveNotes } from '@/hooks/use-live-notes';

interface LiveNotesPanelProps {
  messages: ReceivedMessage[];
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

export function LiveNotesPanel({ messages }: LiveNotesPanelProps) {
  const { notes, hasNotes, isGenerating, error, copyNotes, downloadNotes, generateNotes } =
    useLiveNotes(messages);

  return (
    <aside className="sarah-panel flex min-h-[40svh] flex-col border-t border-[var(--border)] bg-[var(--bg-primary)] p-5 lg:h-full lg:border-t-0 lg:border-l">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[13px] font-medium text-[var(--text-secondary)]">
            {isGenerating && (
              <span className="size-1.5 animate-[pulse_1.5s_ease-in-out_infinite] rounded-full bg-[#22c55e]" />
            )}
            <span>Live notes</span>
          </div>
          <h2 className="text-[18px] leading-7 font-medium text-[var(--text-primary)]">
            Conversation Notepad
          </h2>
        </div>

        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          title="Refresh notes"
          onClick={generateNotes}
          disabled={isGenerating || messages.length === 0}
          className="size-8 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
        >
          {isGenerating ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <RefreshCcw className="size-3.5" />
          )}
        </Button>
      </header>

      {error && (
        <div className="mb-4 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent px-4 py-3 text-sm text-[var(--text-secondary)]">
          {error}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-[var(--border)] pt-5">
        {!hasNotes ? (
          <div className="px-5 py-10 text-center text-sm text-[var(--text-tertiary)]">
            Notes will appear as your conversation grows...
          </div>
        ) : (
          <div className="space-y-5">
            <section className="sarah-note-section">
              <h3 className="mb-2 border-b border-[var(--border)] pb-1.5 text-[11px] leading-5 font-medium tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Key points
              </h3>
              <div className="font-mono text-[13px] leading-[1.7] whitespace-pre-wrap text-[var(--text-primary)]">
                <NotesList items={notes.keyPoints} />
              </div>
            </section>

            <section className="sarah-note-section">
              <h3 className="mb-2 border-b border-[var(--border)] pb-1.5 text-[11px] leading-5 font-medium tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Action items
              </h3>
              <div className="font-mono text-[13px] leading-[1.7] whitespace-pre-wrap text-[var(--text-primary)]">
                <NotesList items={notes.actionItems} />
              </div>
            </section>

            <section className="sarah-note-section">
              <h3 className="mb-2 border-b border-[var(--border)] pb-1.5 text-[11px] leading-5 font-medium tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Questions asked
              </h3>
              <div className="font-mono text-[13px] leading-[1.7] whitespace-pre-wrap text-[var(--text-primary)]">
                <NotesList items={notes.questionsAsked} />
              </div>
            </section>

            <section className="sarah-note-section">
              <h3 className="mb-2 border-b border-[var(--border)] pb-1.5 text-[11px] leading-5 font-medium tracking-[0.06em] text-[var(--text-tertiary)] uppercase">
                Summary
              </h3>
              <p className="font-mono text-[13px] leading-[1.7] text-[var(--text-primary)]">
                {notes.summary || 'None yet.'}
              </p>
            </section>
          </div>
        )}
      </div>

      <footer className="mt-auto flex gap-2 border-t border-[var(--border)] pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={copyNotes}
          disabled={!hasNotes}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent px-3.5 py-1.5 text-[13px] font-normal text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-transparent hover:text-[var(--text-primary)]"
        >
          <Clipboard className="size-3.5" />
          Copy notes
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={downloadNotes}
          disabled={!hasNotes}
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent px-3.5 py-1.5 text-[13px] font-normal text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-transparent hover:text-[var(--text-primary)]"
        >
          <Download className="size-3.5" />
          Download .txt
        </Button>
      </footer>
    </aside>
  );
}
