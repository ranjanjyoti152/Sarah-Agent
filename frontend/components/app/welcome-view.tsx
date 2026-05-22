import { MicIcon } from 'lucide-react';
import { SarahOrb, type SarahOrbState, SarahOrbStatusChip } from '@/components/app/sarah-orb';
import { Button } from '@/components/ui/button';

function WelcomeAvatar({ state }: { state: SarahOrbState }) {
  return <SarahOrb state={state} size="idle" />;
}

interface WelcomeViewProps {
  startButtonText: string;
  onStartCall: () => void;
  state?: Extract<SarahOrbState, 'idle' | 'connecting'>;
}

export const WelcomeView = ({
  startButtonText,
  onStartCall,
  state = 'idle',
  ref,
}: React.ComponentProps<'div'> & WelcomeViewProps) => {
  const isConnecting = state === 'connecting';

  return (
    <div ref={ref} className="sarah-panel flex h-full items-center justify-center">
      <section className="flex flex-col items-center justify-center gap-5 text-center">
        <WelcomeAvatar state={state} />

        <SarahOrbStatusChip state={state} />

        <p className="max-w-prose text-[15px] leading-7 font-normal text-[var(--text-secondary)]">
          {isConnecting
            ? 'Establishing connection...'
            : 'Start a real-time voice conversation with Sarah.'}
        </p>

        {!isConnecting && (
          <Button
            size="lg"
            onClick={onStartCall}
            className="inline-flex items-center gap-2 rounded-[var(--radius-xl)] border-0 bg-[var(--accent)] px-7 py-[11px] text-[15px] font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <MicIcon className="size-[18px]" />
            {startButtonText}
          </Button>
        )}
      </section>
    </div>
  );
};
