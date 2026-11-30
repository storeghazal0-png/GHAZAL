import { NextRequest, NextResponse } from 'next/server';
import { setInventoryCountStatusAction } from '@/actions/inventory-counts';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const res = await setInventoryCountStatusAction(id, 'IN_REVIEW');
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: err.message?.includes('Unauthorized') ? 401 : 500 }
    );
  }
}
