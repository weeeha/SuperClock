import { STATIC_DEVICE_INFO } from '../../shared/capabilities';

/** A clock can hold a voice session only when it declares both a speaker and a
 *  mic: today that is fastclock alone (the Fusion HAT). */
export function voiceCapable(deviceId: string | undefined): boolean {
  if (!deviceId) return false;
  const info = (STATIC_DEVICE_INFO as Record<string, { features: readonly string[] } | undefined>)[deviceId];
  if (!info) return false;
  return info.features.includes('audio') && info.features.includes('mic');
}
