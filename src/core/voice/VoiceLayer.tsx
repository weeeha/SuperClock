import { Mic } from 'lucide-react';
import { useNavigation } from '../navigation';
import { useHomeHold } from '../hooks/useHomeHold';
import { getVoiceRing } from './ring';
import { micStateFor, useVoice } from './voice-store';
import { VOICE_TELLS } from './tells';

// Mounted once in App.tsx, above the apps and below the alert layer. While a
// voice session is live it draws the ring on every screen (the mic is never
// live without it), holds the home screen, and in hold activation draws the
// one control it has. With voice off and nothing to tell it renders nothing.

export default function VoiceLayer({ store = useVoice }: { store?: typeof useVoice }) {
  const status = store((s) => s.status);
  const error = store((s) => s.error);
  const activation = store((s) => s.activation);
  const setHolding = store((s) => s.setHolding);
  const activeAppId = useNavigation((s) => s.activeAppId);
  const live = status !== 'off';
  useHomeHold('voice', live);

  if (!live && error === null) return null;
  const Ring = getVoiceRing();
  // The Agents app draws its own ring around the portrait it is talking to.
  const showRing = live && Ring !== null && activeAppId !== 'agents';

  return (
    <div className="fixed inset-0 z-[9200]" style={{ pointerEvents: 'none' }}>
      {showRing && <Ring state={micStateFor(status)} />}
      {error !== null && (
        <div
          role="status"
          className="absolute bottom-[15%] left-1/2 w-max max-w-[64%] -translate-x-1/2 rounded-full bg-[hsl(var(--surface-popover))] px-[3vmin] py-[1.4vmin] text-center text-[2.4vmin] leading-snug text-[hsl(var(--ink))]"
        >
          {VOICE_TELLS[error]}
        </div>
      )}
      {live && activation === 'hold' && (
        <button
          type="button"
          aria-label="Hold to talk"
          className="absolute bottom-[27%] left-1/2 flex h-[15vmin] w-[15vmin] -translate-x-1/2 items-center justify-center rounded-full bg-[hsl(var(--brand))] text-[hsl(var(--brand-ink))] active:opacity-80"
          style={{ pointerEvents: 'auto', touchAction: 'none' }}
          onPointerDown={() => setHolding(true)}
          onPointerUp={() => setHolding(false)}
          onPointerCancel={() => setHolding(false)}
          onPointerLeave={() => setHolding(false)}
        >
          <Mic size={48} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
