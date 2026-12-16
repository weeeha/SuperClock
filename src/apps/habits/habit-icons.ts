import {
  BedDouble, Bike, BookOpen, Brain, Code, Coffee, Droplet, Dumbbell, Footprints,
  HeartPulse, Leaf, Moon, Music, Palette, PenLine, Pill, Sun, Utensils,
  type LucideIcon,
} from 'lucide-react';
import type { HabitIconName } from '../../shared/schemas/app.habits';

/** One family on the glass (HAB-1): Lucide line icons. 'dot' has no glyph;
 *  the daily view draws it as a small filled circle. */
export const HABIT_ICON_COMPONENTS: Record<Exclude<HabitIconName, 'dot'>, LucideIcon> = {
  heart: HeartPulse,
  book: BookOpen,
  dumbbell: Dumbbell,
  code: Code,
  droplet: Droplet,
  leaf: Leaf,
  palette: Palette,
  moon: Moon,
  sun: Sun,
  coffee: Coffee,
  music: Music,
  pen: PenLine,
  bike: Bike,
  footprints: Footprints,
  brain: Brain,
  pill: Pill,
  utensils: Utensils,
  bed: BedDouble,
};

/** The seven default habits have fixed icons (HAB-2), keyed by habit id. */
const BUILT_IN: Record<string, HabitIconName> = {
  health: 'heart',
  read: 'book',
  fitness: 'dumbbell',
  code: 'code',
  water: 'droplet',
  nature: 'leaf',
  creative: 'palette',
};

/** The admin's pick wins, then the built-in icon, then the neutral dot. */
export function iconFor(habitId: string, picks: Record<string, HabitIconName>): HabitIconName {
  return picks[habitId] ?? BUILT_IN[habitId] ?? 'dot';
}
