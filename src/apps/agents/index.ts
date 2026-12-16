import { lazy } from 'react';
import { registerApp } from '../../core/registry';
import { registerVoiceRing } from '../../core/voice/ring';
import StateRing from './StateRing';

registerApp({
  metadata: {
    id: 'agents',
    name: 'Agents',
    icon: '\u{1F9E0}',
    description: 'Chat with your life-OS agents',
    category: 'productivity',
  },
  component: lazy(() => import('./AgentsApp')),
});

// The voice layer draws this ring over other apps while a session is live.
registerVoiceRing(StateRing);
