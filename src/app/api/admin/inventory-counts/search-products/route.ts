import { NextRequest, NextResponse } from 'next/server';
import { searchCatalogProductsForInventoryAction } from '@/actions/inventory-counts';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q') || '';
    const res = await searchCatalogProductsForInventoryAction(q);
    return NextResponse.json(res);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || 'Internal Server Error' },
      { status: err.message?.includes('Unauthorized') ? 401 : 500 }
    );
  }
}
