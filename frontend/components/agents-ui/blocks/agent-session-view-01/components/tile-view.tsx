import React, { useMemo } from 'react';
import { Track } from 'livekit-client';
import { AnimatePresence, type MotionProps, motion } from 'motion/react';
import {
  type TrackReference,
  VideoTrack,
  useLocalParticipant,
  useRemoteParticipants,
  useVoiceAssistant,
} from '@livekit/components-react';
import { cn } from '@/lib/shadcn/utils';
import { AudioVisualizer } from './audio-visualizer';

const ANIMATION_TRANSITION: MotionProps['transition'] = {
  duration: 0.2,
  ease: 'linear',
};

export function useLocalTrackRef(source: Track.Source) {
  const { localParticipant } = useLocalParticipant();
  const publication = localParticipant.getTrackPublication(source);
  const trackRef = useMemo<TrackReference | undefined>(
    () => (publication ? { source, participant: localParticipant, publication } : undefined),
    [source, publication, localParticipant]
  );
  return trackRef;
}

interface TileLayoutProps {
  chatOpen: boolean;
  audioVisualizerType?: 'bar' | 'wave' | 'grid' | 'radial' | 'aura';
  audioVisualizerColor?: `#${string}`;
  audioVisualizerColorShift?: number;
  audioVisualizerWaveLineWidth?: number;
  audioVisualizerGridRowCount?: number;
  audioVisualizerGridColumnCount?: number;
  audioVisualizerRadialBarCount?: number;
  audioVisualizerRadialRadius?: number;
  audioVisualizerBarCount?: number;
}

export function TileLayout({
  chatOpen,
  audioVisualizerType,
  audioVisualizerColor,
  audioVisualizerColorShift,
  audioVisualizerBarCount,
  audioVisualizerRadialBarCount,
  audioVisualizerRadialRadius,
  audioVisualizerGridRowCount,
  audioVisualizerGridColumnCount,
  audioVisualizerWaveLineWidth,
}: TileLayoutProps) {
  const { videoTrack: agentVideoTrack } = useVoiceAssistant();
  const remoteParticipants = useRemoteParticipants();
  const cameraTrack = useLocalTrackRef(Track.Source.Camera);
  const screenShareTrack = useLocalTrackRef(Track.Source.ScreenShare);

  const remoteCameraTrack = useMemo<TrackReference | undefined>(() => {
    for (const participant of remoteParticipants) {
      const publication = participant.getTrackPublication(Track.Source.Camera);
      if (publication && !publication.isMuted) {
        return { source: Track.Source.Camera, participant, publication };
      }
    }
    return undefined;
  }, [remoteParticipants]);

  const isCameraEnabled = Boolean(cameraTrack && !cameraTrack.publication.isMuted);
  const isScreenShareEnabled = Boolean(screenShareTrack && !screenShareTrack.publication.isMuted);

  // Predictable priority for the main tile: screen share > remote camera > agent
  // video > the user's own camera. The orb (no primary) only shows when nothing is
  // being shared.
  let primaryVideoTrack: TrackReference | undefined;
  let primaryKey: string;
  if (isScreenShareEnabled) {
    primaryVideoTrack = screenShareTrack;
    primaryKey = 'screen-share';
  } else if (remoteCameraTrack) {
    primaryVideoTrack = remoteCameraTrack;
    primaryKey = 'remote-video';
  } else if (agentVideoTrack) {
    primaryVideoTrack = agentVideoTrack;
    primaryKey = 'agent-video';
  } else if (isCameraEnabled) {
    primaryVideoTrack = cameraTrack;
    primaryKey = 'self-camera';
  } else {
    primaryVideoTrack = undefined;
    primaryKey = 'agent';
  }

  // The local camera is a corner preview only when it isn't already the main tile.
  const showCameraPip = isCameraEnabled && primaryKey !== 'self-camera';
  const animationDelay = chatOpen ? 0 : 0.15;
  const primaryWidth = primaryVideoTrack?.publication.dimensions?.width ?? 0;
  const primaryHeight = primaryVideoTrack?.publication.dimensions?.height ?? 0;

  return (
    <div className="absolute inset-x-0 top-5 bottom-28 z-50 md:top-7 md:bottom-32">
      <div className="relative mx-auto flex h-full max-w-4xl items-center justify-center px-4 md:px-8">
        <AnimatePresence mode="popLayout">
          {primaryVideoTrack ? (
            <motion.div
              key={primaryKey}
              layoutId={primaryKey}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                ...ANIMATION_TRANSITION,
                delay: animationDelay,
              }}
              className="relative flex aspect-video w-full max-w-3xl items-center justify-center overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--bg-tertiary)]"
            >
              {isScreenShareEnabled && (
                <div className="sarah-status-chip absolute top-3 left-3 z-10 bg-[#2a1515] text-[#ff8a8a]">
                  <span className="size-1.5 rounded-full bg-[#ef4444]" />
                  <span>Sharing screen</span>
                </div>
              )}
              <VideoTrack
                trackRef={primaryVideoTrack}
                width={primaryWidth}
                height={primaryHeight}
                className={cn(
                  'h-full w-full',
                  // Screen shares keep their aspect; camera fills the frame.
                  isScreenShareEnabled ? 'object-contain' : 'object-cover'
                )}
              />
            </motion.div>
          ) : (
            <motion.div
              key="agent"
              layoutId="agent"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                ...ANIMATION_TRANSITION,
                delay: animationDelay,
              }}
              className="flex h-[132px] w-[180px] items-center justify-center"
            >
              <AudioVisualizer
                key="audio-visualizer"
                initial={{ scale: 1 }}
                animate={{ scale: 1 }}
                transition={{
                  ...ANIMATION_TRANSITION,
                  delay: animationDelay,
                }}
                audioVisualizerType={audioVisualizerType}
                audioVisualizerColor={audioVisualizerColor}
                audioVisualizerColorShift={audioVisualizerColorShift}
                audioVisualizerBarCount={audioVisualizerBarCount}
                audioVisualizerRadialBarCount={audioVisualizerRadialBarCount}
                audioVisualizerRadialRadius={audioVisualizerRadialRadius}
                audioVisualizerGridRowCount={audioVisualizerGridRowCount}
                audioVisualizerGridColumnCount={audioVisualizerGridColumnCount}
                audioVisualizerWaveLineWidth={audioVisualizerWaveLineWidth}
                isChatOpen={chatOpen}
                className="h-full w-full"
                style={{ color: audioVisualizerColor }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showCameraPip && cameraTrack && (
            <motion.div
              key="camera-preview"
              layout="position"
              layoutId="camera-preview"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                ...ANIMATION_TRANSITION,
                delay: animationDelay,
              }}
              className="absolute right-4 bottom-4 aspect-video w-[160px] overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--bg-tertiary)] shadow-lg md:right-8"
            >
              <VideoTrack
                trackRef={cameraTrack}
                width={cameraTrack.publication.dimensions?.width ?? 0}
                height={cameraTrack.publication.dimensions?.height ?? 0}
                className="h-full w-full object-cover"
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
