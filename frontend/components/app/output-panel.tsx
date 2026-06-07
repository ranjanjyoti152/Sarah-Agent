'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardIcon } from 'lucide-react';
import { PanelShell } from '@/components/app/panel-shell';
import { Button } from '@/components/ui/button';
import type { TaskOutputState } from '@/hooks/use-task-output';

declare global {
  interface Window {
    marked?: { parse: (value: string, options?: Record<string, unknown>) => string };
    hljs?: { highlightElement: (element: Element) => void };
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

export function OutputPanel({ isOpen, content, isStreaming, error, close, copy }: TaskOutputState) {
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
    <PanelShell
      isOpen={isOpen}
      title="Output"
      onClose={close}
      actions={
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
      }
    >
      {error && (
        <div className="mb-4 rounded-[var(--radius-md)] border border-[var(--border)] px-4 py-3 text-sm text-[var(--text-secondary)]">
          {error}
        </div>
      )}
      <div ref={contentRef}>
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
    </PanelShell>
  );
}
