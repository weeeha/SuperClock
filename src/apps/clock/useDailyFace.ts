import { useEffect, useRef, useState } from 'react';
import type { DailyFaceCurrent } from '../../shared/daily-face/record';

// Today's generated dial for the Daily face. No timer of its own (KIO-3 bans
// setInterval in this folder): the face passes the time from useClockHands,
// and a refetch happens when the quarter-hour bucket changes, which also
// stops while the face is inactive because useClockHands stops ticking.
//
// Fail-safe on the glass: a failed refetch, a 404 or an image that will not
// load never replaces art already shown. `offline` and the art's own date let
// the face say so honestly instead.

export const REFETCH_MS = 15 * 60 * 1000;

export interface DailyArt {
  url: string;
  date: string;
}

export interface DailyFaceState {
  art: DailyArt | null;
  /** The last refetch could not reach the server (network or 5xx). */
  offline: boolean;
  /** Nothing has been asked yet, or the first answer is still on its way. */
  loading: boolean;
}

/** Preload, so a broken image never replaces a good one. */
function preload(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = url;
  });
}

export function useDailyFace(isActive: boolean, now: Date): DailyFaceState {
  const [state, setState] = useState<DailyFaceState>({ art: null, offline: false, loading: true });
  const shownUrl = useRef<string | null>(null);
  const bucket = Math.floor(now.getTime() / REFETCH_MS);

  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/daily-face', { cache: 'no-store' });
        if (res.status === 404) {
          if (!cancelled) setState((s) => ({ ...s, offline: false, loading: false }));
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const cur = (await res.json()) as DailyFaceCurrent;
        if (cur.imageUrl !== shownUrl.current) await preload(cur.imageUrl);
        if (cancelled) return;
        shownUrl.current = cur.imageUrl;
        setState({ art: { url: cur.imageUrl, date: cur.date }, offline: false, loading: false });
      } catch {
        // Keep whatever art is up; only the tell changes.
        if (!cancelled) setState((s) => ({ ...s, offline: true, loading: false }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isActive, bucket]);

  return state;
}

/** The clock's own calendar date, as the archive names days (local time, never UTC). */
export function localIsoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
