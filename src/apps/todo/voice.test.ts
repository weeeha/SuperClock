import { describe, it, expect, vi } from 'vitest';
import { createTodoStore, type TodoItem } from './store';
import { createTodoCommands } from './voice';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

function setup(seed: TodoItem[] = []) {
  const store = createTodoStore(memory());
  void store.save(seed);
  const notify = vi.fn();
  return { store, notify, add: createTodoCommands(store, notify)['clock.add_todo'] };
}

describe('todo voice command', () => {
  it('adds an open todo and tells the app', async () => {
    const { store, notify, add } = setup();
    expect(await add({ title: 'milk' })).toEqual({ ok: true, title: 'milk' });
    const items = await store.load();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'milk', done: false, doneAt: null });
    expect(items[0].id.length).toBeGreaterThan(0);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('keeps what is there and adds at the end', async () => {
    const old: TodoItem = { id: 'a', title: 'bread', done: false, createdAt: 1, doneAt: null };
    const { store, add } = setup([old]);
    await add({ title: 'milk' });
    expect((await store.load()).map((i) => i.title)).toEqual(['bread', 'milk']);
  });

  it('refuses an empty title and saves nothing', async () => {
    for (const params of [{ title: '   ' }, { title: '' }, {}, { title: 5 }]) {
      const { store, notify, add } = setup();
      expect(await add(params)).toEqual({ ok: false, reason: 'empty' });
      expect(await store.load()).toEqual([]);
      expect(notify).not.toHaveBeenCalled();
    }
  });

  it('caps a title at 80 characters', async () => {
    const { store, add } = setup();
    const long = 'x'.repeat(200);
    expect(await add({ title: long })).toEqual({ ok: true, title: long.slice(0, 80) });
    expect((await store.load())[0].title).toBe(long.slice(0, 80));
  });
});
