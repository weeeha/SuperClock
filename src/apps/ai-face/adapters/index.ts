import type { AvatarDesign, AvatarFamily } from '../../../shared/ai-face-designs';
import { abstractAdapter } from './abstract';
import { cinematicAdapter } from './cinematic';
import { prismaticAdapter } from './prismatic';
import type { FamilyAdapter } from './types';

export type { AvatarController, AvatarSample, FamilyAdapter } from './types';

const ADAPTERS: Record<AvatarFamily, FamilyAdapter> = {
  'core-eyes': abstractAdapter,
  'luminous-faces': abstractAdapter,
  'assistant-iris': abstractAdapter,
  'fractal-presence': abstractAdapter,
  'prismatic-lenses': prismaticAdapter,
  'cinematic-faces': cinematicAdapter,
};

export function adapterFor(design: AvatarDesign): FamilyAdapter {
  return ADAPTERS[design.family];
}
