import { describe, it, expect } from 'vitest';
import { MIC_STATES, MIC_STATUS } from './mic-state';

describe('mic states', () => {
  it('are the four ring states, each with a status line', () => {
    expect(MIC_STATES).toEqual(['idle', 'listening', 'thinking', 'speaking']);
    expect(Object.keys(MIC_STATUS)).toEqual([...MIC_STATES]);
  });
});
