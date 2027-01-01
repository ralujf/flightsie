import type { Metadata } from 'next';
import { HistoryView } from '@/components/history/HistoryView';

export const metadata: Metadata = {
  title: 'History',
  description:
    'Flights you have opened in Flightsie, with a snapshot of what was known at the time. Stored on this device only.',
};

export default function HistoryPage() {
  return <HistoryView />;
}
