'use client';

import * as React from 'react';
import { useTheme } from 'next-themes';
import { MoonIcon, SunIcon } from '@phosphor-icons/react';
import { cn } from '@/lib/shadcn/utils';

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === 'dark';
  const ariaLabel = mounted ? (isDark ? 'Use light mode' : 'Use dark mode') : 'Toggle theme';

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={() => {
        if (!mounted) return;
        setTheme(isDark ? 'light' : 'dark');
      }}
      className={cn(
        'flex size-8 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]',
        className
      )}
    >
      {mounted ? (
        isDark ? (
          <SunIcon size={16} weight="regular" />
        ) : (
          <MoonIcon size={16} weight="regular" />
        )
      ) : (
        <MoonIcon size={16} weight="regular" />
      )}
    </button>
  );
}
