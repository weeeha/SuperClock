import { z } from 'zod';
import type { FieldMetaMap } from '../types';

export const dailyFaceSchema = z.object({
  // The one saturated quantity: second hand and centre pip. Orange reads on
  // both the cold and the warm generations of the first samples.
  accent: z.string().default('#FF8A3D'),
  showSeconds: z.boolean().default(true),
  // How hard the centre is darkened under the hands. soft was the draft's
  // setting (0.38 at the centre); strong is for a pale, busy day's art.
  scrim: z.enum(['none', 'soft', 'strong']).default('soft'),
});

export const dailyFaceMeta: FieldMetaMap = {
  accent: { format: 'color', description: 'Second-hand and centre-pip color' },
  showSeconds: { description: 'Render the second hand' },
  scrim: { description: 'How much the centre of the art is darkened so the hands stay readable' },
};

export type DailyFaceConfig = z.infer<typeof dailyFaceSchema>;
