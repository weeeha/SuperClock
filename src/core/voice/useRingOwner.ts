// An app that draws the voice ring itself claims it here, so the voice layer
// does not draw a second one; the layer draws it everywhere else, so the mic is
// never live without a ring. One slot with useHomeHold's guarded release:
// SwipeContainer's popLayout keeps the exiting app mounted after the next one
// claims, so an app only releases a claim it still owns.
import { useEffect } from 'react';
import { useVoice } from './voice-store';

export function useRingOwner(owner: string, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    useVoice.getState().setRingOwner(owner);
    return () => {
      if (useVoice.getState().ringOwner === owner) useVoice.getState().setRingOwner(null);
    };
  }, [owner, active]);
}
