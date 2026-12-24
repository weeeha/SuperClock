// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { lazy } from 'react';
import AppGrid from './AppGrid';
import { registerApp } from '../registry';
import { useNavigation } from '../navigation';
import type { AppProps } from '../types';

vi.mock('../device-config', () => ({ useDeviceConfig: () => undefined }));

function Broken(): React.ReactNode {
  throw new Error('preview failed');
}

afterEach(cleanup);

it('a preview that throws leaves the switcher usable', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const add = (id: string, component: React.ComponentType<AppProps>) =>
    registerApp({
      metadata: { id, name: id, icon: '', description: '', category: 'utility' },
      component: lazy(() => Promise.resolve({ default: component })),
    });
  add('broken', Broken);
  add('steady', () => <p>steady preview</p>);
  useNavigation.setState({ mode: 'grid', appOrder: ['steady', 'broken'], activeAppId: 'steady' });

  render(<AppGrid />);
  await screen.findByText('steady preview');
  await waitFor(() => expect(log.mock.calls.some((c) => c[0] === '[app-crash] broken')).toBe(true));
  expect(screen.getByRole('button', { name: 'Open broken' })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  log.mockRestore();
});
