import { NextResponse } from 'next/server';
import { getVendorById } from '@/lib/vendors';

export const dynamic = 'force-dynamic';

/**
 * GET /api/vendors/[id]
 * 관리자 페이지(/admin → 업체 관리)가 기존 매장을 수정할 때 현재 정보를 불러오는 읽기 전용 API.
 * 정적 JSON(src/data)에 있는 공개 매장 정보 그대로를 돌려줍니다 (없으면 vendor: null).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = getVendorById(id) ?? null;
  return NextResponse.json({ vendor }, { headers: { 'Cache-Control': 'public, max-age=300' } });
}
