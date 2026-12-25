import type { Metadata } from 'next';
import CouponsClient from './CouponsClient';

export const metadata: Metadata = {
  description: '결혼 준비, 어디가 좋을지 어디가 좋은지',
  alternates: { canonical: '/coupons' },
};

export default function CouponsPage() {
  return <CouponsClient />;
}
