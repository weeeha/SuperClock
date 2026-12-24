import type { FaceProps } from './face-components';
import { useClockHands } from '../../core/hooks/useClockHands';
import { floralFaceSchema } from '../../shared/schemas/face.floral';
import { Hands } from './Hands';
import { SECOND_HAND_SPRING } from '../../shared/hand-shadow';

export default function FloralClock({ isActive, faceConfig }: FaceProps) {
  const { hourDeg, minuteDeg, secondDeg } = useClockHands(isActive);
  // Face options validated against face.floral, defaults otherwise (AnalogClock pattern).
  const parsed = floralFaceSchema.safeParse(faceConfig ?? {});
  const { accent, handShadow } = parsed.success ? parsed.data : floralFaceSchema.parse({});

  return (
    <div className="flex h-full w-full items-center justify-center bg-(--face-bg) theme-fade">
      <svg viewBox="0 0 1000 1000" className="h-full w-full max-h-screen max-w-screen">
        <defs>
          <radialGradient id="floral-bg" cx="38%" cy="35%" r="72%">
            <stop offset="0%" stopColor="#f0abfc" />
            <stop offset="30%" stopColor="#c084fc" />
            <stop offset="65%" stopColor="#818cf8" />
            <stop offset="100%" stopColor="#6366f1" />
          </radialGradient>
          <radialGradient id="fp1" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f9a8d4" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#f9a8d4" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fp2" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="white" stopOpacity="0.75" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fp3" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fp4" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#e879f9" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#e879f9" stopOpacity="0" />
          </radialGradient>
          <clipPath id="fc-clip">
            <circle cx="500" cy="500" r="500" />
          </clipPath>
        </defs>

        <circle cx="500" cy="500" r="500" fill="url(#floral-bg)" />

        <g clipPath="url(#fc-clip)">
          {/* Organic blobs */}
          <ellipse cx="290" cy="520" rx="310" ry="350" fill="url(#fp1)" />
          <ellipse cx="460" cy="470" rx="210" ry="230" fill="url(#fp2)" />
          <circle cx="710" cy="320" r="210" fill="url(#fp3)" />
          <circle cx="170" cy="260" r="130" fill="url(#fp4)" />
          <circle cx="790" cy="680" r="160" fill="#f472b6" opacity="0.38" />
          <circle cx="140" cy="760" r="115" fill="#a78bfa" opacity="0.42" />
          <circle cx="720" cy="150" r="95" fill="#f9a8d4" opacity="0.55" />
          <circle cx="600" cy="730" r="140" fill="#e879f9" opacity="0.3" />

          {/* Central flower — 8 translucent petals */}
          {Array.from({ length: 8 }, (_, i) => (
            <ellipse
              key={i}
              cx="500"
              cy="375"
              rx="42"
              ry="108"
              fill="white"
              opacity="0.52"
              transform={`rotate(${i * 45} 500 500)`}
            />
          ))}
          <circle cx="500" cy="500" r="65" fill="white" opacity="0.45" />
        </g>

        {/* Mode wash: the artwork has no night variant, so the palette
            reaches it as a veil rather than a repaint. */}
        <circle cx="500" cy="500" r="500" className="theme-fade fill-(--face-bg)" opacity="0.22" />

        {/* Hands over the artwork; the shadow is the face.floral handShadow option */}
        <Hands
          id="floral"
          shadow={handShadow}
          hands={[
            { deg: hourDeg, tip: 235, tail: 20, width: 24, stroke: 'white' },
            { deg: minuteDeg, tip: 335, tail: 25, width: 15, stroke: 'white' },
            { deg: secondDeg, tip: 355, tail: 65, width: 5, stroke: accent, transition: SECOND_HAND_SPRING },
          ]}
        />
        <circle cx="500" cy="500" r="14" fill={accent} />
        <circle cx="500" cy="500" r="7" fill="white" />
      </svg>
    </div>
  );
}
