import { z } from 'zod';

// One day's generated dial, as the Mac job archives it and pushes it to each
// clock. The same shape rides GET /api/daily-face to the kiosk (plus the
// image URL). `loop` is phase 2 (a Runway video of the same art); clocks and
// the face ignore it until that phase lands, but the field exists now so a
// pushed record carrying one still validates on an older clock.

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const dailyFaceInputsSchema = z.object({
  date: z.string().regex(ISO_DATE),
  weekday: z.string(),
  season: z.enum(['winter', 'spring', 'summer', 'autumn']),
  place: z.string(),
  /** null when the forecast could not be fetched; the prompt goes on without it. */
  weather: z
    .object({
      condition: z.string(),
      high: z.number(),
      low: z.number(),
      sunset: z.string().optional(),
    })
    .nullable(),
  /** Calendar shape only. Event titles never leave the house. null = unavailable. */
  calendar: z
    .object({
      events: z.number().int().min(0),
      allDay: z.number().int().min(0),
      busiest: z.enum(['morning', 'afternoon', 'evening']).nullable(),
    })
    .nullable(),
});
export type DailyFaceInputs = z.infer<typeof dailyFaceInputsSchema>;

export const dailyFaceRecordSchema = z.object({
  date: z.string().regex(ISO_DATE),
  prompt: z.string().min(1),
  style: z.string(),
  inputs: dailyFaceInputsSchema,
  generator: z.string(),
  createdAt: z.string(),
  loop: z.string().optional(),
});
export type DailyFaceRecord = z.infer<typeof dailyFaceRecordSchema>;

/** What GET /api/daily-face returns: the record plus where its image lives. */
export interface DailyFaceCurrent extends DailyFaceRecord {
  imageUrl: string;
}
