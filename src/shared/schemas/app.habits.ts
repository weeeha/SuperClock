import { z } from 'zod';
import type { FieldMetaMap } from '../types';

/** One line-icon family (Lucide on the glass). 'dot' is the neutral mark a
 *  habit gets when nobody picked an icon for it. Names are a contract: the
 *  admin stores them, so add to the end and never rename or drop one. */
export const HABIT_ICON_NAMES = [
  'dot', 'heart', 'book', 'dumbbell', 'code', 'droplet', 'leaf', 'palette',
  'moon', 'sun', 'coffee', 'music', 'pen', 'bike', 'footprints', 'brain',
  'pill', 'utensils', 'bed',
] as const;
export type HabitIconName = (typeof HABIT_ICON_NAMES)[number];

export const habitsAppSchema = z.object({
  // Default mirrors the list HabitsApp historically hardcoded — ids (and thus
  // localStorage completion keys) derive from these names, so don't reword them.
  habits: z
    .array(z.string())
    .default(['Health', 'Read', 'Fitness', 'Code', 'Water', 'Nature', 'Creative']),
  weekStart: z.enum(['monday', 'sunday']).default('monday'),
  theme: z.enum(['auto', 'light', 'dark']).default('auto'),
  // Keyed by habit id (the trimmed, lowercased name), so a list reorder keeps
  // each habit's icon. A habit with no entry uses its built-in icon (the seven
  // defaults have one) or the neutral dot.
  icons: z.record(z.string(), z.enum(HABIT_ICON_NAMES)).default({}),
});

export const habitsAppMeta: FieldMetaMap = {
  habits: {
    description: 'Habit names, in ring order (colors assigned by position)',
    placeholder: 'Add habit',
    identityKeyed: true,
  },
  weekStart: { description: 'First day of the monthly ring' },
  theme: { description: 'auto = follow device theme setting' },
  icons: {
    description: 'Icon for each habit. Leave on Default for the built-in icon, or a neutral dot for a custom habit.',
    keysFrom: 'habits',
  },
};

export type HabitsAppConfig = z.infer<typeof habitsAppSchema>;
