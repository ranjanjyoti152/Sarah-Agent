import React from 'react';
import { cn } from '@/lib/shadcn/utils';

export type SarahOrbState = 'idle' | 'listening' | 'speaking' | 'thinking' | 'connecting';

interface SarahOrbProps extends React.ComponentProps<'div'> {
  state?: SarahOrbState;
  size?: 'idle' | 'active';
}

interface SarahOrbStatusChipProps extends React.ComponentProps<'div'> {
  state?: SarahOrbState;
}

export function getOrbLabel(state: SarahOrbState) {
  switch (state) {
    case 'connecting':
      return 'Connecting...';
    case 'listening':
      return 'Listening...';
    case 'speaking':
      return 'Sarah is speaking...';
    case 'thinking':
      return 'Thinking...';
    case 'idle':
    default:
      return 'Ready';
  }
}

export function SarahOrb({ state = 'idle', size = 'idle', className, ...props }: SarahOrbProps) {
  return (
    <div
      aria-label={getOrbLabel(state)}
      className={cn(
        'sarah-orb',
        size === 'active' ? 'sarah-orb-active' : 'sarah-orb-idle',
        `orb-${state}`,
        className
      )}
      role="img"
      {...props}
    >
      <div className="sarah-orb-stage" aria-hidden="true">
        <div className="orb-layer orb-halo-ring" />
        <div className="orb-layer orb-secondary-ring" />
        <div className="orb-layer orb-primary-ring" />
        <div className="orb-layer orb-trail-one" />
        <div className="orb-layer orb-trail-two" />
        <div className="orb-layer orb-inner-sphere" />
        <div className="orb-layer orb-core" />
        <div className="orb-layer orb-ripple orb-ripple-one" />
        <div className="orb-layer orb-ripple orb-ripple-two" />
        <div className="orb-layer orb-dashed-ring" />
      </div>
    </div>
  );
}

export function SarahOrbStatusChip({
  state = 'idle',
  className,
  ...props
}: SarahOrbStatusChipProps) {
  return (
    <div className={cn('sarah-status-chip', className)} {...props}>
      <span className={cn('sarah-status-dot', `sarah-status-dot-${state}`)} />
      <span>{getOrbLabel(state)}</span>
    </div>
  );
}
