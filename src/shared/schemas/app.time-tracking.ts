import { z } from 'zod';
import type { FieldMetaMap } from '../types';

export const timeTrackingAppSchema = z.object({
  defaultProject: z.string().default(''),
  // Task-picker pills; defaultProject stays the fallback label when empty.
  projects: z.array(z.string()).default([]),
  dailyTargetHours: z.number().min(0).max(24).default(8),
  weekStart: z.enum(['monday', 'sunday']).default('monday'),
  // Pomodoro lengths for the Working and Rest rings.
  workMinutes: z.number().min(1).max(120).default(25),
  restMinutes: z.number().min(1).max(60).default(5),
});

export const timeTrackingAppMeta: FieldMetaMap = {
  defaultProject: {
    description: 'Project the START button kicks off when nothing is selected',
    placeholder: 'Deep Work',
  },
  projects: {
    description: 'Tasks shown as tiles in the picker view (swipe up from the timer), up to seven; each gets an icon and colour from its name; empty falls back to the default project',
  },
  dailyTargetHours: { min: 0, max: 24, step: 0.5, description: 'Fills the daily ring' },
  weekStart: { description: 'First day of the weekly summary' },
  workMinutes: { min: 1, max: 120, step: 1, description: 'Length of a work round' },
  restMinutes: { min: 1, max: 60, step: 1, description: 'Length of the rest after each work round' },
};

export type TimeTrackingAppConfig = z.infer<typeof timeTrackingAppSchema>;
