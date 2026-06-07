'use client';

import { useCallback, useRef, useState } from 'react';
import { BrainIcon, FileCodeIcon, FileTextIcon } from 'lucide-react';
import type { ReceivedMessage } from '@livekit/components-react';
import { ChartPanel } from '@/components/app/chart-panel';
import { NotesPanel } from '@/components/app/live-notes-panel';
import { MemoryPanel } from '@/components/app/memory-panel';
import { OutputPanel } from '@/components/app/output-panel';
import { Button } from '@/components/ui/button';
import { useLiveNotes } from '@/hooks/use-live-notes';
import {
  type ChartPayload,
  type SarahCommand,
  useSarahUiCommands,
} from '@/hooks/use-sarah-ui-commands';
import { useTaskOutput } from '@/hooks/use-task-output';

interface PanelManagerProps {
  messages: ReceivedMessage[];
  roomName?: string;
}

interface MemoryPanelState {
  open: boolean;
  query: string;
}

/**
 * Owns every on-demand panel. Panels never auto-open — they appear only when
 * Sarah calls a tool (over the sarah.ui data channel) or the user taps the
 * manual toolbar, and each is independently dismissible.
 */
export function PanelManager({ messages, roomName }: PanelManagerProps) {
  const notes = useLiveNotes(messages);
  const output = useTaskOutput(messages);

  const [notesOpen, setNotesOpen] = useState(false);
  const [chart, setChart] = useState<ChartPayload | null>(null);
  const [memory, setMemory] = useState<MemoryPanelState | null>(null);

  const openNotes = useCallback(() => {
    setNotesOpen(true);
    notes.generateNotes();
  }, [notes]);

  const handleCommand = useCallback(
    (command: SarahCommand) => {
      switch (command.type) {
        case 'show_notes':
          openNotes();
          break;
        case 'show_output':
          output.open();
          break;
        case 'show_chart':
          setChart(command.payload);
          break;
        case 'show_memory':
          setMemory({ open: true, query: command.payload?.query ?? '' });
          break;
        case 'close_panel': {
          const which = command.payload?.which ?? 'all';
          if (which === 'all' || which === 'notes') setNotesOpen(false);
          if (which === 'all' || which === 'output') output.close();
          if (which === 'all' || which === 'chart') setChart(null);
          if (which === 'all' || which === 'memory') setMemory(null);
          break;
        }
      }
    },
    [openNotes, output]
  );

  // Keep a stable callback for the data channel while always invoking the latest handler.
  const handlerRef = useRef(handleCommand);
  handlerRef.current = handleCommand;
  useSarahUiCommands(useCallback((command) => handlerRef.current(command), []));

  return (
    <>
      <div className="pointer-events-auto absolute top-3 left-4 z-[64] flex items-center gap-1.5">
        <ToolbarButton title="Notes" active={notesOpen} onClick={openNotes}>
          <FileTextIcon className="size-3.5" />
        </ToolbarButton>
        <ToolbarButton title="Output" active={output.isOpen} onClick={output.open}>
          <FileCodeIcon className="size-3.5" />
        </ToolbarButton>
        <ToolbarButton
          title="Memory"
          active={memory?.open ?? false}
          onClick={() => setMemory({ open: true, query: '' })}
        >
          <BrainIcon className="size-3.5" />
        </ToolbarButton>
      </div>

      <NotesPanel
        isOpen={notesOpen}
        notes={notes.notes}
        hasNotes={notes.hasNotes}
        isGenerating={notes.isGenerating}
        error={notes.error}
        onRefresh={notes.generateNotes}
        onCopy={notes.copyNotes}
        onDownload={notes.downloadNotes}
        onClose={() => setNotesOpen(false)}
      />
      <OutputPanel {...output} />
      <ChartPanel chart={chart} onClose={() => setChart(null)} />
      <MemoryPanel state={memory} roomName={roomName} onClose={() => setMemory(null)} />
    </>
  );
}

function ToolbarButton({
  title,
  active,
  onClick,
  children,
}: {
  title: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="icon-sm"
      variant="outline"
      title={title}
      onClick={onClick}
      className={`size-8 rounded-[var(--radius-md)] border bg-[var(--bg-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] ${
        active
          ? 'border-[var(--accent)] text-[var(--text-primary)]'
          : 'border-[var(--border)] text-[var(--text-secondary)]'
      }`}
    >
      {children}
    </Button>
  );
}
