import { NextRequest, NextResponse } from 'next/server';
import { 
  getInventoryCountsAction, 
  createInventoryCountAction 
} from '@/actions/inventory-counts';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || undefined;
    const type = searchParams.get('type') || undefined;
    const search = searchParams.get('search') || undefined;

    const res = await getInventoryCountsAction({ status, type, search });
    return NextResponse.json(res);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: err.message?.includes('Unauthorized') ? 401 : 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as any;
    const res = await createInventoryCountAction(body);
    return NextResponse.json(res, { status: res.success ? 201 : 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: err.message?.includes('Unauthorized') ? 401 : 500 }
    );
  }
}
