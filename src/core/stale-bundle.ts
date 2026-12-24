// A deploy replaces dist/ under a page that is already open. The hashed chunks
// that page was built with are gone, so the next app it lazy-loads fails to
// import, and React.lazy caches the failure: that app stays broken until the
// page reloads (fastclock, 2026-11-01). Vite reports every failed import as
// `vite:preloadError`; this turns the first one into a reload onto the new
// build. AppErrorBoundary shows the crash tell in the meantime.

/** One reload per window. If the reload did not bring the chunk back, the
 *  bundle itself is broken and reloading again would only flicker. */
export const RELOAD_COOLDOWN_MS = 5 * 60_000;
/** How often to look for the server while it is away (a deploy restarts it).
 *  Reloading before it answers would strand the panel on Chromium's error page. */
export const SERVER_RETRY_MS = 5_000;

const KEY = 'superclock.stale-bundle.reloaded-at';

interface Deps {
  serverUp: () => Promise<boolean>;
  reload: () => void;
}

const browserDeps: Deps = {
  serverUp: () =>
    fetch('/api/health', { cache: 'no-store' }).then(
      (r) => r.ok,
      () => false,
    ),
  reload: () => window.location.reload(),
};

/** Listens for failed chunk imports for the life of the page; returns a stop. */
export function startStaleBundleReload(deps: Deps = browserDeps): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let stopped = false;

  const attempt = async () => {
    const up = await deps.serverUp();
    if (stopped) return;
    if (!up) {
      timer = setTimeout(attempt, SERVER_RETRY_MS);
      return;
    }
    sessionStorage.setItem(KEY, String(Date.now()));
    deps.reload();
  };

  const onError = () => {
    if (pending) return;
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < RELOAD_COOLDOWN_MS) return;
    pending = true;
    console.error('[stale-bundle] a chunk failed to load; reloading once the server answers');
    void attempt();
  };

  window.addEventListener('vite:preloadError', onError);
  return () => {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener('vite:preloadError', onError);
  };
}
