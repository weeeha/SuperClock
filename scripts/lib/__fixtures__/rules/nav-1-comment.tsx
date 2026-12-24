// Fixture: must trip NAV-1 — the guard exists only in prose:
// "null the slot only if useNavigation.getState().pageCallback === cb".
type Slot = (cb: (() => void) | null) => void;
export function registerCommented(setPageCallback: Slot) {
  setPageCallback(() => {});
  return () => setPageCallback(null);
}
