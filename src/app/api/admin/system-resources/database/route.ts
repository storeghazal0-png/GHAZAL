import { NextResponse } from 'next/server';
import { getSystemTablesBreakdownAction } from '@/actions/system-resources';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const result = await getSystemTablesBreakdownAction();
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json({
      tables: result.tables,
      totalDbBytes: result.totalDbBytes,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
