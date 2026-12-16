import { useEffect, useRef, useState } from 'react';
import type { CalendarEvent } from '../../api/types';

const CACHE_KEY = 'calendar:last-good';
const POLL_MS = 5 * 60 * 1000;

interface Cached {
  events: CalendarEvent[];
}

function loadCache(): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const events = (JSON.parse(raw) as Cached).events;
    return Array.isArray(events) ? events : [];
  } catch {
    return [];
  }
}

function saveCache(events: CalendarEvent[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ events } satisfies Cached));
  } catch {
    // storage full/unavailable — non-fatal, we just lose the cache
  }
}

export interface CalendarData {
  events: CalendarEvent[];
  offline: boolean;
  /** Server has no CALENDAR_ICS_URL — a config state, not a network one. */
  notConfigured: boolean;
  loading: boolean;
}

/** Fetches events overlapping [from,to]. `enabled` should be the app's isActive.
 *  Refetches when the ISO range strings change; polls every 5 min while enabled. */
export function useCalendarEvents(fromIso: string, toIso: string, enabled: boolean): CalendarData {
  const [events, setEvents] = useState<CalendarEvent[]>(loadCache);
  const [offline, setOffline] = useState(false);
  const [notConfigured, setNotConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;

    async function load() {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setLoading(true);
      try {
        const res = await fetch(`/api/calendar?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`, {
          signal: ac.signal,
        });
        if (res.status === 503) {
          // Distinguish "no ICS URL on the server" (config state) from a
          // network failure — never render it as offline or as a live
          // empty calendar.
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          if (body?.error === 'calendar_not_configured') {
            if (cancelled) return;
            setNotConfigured(true);
            setOffline(false);
            return;
          }
        }
        if (!res.ok) throw new Error(`status ${res.status}`);
        const data = (await res.json()) as unknown;
        if (!Array.isArray(data)) throw new Error('calendar: expected an array');
        if (cancelled) return;
        setEvents(data);
        saveCache(data);
        setOffline(false);
        setNotConfigured(false);
      } catch (err) {
        if ((err as Error).name === 'AbortError' || cancelled) return;
        setOffline(true); // keep last-good events already in state
        setNotConfigured(false);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    const id = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
      abortRef.current?.abort();
    };
  }, [fromIso, toIso, enabled]);

  return { events, offline, notConfigured, loading };
}
