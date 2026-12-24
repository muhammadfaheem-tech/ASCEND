import React from 'react';

interface AscendLogoProps {
  size?: number;
  className?: string;
}

export const AscendLogo: React.FC<AscendLogoProps> = ({ size = 34, className = '' }) => (
  <img
    src="/assets/aistudio/pwa-192x192_b6f4ec9d.png"
    alt="Ascend logo"
    width={size}
    height={size}
    style={{ width: size, height: size }}
    className={`rounded-xl object-cover shadow-[0_4px_16px_rgba(0,0,0,0.45)] shrink-0 ${className}`}
  />
);
