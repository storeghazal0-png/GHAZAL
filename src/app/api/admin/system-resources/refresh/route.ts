import { NextResponse } from 'next/server';
import { getSystemResourcesOverviewAction } from '@/actions/system-resources';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const result = await getSystemResourcesOverviewAction(true);
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'تم تحديث البيانات قسرياً بنجاح',
      overview: result.overview,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
