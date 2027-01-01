'use client';

import { useEffect, useState } from 'react';
import styles from './PwaManager.module.css';

export function PwaManager() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    setOffline(!navigator.onLine);
    const goOnline = () => setOffline(false);
    const goOffline = () => setOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);

    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      const register = () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {
          // The app remains fully usable without service-worker support.
        });
      };
      if (document.readyState === 'complete') register();
      else window.addEventListener('load', register, { once: true });
    }

    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className={styles.offline} role="status" aria-live="polite">
      <span className={styles.dot} aria-hidden="true" />
      You&apos;re offline — showing last saved data where available.
    </div>
  );
}
