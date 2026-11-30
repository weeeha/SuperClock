// Sits between a vendored page and its window's animation-frame function.
// Two families need it: their pages expose only wall-clock time, so the frame
// guard would read a slow page as a fast one, and the oracle page keeps its
// loop running while paused (it only skips the draw). Counting the callbacks
// gives the guard real frames, and holding them stops the loop outright.
// Both pages look the function up on the window at every call, so replacing
// it after load takes effect on their next frame.
export interface RafTap {
  /** Frames the page has run since the tap was installed. */
  frames(): number;
  /** While held, the page's next frame request is kept back; on release it runs. */
  hold(held: boolean): void;
  /** Puts the window's own function back. */
  restore(): void;
}

export function rafTap(win: Window): RafTap {
  const original = win.requestAnimationFrame;
  let count = 0;
  let held = false;
  let pending: FrameRequestCallback | null = null;
  const forward = (cb: FrameRequestCallback) =>
    original.call(win, (t: number) => {
      count++;
      cb(t);
    });
  win.requestAnimationFrame = (cb: FrameRequestCallback) => {
    if (held) {
      pending = cb;
      return 0;
    }
    return forward(cb);
  };
  return {
    frames: () => count,
    hold(next) {
      held = next;
      if (!held && pending) {
        const cb = pending;
        pending = null;
        forward(cb);
      }
    },
    restore() {
      win.requestAnimationFrame = original;
    },
  };
}
