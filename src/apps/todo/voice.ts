import { ulid } from 'ulid';
import { registerVoiceCommand } from '../../core/voice/commands';
import type { CommandHandler } from '../../core/voice/types';
import { createTodoStore, type TodoStore } from './store';

// "Add milk to my list", spoken. The title is trimmed, inner spaces folded and
// capped at 80 characters; an empty one is refused. The Todo app reloads on
// TODO_CHANGED_EVENT, so a todo added while it is on screen shows at once.

export const TODO_CHANGED_EVENT = 'superclock:todo-changed';
export const VOICE_TITLE_MAX = 80;

export function createTodoCommands(store: TodoStore, notify: () => void): Record<string, CommandHandler> {
  return {
    'clock.add_todo': async (params) => {
      const raw = typeof params.title === 'string' ? params.title.trim().replace(/\s+/g, ' ') : '';
      if (!raw) return { ok: false, reason: 'empty' };
      const title = raw.slice(0, VOICE_TITLE_MAX).trim();
      const items = await store.load();
      await store.save([...items, { id: ulid(), title, done: false, createdAt: Date.now(), doneAt: null }]);
      notify();
      return { ok: true, title };
    },
  };
}

if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
  const handlers = createTodoCommands(createTodoStore(localStorage), () =>
    window.dispatchEvent(new Event(TODO_CHANGED_EVENT)),
  );
  for (const [rpc, handler] of Object.entries(handlers)) registerVoiceCommand(rpc, handler);
}
