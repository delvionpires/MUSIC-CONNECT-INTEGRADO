import React, { useState } from 'react';

interface MinistryLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  showSubtitle?: boolean;
  className?: string;
}

export const LogoPlaceholder: React.FC<MinistryLogoProps> = ({
  size = 'md',
  showText = true,
  className = '',
}) => {
  const [imageError, setImageError] = useState(false);

  const imgDimensions =
    size === 'sm'
      ? 'w-10 h-6'
      : size === 'md'
      ? 'w-14 h-8'
      : size === 'lg'
      ? 'w-28 h-16'
      : 'w-40 h-24';

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {!imageError ? (
        <div className={`${imgDimensions} shrink-0 flex items-center justify-center`}>
          <img
            src="/assets/music-connect-mark-light.png"
            alt="Logotipo Oficial MUSIC CONNECT"
            className="w-full h-full object-contain dark:hidden"
            onError={() => setImageError(true)}
          />
          <img
            src="/assets/music-connect-mark-dark.png"
            alt="Logotipo Oficial MUSIC CONNECT"
            className="w-full h-full object-contain hidden dark:block"
            onError={() => setImageError(true)}
          />
        </div>
      ) : (
        <div
          className={`${imgDimensions} bg-[#010f37] border border-sky-400/30 text-white rounded-xl flex items-center justify-center font-bold text-xs p-2 text-center`}
          title="Logotipo Oficial MUSIC CONNECT"
        >
          MC
        </div>
      )}

      {showText && (
        <div className="flex flex-col text-left">
          <span
            className={`font-extrabold tracking-tight text-slate-900 dark:text-white ${
              size === 'sm'
                ? 'text-sm'
                : size === 'md'
                ? 'text-base sm:text-lg'
                : 'text-xl sm:text-2xl'
            }`}
          >
            MUSIC <span className="text-sky-600 dark:text-sky-300">CONNECT</span>
          </span>
        </div>
      )}
    </div>
  );
};
