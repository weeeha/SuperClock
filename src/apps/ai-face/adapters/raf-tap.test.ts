import { describe, it, expect, vi } from 'vitest';
import { startPageLoop } from './page-loop.fixture';
import { rafTap } from './raf-tap';

function fakeWin() {
  const queue: FrameRequestCallback[] = [];
  const original = vi.fn((cb: FrameRequestCallback) => { queue.push(cb); return queue.length; });
  const win = { requestAnimationFrame: original } as unknown as Window;
  const flush = () => { const cbs = queue.splice(0); cbs.forEach((cb) => cb(16)); };
  return { win, original, queue, flush };
}

describe('rafTap', () => {
  it('counts the frames the page actually draws', () => {
    const { win, flush } = fakeWin();
    const tap = rafTap(win);
    startPageLoop(win);
    flush(); flush(); flush();
    expect(tap.frames()).toBe(3);
  });

  it('holds the page loop while paused and resumes it once on release', () => {
    const { win, flush, original } = fakeWin();
    const tap = rafTap(win);
    let runs = 0;
    startPageLoop(win, () => { runs++; });
    flush();
    tap.hold(true);
    flush();
    const callsWhileHeld = original.mock.calls.length;
    flush(); flush();
    expect(original.mock.calls.length).toBe(callsWhileHeld);
    expect(runs).toBe(2);
    tap.hold(false);
    flush();
    expect(runs).toBe(3);
  });

  it('puts the page requestAnimationFrame back on restore', () => {
    const { win, original } = fakeWin();
    const tap = rafTap(win);
    tap.restore();
    expect(win.requestAnimationFrame).toBe(original);
  });
});
