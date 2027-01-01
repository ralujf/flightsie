'use client';

/**
 * Flightsie 3D aircraft viewer.
 *
 * Client component that renders a procedural Three.js aircraft for the flight
 * being viewed, tinted with the recognised airline livery, inside an
 * accessible, responsive stage with orbit/zoom controls, keyboard support,
 * auto-rotation, fullscreen (native + CSS overlay fallback) and graceful
 * static fallbacks when WebGL 2 is unavailable or initialisation fails.
 *
 * The Three.js scene is loaded on demand (`import('./scene')`) so nothing
 * ships to the server or to devices that cannot render WebGL 2.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  NEUTRAL_LIVERY,
  formatRegistrationLabel,
  resolveAircraftModel,
  type AircraftLivery,
} from '@/lib/aircraft/model';
import { ViewerFallback } from './Fallback';
import { prefersReducedMotion, supportsWebGL2 } from './webgl';
import type { AircraftScene as AircraftSceneInstance } from './scene';
import styles from './AircraftViewer.module.css';

export interface AircraftViewerProps {
  typeCode: string | null;
  typeName?: string | null;
  callsign?: string | null;
  operator?: string | null;
  registration?: string | null;
  autoRotateDefault?: boolean;
  className?: string;
}

type ViewerStatus = 'loading' | 'ready' | 'error' | 'unsupported';

const FALLBACK_ERROR_MESSAGE = 'Something went wrong while preparing the 3D renderer.';

function IconRotate() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v4h-4" />
    </svg>
  );
}

function IconReset() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12a8 8 0 1 0 2.34-5.66" />
      <path d="M4 4v4h4" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconExpand() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 4H4v5" />
      <path d="M15 4h5v5" />
      <path d="M15 20h5v-5" />
      <path d="M9 20H4v-5" />
    </svg>
  );
}

function IconCollapse() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9h5V4" />
      <path d="M20 9h-5V4" />
      <path d="M20 15h-5v5" />
      <path d="M4 15h5v5" />
    </svg>
  );
}

export default function AircraftViewer({
  typeCode,
  typeName,
  callsign,
  operator,
  registration,
  autoRotateDefault = false,
  className,
}: AircraftViewerProps) {
  const spec = useMemo(
    () => resolveAircraftModel({ typeCode, callsign, operator, registration }),
    [typeCode, callsign, operator, registration],
  );
  const regLabel = useMemo(() => formatRegistrationLabel(registration), [registration]);
  const livery = spec.livery;
  const swatches: AircraftLivery = livery ?? NEUTRAL_LIVERY;
  const shownTypeName = (typeName ?? '').trim();
  const showTypeNameAlias =
    shownTypeName.length > 0 && shownTypeName.toLowerCase() !== spec.displayName.toLowerCase();

  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const expandButtonRef = useRef<HTMLButtonElement | null>(null);
  const controllerRef = useRef<AircraftSceneInstance | null>(null);
  const specRef = useRef(spec);
  const regRef = useRef(regLabel);
  specRef.current = spec;
  regRef.current = regLabel;

  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<ViewerStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [expanded, setExpanded] = useState(false); // CSS fixed-overlay fallback
  const [nativeFullscreen, setNativeFullscreen] = useState(false);

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const wasExpandedRef = useRef(false);

  const isExpanded = expanded || nativeFullscreen;

  // Initial auto-rotate honours the prop and prefers-reduced-motion.
  useEffect(() => {
    setAutoRotate(Boolean(autoRotateDefault) && !prefersReducedMotion());
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setAutoRotate(false);
    };
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    }
    return undefined;
  }, [autoRotateDefault]);

  // Create / tear down the Three.js scene (also used for Try again and for
  // rebuilding after a lost WebGL context is restored).
  useEffect(() => {
    let cancelled = false;
    let pending: AircraftSceneInstance | null = null;

    if (typeof window === 'undefined') return;

    setContextLost(false);
    setErrorMessage(null);

    if (!supportsWebGL2()) {
      setStatus('unsupported');
      return;
    }
    setStatus('loading');

    void (async () => {
      try {
        const mod = await import('./scene');
        if (cancelled) return;
        const host = hostRef.current;
        if (!host) return;
        const instance = new mod.AircraftScene(host, {
          onReady: () => {
            if (!cancelled) setStatus('ready');
          },
          onError: (message) => {
            if (!cancelled) {
              setErrorMessage(message);
              setStatus('error');
            }
          },
          onContextLost: () => {
            if (!cancelled) setContextLost(true);
          },
          onContextRestored: () => {
            if (!cancelled) {
              // Rebuild the renderer cleanly once the browser gives us a context back.
              setAttempt((value) => value + 1);
            }
          },
        });
        pending = instance;
        instance.init();
        instance.setAutoRotate(autoRotateRef.current);
        let appliedSpec = specRef.current;
        await instance.setAircraft(appliedSpec, regRef.current);
        // Livery assets load asynchronously; if the inputs changed while we
        // waited, build the latest aircraft before exposing the controller.
        while (!cancelled && specRef.current !== appliedSpec) {
          appliedSpec = specRef.current;
          await instance.setAircraft(appliedSpec, regRef.current);
        }
        if (cancelled) {
          instance.dispose();
          pending = null;
          return;
        }
        controllerRef.current = instance;
        pending = null;
      } catch (error) {
        if (cancelled) {
          pending?.dispose();
          pending = null;
          return;
        }
        controllerRef.current = null;
        try {
          pending?.dispose();
        } catch {
          /* ignore disposal problems after a failed init */
        }
        pending = null;
        setErrorMessage(
          error instanceof Error && error.message.trim().length > 0
            ? error.message
            : FALLBACK_ERROR_MESSAGE,
        );
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      const active = controllerRef.current;
      controllerRef.current = null;
      try {
        (active ?? pending)?.dispose();
      } catch {
        /* ignore */
      }
    };
  }, [attempt]);

  // Swap the aircraft model when the flight/type/livery inputs change,
  // without recreating the WebGL context.
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    void controller.setAircraft(spec, regLabel).catch((error: unknown) => {
      if (controllerRef.current !== controller) return;
      controllerRef.current = null;
      try {
        controller.dispose();
      } catch {
        /* ignore */
      }
      setErrorMessage(
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : FALLBACK_ERROR_MESSAGE,
      );
      setStatus('error');
    });
  }, [spec, regLabel]);

  // Keep the scene's auto-rotation flag in sync with the toggle.
  useEffect(() => {
    controllerRef.current?.setAutoRotate(autoRotate);
  }, [autoRotate, status]);

  // Track native fullscreen changes (the browser handles Escape itself).
  useEffect(() => {
    const onChange = () => {
      setNativeFullscreen(Boolean(rootRef.current && document.fullscreenElement === rootRef.current));
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Resize the renderer after entering / leaving expanded presentation.
  useEffect(() => {
    const id = requestAnimationFrame(() => controllerRef.current?.resize());
    return () => cancelAnimationFrame(id);
  }, [isExpanded]);

  // Return focus to the expand button when leaving expanded mode.
  useEffect(() => {
    if (isExpanded) {
      wasExpandedRef.current = true;
      return;
    }
    if (wasExpandedRef.current) {
      wasExpandedRef.current = false;
      expandButtonRef.current?.focus({ preventScroll: true });
    }
  }, [isExpanded]);

  // CSS-overlay fullscreen: lock body scroll and close on Escape.
  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  const toggleAutoRotate = useCallback(() => {
    setAutoRotate((value) => !value);
  }, []);

  const handleReset = useCallback(() => {
    controllerRef.current?.resetView(prefersReducedMotion());
  }, []);

  const handleRetry = useCallback(() => {
    setErrorMessage(null);
    setStatus('loading');
    setAttempt((value) => value + 1);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const root = rootRef.current;
    if (!root) return;
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (typeof document !== 'undefined' && document.fullscreenElement === root) {
      try {
        await document.exitFullscreen();
      } catch {
        /* ignore */
      }
      return;
    }
    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen();
        return;
      } catch {
        /* fall through to the CSS overlay */
      }
    }
    setExpanded(true);
  }, [expanded]);

  const handleKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      typeof target.closest === 'function' &&
      target.closest('button, a, input, select, textarea')
    ) {
      return;
    }
    const key = event.key;
    if (key === 'Escape') {
      if (expandedRef.current) {
        event.preventDefault();
        setExpanded(false);
      }
      return;
    }
    const controller = controllerRef.current;
    if (!controller) return;
    switch (key) {
      case 'ArrowLeft':
        event.preventDefault();
        controller.orbitBy(0.18, 0);
        break;
      case 'ArrowRight':
        event.preventDefault();
        controller.orbitBy(-0.18, 0);
        break;
      case 'ArrowUp':
        event.preventDefault();
        controller.orbitBy(0, -0.12);
        break;
      case 'ArrowDown':
        event.preventDefault();
        controller.orbitBy(0, 0.12);
        break;
      case '+':
      case '=':
        event.preventDefault();
        controller.zoomBy(0.88);
        break;
      case '-':
      case '_':
        event.preventDefault();
        controller.zoomBy(1 / 0.88);
        break;
      case 'r':
      case 'R':
        event.preventDefault();
        controller.resetView(prefersReducedMotion());
        break;
      case 'a':
      case 'A':
        event.preventDefault();
        setAutoRotate((value) => !value);
        break;
      default:
        break;
    }
  }, []);

  // Clicking on the stage focuses the viewer so keyboard controls work right away.
  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      typeof target.closest === 'function' &&
      target.closest('button, a, input, select, textarea')
    ) {
      return;
    }
    const root = rootRef.current;
    if (root && document.activeElement !== root) {
      root.focus({ preventScroll: true });
    }
  }, []);

  const showCanvas = status === 'loading' || status === 'ready';
  const dimsText = `${spec.dimensionsM.length.toFixed(1)} m long · ${spec.dimensionsM.wingspan.toFixed(1)} m span · ${spec.dimensionsM.height.toFixed(1)} m tall`;
  const liveryLabel = livery ? `${livery.name} livery` : 'Representative livery';
  const rootClassName = [styles.root, expanded ? styles.rootExpanded : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  const ariaLabel = `${spec.displayName} interactive 3D viewer. Press arrow keys to orbit, plus and minus to zoom, R to reset the view, and A to toggle auto-rotation.`;

  return (
    <div
      ref={rootRef}
      className={rootClassName}
      role="application"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
    >
      <div className={styles.stage}>
        <div className={styles.backdrop} aria-hidden="true" />
        <div ref={hostRef} className={styles.host} />

        {!showCanvas ? (
          <ViewerFallback
            variant={status === 'unsupported' ? 'unsupported' : 'error'}
            message={errorMessage}
            livery={swatches}
            displayName={spec.displayName}
            exact={spec.exact}
            liveryLabel={liveryLabel}
            registration={regLabel}
            onRetry={status === 'error' ? handleRetry : undefined}
          />
        ) : null}

        {/* Top-left model badges */}
        <div className={styles.badges}>
          <div className={styles.badgeRow}>
            <span className={styles.modelBadge}>{spec.displayName}</span>
            <span className={`${styles.chip} ${spec.exact ? styles.chipExact : styles.chipRep}`}>
              {spec.exact ? 'Type-exact' : 'Representative'}
            </span>
            <span className={styles.chip}>
              <span
                className={styles.swatch}
                style={{
                  background: `linear-gradient(135deg, ${swatches.primary} 0 46%, ${swatches.secondary} 54% 100%)`,
                }}
                aria-hidden="true"
              />
              {liveryLabel}
            </span>
            {regLabel ? (
              <span className={`${styles.chip} ${styles.regChip}`}>{regLabel}</span>
            ) : null}
          </div>
          {showTypeNameAlias ? <span className={styles.typeName}>{shownTypeName}</span> : null}
        </div>

        {/* Top-right controls */}
        <div className={styles.controls}>
          {status === 'ready' ? (
            <>
              <button
                type="button"
                className={styles.controlBtn}
                onClick={toggleAutoRotate}
                aria-pressed={autoRotate}
                aria-label={autoRotate ? 'Stop auto-rotation' : 'Start auto-rotation'}
                title="Auto-rotate (A)"
              >
                <IconRotate />
              </button>
              <button
                type="button"
                className={styles.controlBtn}
                onClick={handleReset}
                aria-label="Reset camera view"
                title="Reset view (R)"
              >
                <IconReset />
              </button>
            </>
          ) : null}
          <button
            ref={expandButtonRef}
            type="button"
            className={styles.controlBtn}
            onClick={toggleFullscreen}
            aria-pressed={isExpanded}
            aria-label={isExpanded ? 'Exit fullscreen viewer' : 'Expand viewer to fullscreen'}
            title={isExpanded ? 'Exit fullscreen (Esc)' : 'Expand to fullscreen'}
          >
            {isExpanded ? <IconCollapse /> : <IconExpand />}
          </button>
        </div>

        {!spec.exact && showCanvas ? (
          <span className={styles.repBadge}>Representative 3D model</span>
        ) : null}

        {status === 'loading' && !contextLost ? (
          <div className={styles.loading} role="status" aria-live="polite">
            <span className={styles.spinner} aria-hidden="true" />
            <span>Preparing 3D model…</span>
          </div>
        ) : null}

        {contextLost && showCanvas ? (
          <div className={`${styles.loading} ${styles.loadingStatic}`} role="status" aria-live="polite">
            <span className={styles.spinner} aria-hidden="true" />
            <span>3D graphics were interrupted. Restoring the viewer…</span>
          </div>
        ) : null}

        {status === 'ready' && !contextLost ? (
          <p className={styles.hint}>Drag to orbit · Scroll or pinch to zoom</p>
        ) : null}

        <span className={styles.srOnly} role="status" aria-live="polite">
          {status === 'ready' ? `${spec.displayName} 3D model ready.` : ''}
        </span>
      </div>

      <div className={styles.footer}>
        <p className={styles.note}>{spec.note}</p>
        <span
          className={styles.dims}
          title={
            spec.exact
              ? 'Published dimensions (approximate, in metres)'
              : 'Representative placeholder dimensions (in metres)'
          }
        >
          {dimsText}
        </span>
        <p className={styles.credit}>
          Procedural geometry · {livery ? `${livery.name} marks via Soaring Symbols / pics.avs.io` : 'house livery'} · airline
          marks identify their owners and imply no endorsement.
        </p>
      </div>
    </div>
  );
}
