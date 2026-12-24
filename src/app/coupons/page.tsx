import type { Metadata } from 'next';
import CouponsClient from './CouponsClient';

export const metadata: Metadata = {
  title: '받은 쿠폰',
  description: 'All That Planner · 올댓플래너에서 받은 제휴 매장 쿠폰을 한눈에 확인하는 페이지입니다.',
  alternates: { canonical: '/coupons' },
};

export default function CouponsPage() {
  return <CouponsClient />;
}
