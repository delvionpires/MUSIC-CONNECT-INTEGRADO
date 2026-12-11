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
  showSubtitle = false,
  className = '',
}) => {
  const [imageError, setImageError] = useState(false);
  const logoSrc = '/assets/Logo_MAVN_Music_com_Cruz_e_A_gua__1__958857db.png';

  const imgDimensions =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'md'
      ? 'w-12 h-12'
      : size === 'lg'
      ? 'w-24 h-24'
      : 'w-32 h-32';

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {!imageError ? (
        <img
          src={logoSrc}
          alt="Logotipo Oficial MAVN Music"
          className={`${imgDimensions} object-contain rounded-xl`}
          onError={() => setImageError(true)}
        />
      ) : (
        <div
          className={`${imgDimensions} bg-sky-100 border border-sky-300 text-sky-800 rounded-xl flex items-center justify-center font-bold text-xs p-2 text-center`}
          title="Logotipo Oficial MAVN Music"
        >
          MAVN
        </div>
      )}

      {showText && (
        <div className="flex flex-col text-left">
          <span
            className={`font-extrabold tracking-tight text-slate-800 ${
              size === 'sm'
                ? 'text-sm'
                : size === 'md'
                ? 'text-base sm:text-lg'
                : 'text-xl sm:text-2xl'
            }`}
          >
            MAVN <span className="text-sky-600">MUSIC CONNECT</span>
          </span>
        </div>
      )}
    </div>
  );
};
