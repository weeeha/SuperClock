import type { AgentMessage } from './provider';

/** What the chat says about a message waiting for its answer (spec v1, AGT-4):
 *  sent shows at once, "thinking" after 30 s, "no answer" after 2 min. 'none'
 *  when the last word is the agent's, or there are no messages. */
export type ReplyState = 'none' | 'sent' | 'thinking' | 'no-answer';

export const THINKING_AFTER_MS = 30_000;
export const NO_ANSWER_AFTER_MS = 120_000;

export function replyState(messages: AgentMessage[], now: number): ReplyState {
  const last = messages[messages.length - 1];
  if (!last || last.from !== 'user') return 'none';
  const age = now - last.at;
  if (age >= NO_ANSWER_AFTER_MS) return 'no-answer';
  if (age >= THINKING_AFTER_MS) return 'thinking';
  return 'sent';
}

export function replyLabel(state: ReplyState, agentName: string): string | null {
  switch (state) {
    case 'sent': return 'Sent';
    case 'thinking': return `${agentName} is thinking`;
    case 'no-answer': return 'No answer yet, try again';
    default: return null;
  }
}
