'use client';

import type { ReactNode } from 'react';
import { XIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Button } from '@/components/ui/button';

interface PanelShellProps {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  /** Optional extra controls rendered in the header (e.g. copy, download). */
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Shared chrome for Sarah's on-demand panels: a dismissible, themed overlay
 * pinned to the right side of the session view. Mirrors the original
 * TaskOutputPanel positioning so the panels feel consistent.
 */
export function PanelShell({ isOpen, title, onClose, actions, children }: PanelShellProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.aside
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: 'linear' }}
          className="absolute top-16 right-4 left-4 z-[66] flex max-h-[64vh] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--bg-secondary)] p-5 min-[1400px]:right-6 min-[1400px]:left-auto min-[1400px]:w-[480px]"
        >
          <header className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-xs font-medium tracking-[0.06em] text-[var(--text-secondary)] uppercase">
              {title}
            </h2>
            <div className="flex items-center gap-2">
              {actions}
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                title="Close panel"
                onClick={onClose}
                className="size-8 rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:bg-transparent hover:text-[var(--text-primary)]"
              >
                <XIcon className="size-3.5" />
              </Button>
            </div>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
