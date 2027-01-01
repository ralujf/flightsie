import type { Metadata } from 'next';
import { Suspense } from 'react';
import FlightDetailClient from './FlightDetailClient';
import { FlightLoadingSkeleton } from './FlightStates';

export const metadata: Metadata = {
  title: 'Flight details',
  description:
    'Live ADS-B telemetry, route and aircraft model for a flight tracked with Flightsie.',
};

export default function FlightDetailPage() {
  return (
    <Suspense fallback={<FlightLoadingSkeleton />}>
      <FlightDetailClient />
    </Suspense>
  );
}
