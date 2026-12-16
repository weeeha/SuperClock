// Fixture: must NOT trip NAV-1 — the guarded cleanup clears only its own registration.
interface Store {
  getState(): { pageCallback: unknown };
  setPageCallback(cb: (() => void) | null): void;
}
export function registerGood(store: Store) {
  const cb = () => {};
  store.setPageCallback(cb);
  return () => {
    if (store.getState().pageCallback === cb) store.setPageCallback(null);
  };
}
