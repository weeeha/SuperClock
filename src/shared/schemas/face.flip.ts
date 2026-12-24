import { z } from 'zod';
import type { FieldMetaMap } from '../types';

export const flipFaceSchema = z.object({
  // The white default means "follow the ink" (FlipClock's digitColor): white
  // digits at night, black ones by day. Any other colour is drawn as picked.
  accent: z.string().default('#ffffff'),
  hour24: z.boolean().default(true),
});

export const flipFaceMeta: FieldMetaMap = {
  accent: { format: 'color', description: 'Digit color' },
  hour24: { description: '24-hour clock (on) or 12-hour with AM/PM (off)' },
};

export type FlipFaceConfig = z.infer<typeof flipFaceSchema>;
