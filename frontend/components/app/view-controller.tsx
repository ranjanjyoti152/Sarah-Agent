'use client';

import { useTheme } from 'next-themes';
import { ConnectionState } from 'livekit-client';
import { AnimatePresence, motion } from 'motion/react';
import { useConnectionState, useSessionContext } from '@livekit/components-react';
import type { AppConfig } from '@/app-config';
import { AgentSessionView_01 } from '@/components/agents-ui/blocks/agent-session-view-01';
import { ThemeToggle } from '@/components/app/theme-toggle';
import { WelcomeView } from '@/components/app/welcome-view';

const MotionWelcomeView = motion.create(WelcomeView);
const MotionSessionView = motion.create(AgentSessionView_01);

const VIEW_MOTION_PROPS = {
  variants: {
    visible: {
      opacity: 1,
    },
    hidden: {
      opacity: 0,
    },
  },
  initial: 'hidden',
  animate: 'visible',
  exit: 'hidden',
  transition: {
    duration: 0.5,
    ease: 'linear',
  },
};

interface ViewControllerProps {
  appConfig: AppConfig;
}

export function ViewController({ appConfig }: ViewControllerProps) {
  const session = useSessionContext();
  const connectionState = useConnectionState(session.room);
  const { resolvedTheme } = useTheme();
  const isConnected = connectionState === ConnectionState.Connected;
  const isConnecting =
    connectionState === ConnectionState.Connecting ||
    connectionState === ConnectionState.Reconnecting ||
    connectionState === ConnectionState.SignalReconnecting;
  const statusText = isConnected ? 'Connected' : isConnecting ? 'Connecting...' : 'Ready';

  return (
    <div className="flex h-full flex-col bg-[var(--bg-primary)]">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--bg-primary)] px-5">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-[var(--text-primary)]">Sarah</span>
          <span className="text-xs text-[var(--text-secondary)]">{statusText}</span>
        </div>
        <ThemeToggle />
      </header>

      <div className="min-h-0 flex-1">
        <AnimatePresence mode="wait">
          {/* Welcome view */}
          {!isConnected && (
            <MotionWelcomeView
              key="welcome"
              {...VIEW_MOTION_PROPS}
              state={isConnecting ? 'connecting' : 'idle'}
              startButtonText={appConfig.startButtonText}
              onStartCall={session.start}
            />
          )}
          {/* Session view */}
          {isConnected && (
            <MotionSessionView
              key="session-view"
              {...VIEW_MOTION_PROPS}
              supportsChatInput={appConfig.supportsChatInput}
              supportsVideoInput={appConfig.supportsVideoInput}
              supportsScreenShare={appConfig.supportsScreenShare}
              isPreConnectBufferEnabled={appConfig.isPreConnectBufferEnabled}
              audioVisualizerType={appConfig.audioVisualizerType}
              audioVisualizerColor={
                resolvedTheme === 'dark'
                  ? appConfig.audioVisualizerColorDark
                  : appConfig.audioVisualizerColor
              }
              audioVisualizerColorShift={appConfig.audioVisualizerColorShift}
              audioVisualizerBarCount={appConfig.audioVisualizerBarCount}
              audioVisualizerGridRowCount={appConfig.audioVisualizerGridRowCount}
              audioVisualizerGridColumnCount={appConfig.audioVisualizerGridColumnCount}
              audioVisualizerRadialBarCount={appConfig.audioVisualizerRadialBarCount}
              audioVisualizerRadialRadius={appConfig.audioVisualizerRadialRadius}
              audioVisualizerWaveLineWidth={appConfig.audioVisualizerWaveLineWidth}
              className="sarah-active-screen h-full"
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
