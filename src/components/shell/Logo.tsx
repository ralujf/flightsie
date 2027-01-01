import Link from 'next/link';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="brand" aria-label="Flightsie home">
      <span className="brandMark" aria-hidden="true">
        <svg viewBox="0 0 40 40" role="presentation">
          <defs>
            <linearGradient id="brand-gradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#7be0ff" />
              <stop offset="0.55" stopColor="#2bb7f0" />
              <stop offset="1" stopColor="#ffb454" />
            </linearGradient>
          </defs>
          <circle cx="20" cy="20" r="19" fill="url(#brand-gradient)" opacity="0.16" />
          <circle cx="20" cy="20" r="17.5" fill="none" stroke="url(#brand-gradient)" strokeWidth="1.6" />
          <path
            d="M20 7.4c1.1 0 2 .9 2 2v5.2l9.8 5.6v2.3l-9.8-2.9v5.3l2.9 2.2v1.7L20 27.1l-4.9 1.7v-1.7l2.9-2.2v-5.3l-9.8 2.9v-2.3l9.8-5.6V9.4c0-1.1.9-2 2-2Z"
            fill="url(#brand-gradient)"
          />
        </svg>
      </span>
      {!compact && (
        <span className="brandText">
          <span className="brandName">Flightsie</span>
          <span className="brandTag">Overhead, up close.</span>
        </span>
      )}
    </Link>
  );
}
