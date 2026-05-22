'use client';

import React from 'react';
import { type MotionProps, motion } from 'motion/react';
import { useVoiceAssistant } from '@livekit/components-react';
import { SarahOrb, type SarahOrbState, SarahOrbStatusChip } from '@/components/app/sarah-orb';
import { cn } from '@/lib/shadcn/utils';

interface AudioVisualizerProps extends MotionProps {
  isChatOpen: boolean;
  audioVisualizerType?: 'bar' | 'wave' | 'grid' | 'radial' | 'aura';
  audioVisualizerColor?: `#${string}`;
  audioVisualizerColorShift?: number;
  audioVisualizerWaveLineWidth?: number;
  audioVisualizerGridRowCount?: number;
  audioVisualizerGridColumnCount?: number;
  audioVisualizerRadialBarCount?: number;
  audioVisualizerRadialRadius?: number;
  audioVisualizerBarCount?: number;
  className?: string;
}

function mapVoiceAssistantState(state: string): SarahOrbState {
  if (state === 'speaking') return 'speaking';
  if (state === 'thinking') return 'thinking';
  if (state === 'listening') return 'listening';
  if (state === 'connecting' || state === 'initializing') return 'connecting';
  if (state === 'disconnected') return 'idle';
  return 'listening';
}

export function AudioVisualizer({ className, ...props }: AudioVisualizerProps) {
  const {
    isChatOpen,
    audioVisualizerType,
    audioVisualizerColor,
    audioVisualizerColorShift,
    audioVisualizerWaveLineWidth,
    audioVisualizerGridRowCount,
    audioVisualizerGridColumnCount,
    audioVisualizerRadialBarCount,
    audioVisualizerRadialRadius,
    audioVisualizerBarCount,
    ...motionProps
  } = props;
  void isChatOpen;
  void audioVisualizerType;
  void audioVisualizerColor;
  void audioVisualizerColorShift;
  void audioVisualizerWaveLineWidth;
  void audioVisualizerGridRowCount;
  void audioVisualizerGridColumnCount;
  void audioVisualizerRadialBarCount;
  void audioVisualizerRadialRadius;
  void audioVisualizerBarCount;

  const { state } = useVoiceAssistant();
  const orbState = mapVoiceAssistantState(state);

  return (
    <motion.div className={cn('flex flex-col items-center gap-3', className)} {...motionProps}>
      <SarahOrb state={orbState} size="active" />
      <SarahOrbStatusChip state={orbState} />
    </motion.div>
  );
}
