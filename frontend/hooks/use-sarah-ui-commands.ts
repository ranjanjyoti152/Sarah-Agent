'use client';

import { useDataChannel } from '@livekit/components-react';

/** Data-channel topic Sarah's agent uses to drive on-demand UI panels. */
export const SARAH_UI_TOPIC = 'sarah.ui';

export interface ChartPoint {
  label: string;
  value: number;
}

export interface ChartPayload {
  title: string;
  chartType: 'bar' | 'line' | 'area' | 'pie';
  data: ChartPoint[];
}

export type SarahCommand =
  | { type: 'show_notes' }
  | { type: 'show_output' }
  | { type: 'show_chart'; payload: ChartPayload }
  | { type: 'show_memory'; payload?: { query?: string } }
  | { type: 'close_panel'; payload?: { which?: string } };

/**
 * Subscribes to the agent's `sarah.ui` data channel and invokes `onCommand` for
 * each command. Uses the callback form of useDataChannel because the hook only
 * retains the latest message, which would drop bursts of commands.
 */
export function useSarahUiCommands(onCommand: (command: SarahCommand) => void) {
  useDataChannel(SARAH_UI_TOPIC, (message) => {
    try {
      const decoded = new TextDecoder().decode(message.payload);
      const command = JSON.parse(decoded) as SarahCommand;
      if (command && typeof command.type === 'string') {
        onCommand(command);
      }
    } catch {
      // Ignore malformed commands.
    }
  });
}
