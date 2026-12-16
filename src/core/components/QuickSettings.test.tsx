// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const device = vi.hoisted(() => ({ id: 'superclock-fast' as string }));
vi.mock('../device-config', () => ({ useDeviceConfig: () => ({ deviceId: device.id }) }));

import QuickSettings from './QuickSettings';
import { useNavigation } from '../navigation';
import { useVoice } from '../voice/voice-store';

const toggle = vi.fn(async () => {});

beforeEach(() => {
  device.id = 'superclock-fast';
  toggle.mockClear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 })));
  useVoice.setState({ status: 'off', agentId: null, toggle });
  useNavigation.setState({ settingsOpen: true, peek: null, mode: 'app' });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('QuickSettings and live voice', () => {
  it('offers Talk to Lifey on a clock that can talk, and closes the sheet', async () => {
    render(<QuickSettings />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Talk to Lifey' }));
    expect(toggle).toHaveBeenCalledWith('main');
    expect(useNavigation.getState().settingsOpen).toBe(false);
  });

  it('reads Stop listening while a session is live', async () => {
    useVoice.setState({ status: 'listening', agentId: 'main' });
    render(<QuickSettings />);
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Stop listening' })).toBeTruthy();
  });

  it('has no voice control on a clock that cannot talk', async () => {
    device.id = 'superclock-square';
    render(<QuickSettings />);
    await act(async () => {});
    expect(screen.queryByRole('button', { name: 'Talk to Lifey' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop listening' })).toBeNull();
  });
});
