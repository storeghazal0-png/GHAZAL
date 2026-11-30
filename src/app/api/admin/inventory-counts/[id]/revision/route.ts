import { NextRequest, NextResponse } from 'next/server';
import { createInventoryCountRevisionAction } from '@/actions/inventory-counts';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const res = await createInventoryCountRevisionAction(id);
    return NextResponse.json(res, { status: res.success ? 201 : 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: err.message?.includes('Unauthorized') ? 401 : 500 }
    );
  }
}
