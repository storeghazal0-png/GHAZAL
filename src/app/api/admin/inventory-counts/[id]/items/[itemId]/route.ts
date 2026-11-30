import { NextRequest, NextResponse } from 'next/server';
import { 
  updateInventoryCountItemAction, 
  removeInventoryCountItemAction 
} from '@/actions/inventory-counts';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const { itemId } = await params;
    const body = (await request.json()) as any;
    const res = await updateInventoryCountItemAction(itemId, body);
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: err.message?.includes('Unauthorized') ? 401 : 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const { itemId } = await params;
    const res = await removeInventoryCountItemAction(itemId);
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: err.message?.includes('Unauthorized') ? 401 : 500 }
    );
  }
}
