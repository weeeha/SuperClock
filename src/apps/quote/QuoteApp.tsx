import { useEffect, useMemo, useRef, useState } from 'react';
import '@fontsource/fraunces/latin-400-italic.css';
import type { AppProps } from '../../core/types';
import { useNavigation } from '../../core/navigation';
import { REFETCH_MS, useDailyFace } from '../clock/useDailyFace';
import { quoteAppSchema } from '../../shared/schemas/app.quote';
import type { QuoteAppConfig } from '../../shared/schemas/app.quote';
import { quotes } from './quotes';
import { quoteFontVmin } from './quote-fit';

/** Deterministic index for the current calendar day (and hour, when hourly). */
function scheduledIndex(rotation: QuoteAppConfig['rotation'], now = new Date()): number {
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000,
  );
  const period = rotation === 'hourly' ? dayOfYear * 24 + now.getHours() : dayOfYear;
  return period % quotes.length;
}

// 'every-visit' pointer. Module scope because SwipeContainer unmounts apps on
// swipe-away — component state would reset to the same quote on every visit.
let visitSerial = 0;

/** Quote of the Day, spec v1: the line set large in a display serif over
 *  today's generated art, blurred behind a dark scrim (QUO-4). With no art
 *  on the clock it sits on the dark sheet. Tap, or swipe sideways inside the
 *  screen, for the next one. */
export default function QuoteApp({ isActive, config }: AppProps) {
  const cfg = useMemo(() => {
    const parsed = quoteAppSchema.safeParse(config ?? {});
    return parsed.success ? parsed.data : quoteAppSchema.parse({});
  }, [config]);
  const setPageCallback = useNavigation((st) => st.setPageCallback);
  // `source: 'url'` is not implemented — a remote list needs a fetch hook with
  // an honest offline tell, so every source falls back to the built-in quotes.
  // `theme` is likewise unused: the face reads the global --face-* roles, so it
  // follows the device's day/night palette rather than a per-app setting. Both
  // say so in their schema meta.

  const [scheduled, setScheduled] = useState(() => scheduledIndex(cfg.rotation));
  const [visit, setVisit] = useState(visitSerial);
  const [offset, setOffset] = useState(0); // tap-to-next steps past the base quote

  // daily/hourly: re-derive the scheduled quote at day/hour boundaries.
  // Same-value setState bails out, so the minute cadence is free in between.
  // The same minute tick moves the art bucket, so the background refetches
  // every quarter hour while the screen is up and never while it is not.
  const [artBucket, setArtBucket] = useState(() => Math.floor(Date.now() / REFETCH_MS));
  useEffect(() => {
    if (!isActive) return;
    const tick = () => {
      if (cfg.rotation !== 'every-visit') setScheduled(scheduledIndex(cfg.rotation));
      setArtBucket(Math.floor(Date.now() / REFETCH_MS));
    };
    tick(); // catch boundaries crossed while inactive
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [isActive, cfg.rotation]);
  const artNow = useMemo(() => new Date(artBucket * REFETCH_MS), [artBucket]);
  // A failed or missing fetch keeps the dark sheet: the art is mood, not data,
  // so the quote never waits for it and an offline clock looks deliberate.
  const { art } = useDailyFace(isActive, artNow);

  // Inner sideways swipe pages through quotes (Global navigation, QUO-5).
  useEffect(() => {
    if (!isActive) {
      setPageCallback(null);
      return;
    }
    const cb = (dir: 'next' | 'prev') => setOffset((o) => o + (dir === 'next' ? 1 : quotes.length - 1));
    setPageCallback(cb);
    return () => {
      if (useNavigation.getState().pageCallback === cb) setPageCallback(null);
    };
  }, [isActive, setPageCallback]);

  // every-visit: advance once per activation (mount-while-active or grid-close
  // reactivation). `counted` keeps the effect idempotent per activation —
  // StrictMode re-runs mount effects in dev.
  const counted = useRef(false);
  useEffect(() => {
    if (!isActive || cfg.rotation !== 'every-visit') {
      counted.current = false;
      return;
    }
    if (counted.current) return;
    counted.current = true;
    const tick = () => setVisit((visitSerial += 1));
    tick();
  }, [isActive, cfg.rotation]);

  const base = cfg.rotation === 'every-visit' ? visit : scheduled;
  const index = (base + offset) % quotes.length;
  const quote = quotes[index];

  const size = quoteFontVmin(quote.text.length);

  return (
    <button
      type="button"
      aria-label="Next quote"
      onClick={() => setOffset((o) => o + 1)}
      className="relative flex h-full w-full cursor-pointer select-none flex-col items-center justify-center overflow-hidden bg-sheet text-center"
      style={{ color: 'hsl(var(--sheet-ink))' }}
    >
      {art ? (
        // Blurred at a quarter size and scaled up: the same soft result for a
        // sixteenth of the raster work on a Pi. The scrim holds the text at
        // 4.5:1 or better over any art, white included (QUO-3).
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute left-0 top-0 h-1/4 w-1/4 origin-top-left scale-[4.4]">
            <img src={art.url} alt="" className="h-full w-full object-cover" style={{ filter: 'blur(5px)' }} />
          </div>
          <div className="absolute inset-0 bg-sheet" style={{ opacity: 0.6 }} />
        </div>
      ) : (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(circle at 50% 38%, hsl(var(--sheet-ink) / 0.09), transparent 62%)' }}
        />
      )}
      {/* Keyed on the quote so a tap remounts the group and replays the
          dissolve. Lifted a little above centre: the optical middle (QUO-2). */}
      <div key={index} className="dissolve-in relative flex max-w-[66vmin] -translate-y-[3%] flex-col items-center">
        <p
          className="text-balance"
          style={{ fontFamily: "'Fraunces', Georgia, serif", fontStyle: 'italic', fontSize: `${size}vmin`, lineHeight: 1.22 }}
        >
          {quote.text}
        </p>
        <span aria-hidden className="mt-[4vmin] block h-[0.4vmin] w-[6vmin] rounded-full" style={{ background: 'var(--color-accent)' }} />
        <p className="mt-[2.4vmin] text-[2.6vmin] tracking-wide" style={{ opacity: 0.72 }}>{quote.author}</p>
      </div>
    </button>
  );
}
