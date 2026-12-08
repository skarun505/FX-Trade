import React from 'react';

export interface FXTradeLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  showText?: boolean;
  variant?: 'trader' | 'admin' | 'manager' | 'login';
  className?: string;
  badgeText?: string;
  subtitle?: string;
}

export const FXTradeLogo: React.FC<FXTradeLogoProps> = ({
  size = 'md',
  showText = true,
  variant = 'trader',
  className = '',
  badgeText,
  subtitle,
}) => {
  // Determine pixel size for icon
  let iconPx = 36;
  let textScale = 'text-sm sm:text-base';
  if (size === 'xs') {
    iconPx = 24;
    textScale = 'text-xs';
  } else if (size === 'sm') {
    iconPx = 30;
    textScale = 'text-xs sm:text-sm';
  } else if (size === 'md') {
    iconPx = 36;
    textScale = 'text-sm sm:text-base';
  } else if (size === 'lg') {
    iconPx = 44;
    textScale = 'text-base sm:text-lg';
  } else if (size === 'xl') {
    iconPx = 56;
    textScale = 'text-xl sm:text-2xl';
  } else if (typeof size === 'number') {
    iconPx = size;
  }

  // Accent colors per role
  const isManager = variant === 'manager';
  const isAdmin = variant === 'admin';

  const defaultBadge = isAdmin ? 'ROOT' : isManager ? 'OPERATIONS' : 'PRO';
  const activeBadge = badgeText || defaultBadge;

  const badgeClasses = isAdmin
    ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
    : isManager
    ? 'bg-sky-500/20 text-sky-400 border-sky-500/30'
    : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';

  const gradId = `fxtGrad_${variant}_${iconPx}`;
  const glowId = `fxtGlow_${variant}_${iconPx}`;
  const accentColor = isAdmin ? '#FCD34D' : isManager ? '#38BDF8' : '#38BDF8';

  return (
    <div className={`flex items-center space-x-2.5 select-none ${className}`}>
      {/* Dynamic Vector Icon */}
      <div
        style={{ width: iconPx, height: iconPx }}
        className="shrink-0 relative transition-transform hover:scale-105"
      >
        <svg
          viewBox="0 0 100 100"
          width="100%"
          height="100%"
          className="w-full h-full drop-shadow-md"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
              {isAdmin ? (
                <>
                  <stop offset="0%" stopColor="#D97706" />
                  <stop offset="50%" stopColor="#F59E0B" />
                  <stop offset="100%" stopColor="#FCD34D" />
                </>
              ) : isManager ? (
                <>
                  <stop offset="0%" stopColor="#0284C7" />
                  <stop offset="50%" stopColor="#0EA5E9" />
                  <stop offset="100%" stopColor="#38BDF8" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#00C853" />
                  <stop offset="50%" stopColor="#00E676" />
                  <stop offset="100%" stopColor="#00F5D4" />
                </>
              )}
            </linearGradient>
            <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Squircle Plate */}
          <rect
            x="4"
            y="4"
            width="92"
            height="92"
            rx="24"
            fill="#0b101b"
            stroke={`url(#${gradId})`}
            strokeWidth="2.8"
            strokeOpacity="0.65"
          />

          {/* Geometric Shield Crest (Pure Graphic Emblem, No Letters) */}
          <polygon
            points="50,14 82,34 71,74 50,86 29,74 18,34"
            fill="#111827"
            stroke={`url(#${gradId})`}
            strokeWidth="2.2"
            strokeOpacity="0.55"
          />

          {/* Ambient Glow */}
          <circle
            cx="50"
            cy="50"
            r="24"
            fill={isAdmin ? '#F59E0B' : isManager ? '#0EA5E9' : '#10B981'}
            opacity="0.16"
            filter={`url(#${glowId})`}
          />

          {/* Ascending Market Pulse & Breakout Arrow */}
          <polyline
            points="21,58 38,58 46,38 56,62 67,33 77,33"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="5.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter={`url(#${glowId})`}
          />
          <polygon
            points="81,29 69,29 77,40"
            fill={accentColor}
          />
        </svg>
      </div>

      {/* Typography Brandmark */}
      {showText && (
        <div className="leading-tight">
          <div className={`font-black tracking-wide flex items-center space-x-1.5 whitespace-nowrap text-white ${textScale}`}>
            <span>FX TRADE</span>
            <span
              className={`text-[8px] sm:text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${badgeClasses}`}
            >
              {activeBadge}
            </span>
          </div>
          {subtitle && (
            <div className="hidden sm:block text-[9px] sm:text-[10px] text-gray-400 font-medium truncate max-w-[280px]">
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
