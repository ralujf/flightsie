import type { Metadata, Viewport } from 'next';
import { APP_DESCRIPTION, APP_NAME } from '@/lib/constants';
import { SiteHeader } from '@/components/shell/SiteHeader';
import { BottomNav } from '@/components/shell/BottomNav';
import { PwaManager } from '@/components/pwa/PwaManager';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://flightsie.vercel.app'),
  title: {
    default: 'Flightsie — Overhead flights in 3D',
    template: '%s · Flightsie',
  },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: APP_NAME,
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'Flightsie — Overhead flights in 3D',
    description: APP_DESCRIPTION,
    type: 'website',
    siteName: APP_NAME,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#060b14',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skipLink">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="appMain">
          {children}
        </main>
        <BottomNav />
        <PwaManager />
      </body>
    </html>
  );
}
