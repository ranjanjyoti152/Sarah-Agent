'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ConnectionState } from 'livekit-client';
import { AnimatePresence, type MotionProps, motion } from 'motion/react';
import {
  useAgent,
  useConnectionState,
  useSessionContext,
  useSessionMessages,
} from '@livekit/components-react';
import { AgentChatTranscript } from '@/components/agents-ui/agent-chat-transcript';
import {
  AgentControlBar,
  type AgentControlBarControls,
} from '@/components/agents-ui/agent-control-bar';
import { PanelManager } from '@/components/app/panel-manager';
import { useSarahMemory } from '@/hooks/use-sarah-memory';
import { cn } from '@/lib/shadcn/utils';
import { TileLayout } from './tile-view';

const MotionMessage = motion.p;

const BOTTOM_VIEW_MOTION_PROPS: MotionProps = {
  variants: {
    visible: { opacity: 1 },
    hidden: { opacity: 0 },
  },
  initial: 'hidden',
  animate: 'visible',
  exit: 'hidden',
  transition: {
    duration: 0.25,
    delay: 0.2,
    ease: 'linear',
  },
};

const CHAT_MOTION_PROPS: MotionProps = {
  variants: {
    hidden: {
      opacity: 0,
      transition: { ease: 'linear', duration: 0.2 },
    },
    visible: {
      opacity: 1,
      transition: { delay: 0.1, ease: 'linear', duration: 0.2 },
    },
  },
  initial: 'hidden',
  animate: 'visible',
  exit: 'hidden',
};

const SHIMMER_MOTION_PROPS: MotionProps = {
  variants: {
    visible: {
      opacity: 1,
      transition: { ease: 'linear', duration: 0.2, delay: 0.4 },
    },
    hidden: {
      opacity: 0,
      transition: { ease: 'linear', duration: 0.2, delay: 0 },
    },
  },
  initial: 'hidden',
  animate: 'visible',
  exit: 'hidden',
};

interface FadeProps {
  top?: boolean;
  bottom?: boolean;
  className?: string;
}

export function Fade({ top = false, bottom = false, className }: FadeProps) {
  return (
    <div
      className={cn(
        'pointer-events-none h-4 bg-transparent',
        top && 'bg-transparent',
        bottom && 'bg-transparent',
        className
      )}
    />
  );
}

export interface AgentSessionView_01Props {
  /**
   * Message shown above the controls before the first chat message is sent.
   *
   * @default 'Agent is listening, ask it a question'
   */
  preConnectMessage?: string;
  /**
   * Enables or disables the chat toggle and transcript input controls.
   *
   * @default true
   */
  supportsChatInput?: boolean;
  /**
   * Enables or disables camera controls in the bottom control bar.
   *
   * @default true
   */
  supportsVideoInput?: boolean;
  /**
   * Enables or disables screen sharing controls in the bottom control bar.
   *
   * @default true
   */
  supportsScreenShare?: boolean;
  /**
   * Shows a pre-connect buffer state with a shimmer message before messages appear.
   *
   * @default true
   */
  isPreConnectBufferEnabled?: boolean;

  /** Selects the visualizer style rendered in the main tile area. */
  audioVisualizerType?: 'bar' | 'wave' | 'grid' | 'radial' | 'aura';
  /** Primary hex color used by supported audio visualizer variants. */
  audioVisualizerColor?: `#${string}`;
  /** Hue shift intensity used by certain visualizers. */
  audioVisualizerColorShift?: number;
  /** Number of bars to render when `audioVisualizerType` is `bar`. */
  audioVisualizerBarCount?: number;
  /** Number of rows in the visualizer when `audioVisualizerType` is `grid`. */
  audioVisualizerGridRowCount?: number;
  /** Number of columns in the visualizer when `audioVisualizerType` is `grid`. */
  audioVisualizerGridColumnCount?: number;
  /** Number of radial bars when `audioVisualizerType` is `radial`. */
  audioVisualizerRadialBarCount?: number;
  /** Base radius of the radial visualizer when `audioVisualizerType` is `radial`. */
  audioVisualizerRadialRadius?: number;
  /** Stroke width of the wave path when `audioVisualizerType` is `wave`. */
  audioVisualizerWaveLineWidth?: number;
  /** Optional class name merged onto the outer `<section>` container. */
  className?: string;
}

export function AgentSessionView_01({
  preConnectMessage = 'Sarah is listening...',
  supportsChatInput = true,
  supportsVideoInput = true,
  supportsScreenShare = true,
  isPreConnectBufferEnabled = true,

  audioVisualizerType,
  audioVisualizerColor,
  audioVisualizerColorShift,
  audioVisualizerBarCount,
  audioVisualizerGridRowCount,
  audioVisualizerGridColumnCount,
  audioVisualizerRadialBarCount,
  audioVisualizerRadialRadius,
  audioVisualizerWaveLineWidth,
  ref,
  className,
  ...props
}: React.ComponentProps<'section'> & AgentSessionView_01Props) {
  const session = useSessionContext();
  const { messages } = useSessionMessages(session);
  const [chatOpen, setChatOpen] = useState(true);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const { state: agentState } = useAgent();
  const connectionState = useConnectionState(session.room);
  const isRoomConnected = connectionState === ConnectionState.Connected;
  useSarahMemory({
    messages,
    roomName: session.room.name,
    isConnected: isRoomConnected,
  });

  const controls: AgentControlBarControls = {
    leave: true,
    microphone: true,
    chat: supportsChatInput,
    camera: supportsVideoInput,
    screenShare: supportsScreenShare,
  };
  const turnCount = messages.filter((message) => message.message.trim().length > 0).length;

  useEffect(() => {
    const lastMessage = messages.at(-1);
    const lastMessageIsLocal = lastMessage?.from?.isLocal === true;

    if (scrollAreaRef.current && lastMessageIsLocal) {
      scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight;
    }
  }, [messages]);

  return (
    <section
      ref={ref}
      className={cn(
        'sarah-panel relative z-10 h-full w-full overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)]',
        className
      )}
      {...props}
    >
      <div className="relative h-full min-h-0 overflow-hidden bg-[var(--bg-primary)]">
        <Fade top className="absolute inset-x-4 top-0 z-10 h-4" />
        <div className="sarah-status-chip pointer-events-none absolute top-3 right-4 z-[70]">
          <span>{turnCount} turns</span>
        </div>

        <div className="absolute top-0 bottom-[112px] flex w-full flex-col md:bottom-[132px]">
          <AnimatePresence>
            {chatOpen && (
              <motion.div
                {...CHAT_MOTION_PROPS}
                className="flex h-full w-full flex-col transition-opacity duration-150 ease-linear"
              >
                <AgentChatTranscript
                  agentState={agentState}
                  messages={messages}
                  className="mx-auto w-full max-w-3xl bg-transparent [&>div>div]:gap-5 [&>div>div]:px-5 [&>div>div]:pt-32 md:[&>div>div]:px-5"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <PanelManager messages={messages} roomName={session.room.name} />

        <TileLayout
          chatOpen={chatOpen}
          audioVisualizerType={audioVisualizerType}
          audioVisualizerColor={audioVisualizerColor}
          audioVisualizerColorShift={audioVisualizerColorShift}
          audioVisualizerBarCount={audioVisualizerBarCount}
          audioVisualizerRadialBarCount={audioVisualizerRadialBarCount}
          audioVisualizerRadialRadius={audioVisualizerRadialRadius}
          audioVisualizerGridRowCount={audioVisualizerGridRowCount}
          audioVisualizerGridColumnCount={audioVisualizerGridColumnCount}
          audioVisualizerWaveLineWidth={audioVisualizerWaveLineWidth}
        />

        <motion.div
          {...BOTTOM_VIEW_MOTION_PROPS}
          className="absolute inset-x-3 bottom-0 z-50 md:inset-x-12"
        >
          {isPreConnectBufferEnabled && (
            <AnimatePresence>
              {messages.length === 0 && (
                <MotionMessage
                  key="pre-connect-message"
                  aria-hidden={messages.length > 0}
                  {...SHIMMER_MOTION_PROPS}
                  className="pointer-events-none mx-auto block w-full max-w-2xl pb-4 text-center text-[13px] font-normal text-[var(--text-tertiary)]"
                >
                  {preConnectMessage}
                </MotionMessage>
              )}
            </AnimatePresence>
          )}
          <div className="relative mx-auto max-w-2xl bg-transparent pb-4 md:pb-8">
            <Fade bottom className="absolute inset-x-0 top-0 h-4 -translate-y-full" />
            <AgentControlBar
              variant="livekit"
              controls={controls}
              isChatOpen={chatOpen}
              isConnected={isRoomConnected}
              onDisconnect={session.end}
              onIsChatOpenChange={setChatOpen}
            />
          </div>
        </motion.div>
      </div>
    </section>
  );
}
