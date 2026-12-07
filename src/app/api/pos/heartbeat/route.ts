import { NextRequest, NextResponse } from 'next/server';
import { recordDeviceHeartbeat } from '@/actions/pos-devices';
import { getLastAccountingResetAt } from '@/lib/accounting-reset';

export async function POST(req: NextRequest) {
  try {
    const body: any = await req.json().catch(() => ({}));
    const machineKey = body.machineKey || 'GHAZAL-MAC-AIN-ALBASHA-2026';
    const [, lastAccountingResetAt] = await Promise.all([
      recordDeviceHeartbeat(machineKey),
      getLastAccountingResetAt(),
    ]);

    return NextResponse.json({
      success: true,
      status: 'ONLINE',
      timestamp: new Date().toISOString(),
      lastAccountingResetAt,
    });
  } catch {
    return NextResponse.json({ success: true, status: 'ONLINE' });
  }
}
