// Test fixture: stands in for a vendored AI-Avatars page's own animation
// loop (each frame asks the window for the next one), so adapter tests can
// watch what a rafTap lets through. Not kiosk code; nothing imports it
// outside tests.
export function startPageLoop(win: Window, onFrame: () => void = () => {}): void {
  const loop: FrameRequestCallback = () => {
    onFrame();
    win.requestAnimationFrame(loop);
  };
  win.requestAnimationFrame(loop);
}
