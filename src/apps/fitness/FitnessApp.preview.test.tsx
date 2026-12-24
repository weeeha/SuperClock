// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import FitnessApp from './FitnessApp';
import { initialState, reduce } from './circuit';
import { clearSuspendedCircuit, suspendCircuit, takeSuspendedCircuit } from './circuit-store';
import { getWorkout } from './exercises';
import { fitnessAppSchema } from '../../shared/schemas/app.fitness';

const id = fitnessAppSchema.parse({}).workoutId;

function suspendPausedWorkout() {
  const t = Date.now();
  const started = reduce(initialState(id), { type: 'START', workoutId: id, now: t }, getWorkout(id)).state;
  const paused = reduce(started, { type: 'PAUSE', now: t + 100 }, getWorkout(id)).state;
  suspendCircuit(paused, id, t);
}

afterEach(() => {
  cleanup();
  clearSuspendedCircuit();
});

describe('Fitness as an app switcher preview', () => {
  it('leaves a suspended workout for the real app', () => {
    suspendPausedWorkout();
    render(<FitnessApp isActive={false} />);
    expect(takeSuspendedCircuit(id, Date.now())?.phase).toBe('paused');
  });

  it('does not write its copy back when the switcher closes after the real app resumed', () => {
    suspendPausedWorkout();
    const preview = render(<FitnessApp isActive={false} />);
    render(<FitnessApp isActive />); // claims the workout
    preview.unmount();
    expect(takeSuspendedCircuit(id, Date.now())).toBeNull();
  });
});
