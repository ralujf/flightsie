'use client';

/**
 * Static fallback shown when WebGL 2 is unavailable or the Three.js scene
 * fails to initialise. Uses an inline SVG silhouette tinted with the resolved
 * livery colours and keeps every piece of model information readable.
 */
import type { AircraftLivery } from '@/lib/aircraft/model';
import styles from './AircraftViewer.module.css';

function channelLuminance(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hexLuminance(hex: string): number {
  const cleaned = hex.replace('#', '').padEnd(6, '0').slice(0, 6);
  const value = Number.parseInt(cleaned, 16);
  if (Number.isNaN(value)) return 0.5;
  return (
    0.2126 * channelLuminance((value >> 16) & 255) +
    0.7152 * channelLuminance((value >> 8) & 255) +
    0.0722 * channelLuminance(value & 255)
  );
}

export function AircraftSilhouette({
  livery,
  label,
}: {
  livery: AircraftLivery;
  label?: string;
}) {
  const ink = hexLuminance(livery.secondary) > 0.45 ? '#0B1B2E' : '#FFFFFF';
  const windowFill = '#0B1724';
  const windows = Array.from({ length: 15 }, (_, index) => ({
    x: 128 + index * 12.2,
    y: 84.2 - index * 0.2,
  }));

  return (
    <svg
      className={styles.fallbackArt}
      viewBox="0 0 360 180"
      role="img"
      aria-label={label ?? 'Static illustration of the aircraft'}
    >
      <defs>
        <linearGradient id="fs-fallback-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.24" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.22" />
        </linearGradient>
        <radialGradient id="fs-fallback-shadow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000000" stopOpacity="0.5" />
          <stop offset="1" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="186" cy="160" rx="152" ry="11" fill="url(#fs-fallback-shadow)" />

      {/* Far wing peeking out behind the fuselage */}
      <path d="M170 90 L198 62 L220 68 L206 94 Z" fill={livery.secondary} opacity="0.5" />

      {/* Tail fin behind the fuselage */}
      <g>
        <path
          d="M56 86 L84 30 C86 27 90 26 94 27 L114 35 L122 88 Z"
          fill={livery.secondary}
          stroke="rgba(255,255,255,0.2)"
          strokeWidth="1.2"
        />
        <path d="M63 76 L118 66 L119 73 L64 83 Z" fill={livery.accent} opacity="0.95" />
        <path d="M67 87 L117 79 L118 82 L68 90 Z" fill={ink} opacity="0.78" />
        <circle cx="93" cy="49" r="11.5" fill="none" stroke={ink} strokeWidth="3" opacity="0.92" />
        <path d="M86.5 52 L93 42.5 L99.5 52 L93 57 Z" fill={ink} opacity="0.92" />
        <path d="M89.5 51.5 L93 46.5 L96.5 51.5 L93 54 Z" fill={livery.accent} />
      </g>

      {/* Fuselage */}
      <path
        d="M22 103 C42 88 78 82 118 80 L286 76 C316 76 340 84 351 97 C340 107 314 112 282 112 L120 114 C80 114 44 110 22 103 Z"
        fill={livery.primary}
        stroke="rgba(255,255,255,0.3)"
        strokeWidth="1.4"
      />
      <path
        d="M24 103 C58 110 98 113 140 113 L284 111 C312 110 334 104 347 98 C332 108 308 114 280 114 L120 114 C82 114 48 110 24 103 Z"
        fill="#071321"
        opacity="0.3"
      />
      <path
        d="M22 103 C42 88 78 82 118 80 L286 76 C316 76 340 84 351 97 C340 107 314 112 282 112 L120 114 C80 114 44 110 22 103 Z"
        fill="url(#fs-fallback-body)"
      />

      {/* Cheatline */}
      <path d="M58 96 L347 90 L348 95 L60 102 Z" fill={livery.accent} opacity="0.95" />
      <path d="M60 104 L348 97 L348 99.2 L61 106.4 Z" fill={livery.secondary} opacity="0.72" />

      {/* Cabin windows */}
      {windows.map((win, index) => (
        <rect
          key={index}
          x={win.x}
          y={win.y}
          width="6"
          height="8"
          rx="3"
          fill={windowFill}
          opacity="0.92"
        />
      ))}

      {/* Cockpit glazing */}
      <path d="M308 82 L326 85.5 L332 92 L312 90 Z" fill={windowFill} opacity="0.95" />
      <path d="M334 86.5 L346 91 L344 95 L332 92.5 Z" fill={windowFill} opacity="0.85" />

      {/* Horizontal stabiliser */}
      <path
        d="M28 92 L78 81 L83 87 L40 100 Z"
        fill={livery.primary}
        stroke="rgba(255,255,255,0.25)"
        strokeWidth="1"
      />

      {/* Near wing with upturned tip */}
      <path
        d="M156 104 L236 96 L214 128 L206 138 L150 136 Z"
        fill={livery.primary}
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1"
      />
      <path d="M236 96 L244 82 L238 82 L228 100 Z" fill={livery.secondary} opacity="0.92" />
      <path d="M236 96 L244 82 L246 86 L238.5 98.5 Z" fill={livery.accent} />

      {/* Engine nacelle under the wing */}
      <path d="M180 110 L196 104 L199 109 L186 112 Z" fill={livery.secondary} opacity="0.85" />
      <path
        d="M162 107 L204 105 C213 105 218 109 218 114 C218 119 213 123 204 123 L162 123 Z"
        fill={livery.secondary}
        stroke="rgba(255,255,255,0.2)"
        strokeWidth="1"
      />
      <ellipse cx="163" cy="115" rx="4.6" ry="7.6" fill="#07111E" />
      <ellipse cx="163" cy="115" rx="4.6" ry="7.6" fill="none" stroke={livery.accent} strokeWidth="2" />

      {/* Navigation lights */}
      <circle cx="243" cy="82" r="2.2" fill="#2FE873" />
      <circle cx="27" cy="101" r="2" fill="#FF3D3D" />
    </svg>
  );
}

export interface ViewerFallbackProps {
  variant: 'unsupported' | 'error';
  message: string | null;
  livery: AircraftLivery;
  displayName: string;
  exact: boolean;
  liveryLabel: string;
  registration: string | null;
  onRetry?: () => void;
}

export function ViewerFallback({
  variant,
  message,
  livery,
  displayName,
  exact,
  liveryLabel,
  registration,
  onRetry,
}: ViewerFallbackProps) {
  const isUnsupported = variant === 'unsupported';
  return (
    <div className={styles.fallback}>
      <AircraftSilhouette livery={livery} label={`Static illustration of ${displayName}`} />
      <p className={styles.fallbackTitle}>
        {isUnsupported ? '3D preview is not available on this device' : "The 3D view couldn't start"}
      </p>
      <p className={styles.fallbackBody}>
        {isUnsupported
          ? 'This browser or device does not provide WebGL 2, so here is a static illustration of the aircraft instead.'
          : message && message.trim().length > 0
            ? message
            : 'Something went wrong while preparing the 3D renderer.'}
      </p>
      <ul className={styles.fallbackFacts}>
        <li>{displayName}</li>
        <li>{exact ? 'Type-exact model' : 'Representative placeholder'}</li>
        <li>{liveryLabel}</li>
        {registration ? <li>{registration}</li> : null}
      </ul>
      {!isUnsupported && onRetry ? (
        <button type="button" className={styles.retryBtn} onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}
