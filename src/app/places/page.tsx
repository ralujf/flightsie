import type { Metadata } from 'next';
import { PlacesClient } from './PlacesClient';

export const metadata: Metadata = {
  title: 'Saved places',
  description:
    'Save reference points with a 5–50 km radius and switch the nearby flight reference in one tap.',
};

export default function PlacesPage() {
  return <PlacesClient />;
}
