import { NextResponse } from 'next/server';
import { getSystemStorageBreakdownAction } from '@/actions/system-resources';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const result = await getSystemStorageBreakdownAction();
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json({
      buckets: result.buckets,
      largestFiles: result.largestFiles,
      totalFiles: result.totalFiles,
      totalBytes: result.totalBytes,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
