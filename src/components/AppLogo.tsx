import { useState } from 'react';

interface AppLogoProps {
  size?: number;
  className?: string;
  alt?: string;
}

export function AppLogo({ size = 40, className = '', alt = 'أيقونة زمردة' }: AppLogoProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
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
      src="./icon-zamurrada.png"
      alt={alt}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain shrink-0 ${className}`}
    />
  );
}
