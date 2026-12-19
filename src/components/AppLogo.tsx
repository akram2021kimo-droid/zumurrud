import { useState } from 'react';

interface AppLogoProps {
  size?: number;
  className?: string;
  alt?: string;
}

const LOGO_CANDIDATES = [
  './icon-zamurrada.png',
  './icon-192.png',
  './apple-touch-icon.png',
  './favicon.png',
];

export function AppLogo({ size = 40, className = '', alt = 'أيقونة زمردة' }: AppLogoProps) {
  const [candidateIndex, setCandidateIndex] = useState(0);

  if (candidateIndex >= LOGO_CANDIDATES.length) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center rounded-xl bg-emerald-700 text-white font-bold select-none shrink-0 ${className}`}
        aria-label={alt}
      >
        ز
      </div>
    );
  }

  return (
    <img
      src={LOGO_CANDIDATES[candidateIndex]}
      alt={alt}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setCandidateIndex((idx) => idx + 1)}
      className={`object-contain shrink-0 ${className}`}
    />
  );
}
