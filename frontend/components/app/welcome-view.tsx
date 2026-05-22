import { MicIcon } from 'lucide-react';
import { SarahOrb } from '@/components/app/sarah-orb';
import { Button } from '@/components/ui/button';

function WelcomeAvatar() {
  return <SarahOrb state="idle" size="idle" />;
}

interface WelcomeViewProps {
  startButtonText: string;
  onStartCall: () => void;
}

export const WelcomeView = ({
  startButtonText,
  onStartCall,
  ref,
}: React.ComponentProps<'div'> & WelcomeViewProps) => {
  return (
    <div ref={ref} className="sarah-panel flex h-full items-center justify-center">
      <section className="flex flex-col items-center justify-center gap-5 text-center">
        <WelcomeAvatar />

        <div className="sarah-status-chip">
          <span className="sarah-status-dot sarah-status-dot-idle" />
          <span>Ready</span>
        </div>

        <p className="max-w-prose text-[15px] leading-7 font-normal text-[var(--text-secondary)]">
          Start a real-time voice conversation with Sarah.
        </p>

        <Button
          size="lg"
          onClick={onStartCall}
          className="inline-flex items-center gap-2 rounded-[var(--radius-xl)] border-0 bg-[var(--accent)] px-7 py-[11px] text-[15px] font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          <MicIcon className="size-[18px]" />
          {startButtonText}
        </Button>
      </section>
    </div>
  );
};
