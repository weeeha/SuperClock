// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RELOAD_COOLDOWN_MS, SERVER_RETRY_MS, startStaleBundleReload } from './stale-bundle';

const chunkFails = () => window.dispatchEvent(new Event('vite:preloadError'));
let stop = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('stale bundle reload', () => {
  it('reloads once when a chunk is missing and the server is up', async () => {
    const reload = vi.fn();
    stop = startStaleBundleReload({ serverUp: async () => true, reload });
    chunkFails();
    chunkFails();
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits for a server that is restarting', async () => {
    const reload = vi.fn();
    let up = false;
    stop = startStaleBundleReload({ serverUp: async () => up, reload });
    chunkFails();
    await vi.advanceTimersByTimeAsync(SERVER_RETRY_MS * 3);
    expect(reload).not.toHaveBeenCalled();
    up = true;
    await vi.advanceTimersByTimeAsync(SERVER_RETRY_MS);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does not loop when the reloaded page fails the same way, and tries again after the cooldown', async () => {
    const reload = vi.fn();
    const deps = { serverUp: async () => true, reload };
    stop = startStaleBundleReload(deps);
    chunkFails();
    await vi.advanceTimersByTimeAsync(0);
    stop();

    stop = startStaleBundleReload(deps); // the reloaded page
    chunkFails();
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(RELOAD_COOLDOWN_MS);
    chunkFails();
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
