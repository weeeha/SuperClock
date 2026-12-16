import { lazy } from 'react';
import { registerApp } from '../../core/registry';
// Spoken clock commands this app owns (live voice).
import './voice';

registerApp({
  metadata: {
    id: 'todo',
    name: 'Todo',
    icon: '\u{1F4DD}',
    description: 'One flat list: tap to complete, swipe up for done',
    category: 'productivity',
  },
  component: lazy(() => import('./TodoApp')),
});
