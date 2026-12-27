import { useId } from 'react';

export function TwiggyLogo({ className = 'h-9 w-9' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `tgBg-${uid}`;
  const rimId = `tgRim-${uid}`;
  const lampId = `tgLamp-${uid}`;
  const sparkId = `tgSpark-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#221C17" />
          <stop offset="100%" stopColor="#0E0D0B" />
        </linearGradient>
        <linearGradient id={rimId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF6B2B" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
        <linearGradient id={lampId} x1="14" y1="26" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF8A54" />
          <stop offset="55%" stopColor="#FF6B2B" />
          <stop offset="100%" stopColor="#EA580C" />
        </linearGradient>
        <linearGradient id={sparkId} x1="36" y1="10" x2="52" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
      </defs>

      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill={`url(#${bgId})`}
        stroke={`url(#${rimId})`}
        strokeWidth="2.2"
      />

      {/* MCP Dispatch Orbit Arc */}
      <path
        d="M15 24 A19 19 0 0 1 39 13"
        stroke="#10B981"
        strokeWidth="2"
        strokeLinecap="round"
        strokeOpacity="0.75"
      />

      {/* Top Finial */}
      <circle cx="31" cy="21.5" r="2.8" fill="#F59E0B" />

      {/* Hybrid Food Cloche + Genie Lamp Dome */}
      <path
        d="M12.5 34.5 C16.5 34.5 19 30.5 22.5 27.5 C25 25.3 28 24.5 31 24.5 C39.5 24.5 46 30.5 47 38.5 L19 38.5 C17.5 36.2 15.2 35 12.5 34.5 Z"
        fill={`url(#${lampId})`}
      />

      {/* Handle Curl */}
      <path
        d="M46.5 33 C51.5 32.5 52.5 38.5 47 39.5"
        stroke="#F59E0B"
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Platter Rim & Base */}
      <rect x="17" y="40.5" width="31" height="4" rx="2" fill="#F6F2EB" />
      <path
        d="M23 47 C23 47 26.5 51 32.5 51 C38.5 51 42 47 42 47 Z"
        fill="#FF6B2B"
        fillOpacity="0.85"
      />

      {/* 4-Point AI Genie Spark */}
      <path
        d="M45 10 L46.7 15.3 L52 17 L46.7 18.7 L45 24 L43.3 18.7 L38 17 L43.3 15.3 Z"
        fill={`url(#${sparkId})`}
      />
    </svg>
  );
}
