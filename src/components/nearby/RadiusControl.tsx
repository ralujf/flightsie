'use client';

import { RADIUS_MAX_KM, RADIUS_MIN_KM, RADIUS_PRESETS_KM } from '@/lib/constants';
import styles from './RadiusControl.module.css';

export interface RadiusControlProps {
  value: number;
  onChange: (radiusKm: number) => void;
}

const SLIDER_ID = 'nearby-radius-slider';

export function RadiusControl({ value, onChange }: RadiusControlProps) {
  return (
    <section className={styles.wrap} aria-labelledby="nearby-radius-heading">
      <div className={styles.head}>
        <span id="nearby-radius-heading" className={styles.label}>
          Search radius
        </span>
        <output htmlFor={SLIDER_ID} className={styles.value}>
          {value} km
        </output>
      </div>

      <div className={styles.presets} role="group" aria-label="Radius presets">
        {RADIUS_PRESETS_KM.map((preset) => {
          const active = value === preset;
          return (
            <button
              key={preset}
              type="button"
              className={`${styles.preset} ${active ? styles.presetActive : ''}`}
              aria-pressed={active}
              onClick={() => onChange(preset)}
            >
              {preset} km
            </button>
          );
        })}
      </div>

      <div className={styles.sliderRow}>
        <span className={styles.scale} aria-hidden="true">
          {RADIUS_MIN_KM}
        </span>
        <input
          id={SLIDER_ID}
          className={styles.slider}
          type="range"
          min={RADIUS_MIN_KM}
          max={RADIUS_MAX_KM}
          step={1}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label="Search radius in kilometres"
          aria-valuetext={`${value} kilometres`}
        />
        <span className={styles.scale} aria-hidden="true">
          {RADIUS_MAX_KM} km
        </span>
      </div>
    </section>
  );
}
