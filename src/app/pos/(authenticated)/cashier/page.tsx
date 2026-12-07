import React from 'react';
import { requirePermission, getEmployeePermissions } from '@/lib/dal';
import { prisma } from '@/lib/db';
import { POSCashierWorkspace } from '@/components/POSCashierWorkspace';
import { getLivePOSCatalog } from '@/actions/pos';
import { getPrintingSettings } from '@/actions/admin-pos';

export const dynamic = 'force-dynamic';

export default async function POSCashierPage() {
  // 1. Authorize permission (session is React-cached with layout.tsx)
  const session = await requirePermission('pos:access');
  const employeeId = session.employeeId;

  const employee = session.employee || {
    id: employeeId,
    name: 'كاشير غزل (عين الباشا)',
    email: 'cashier@ghazal.jo',
    role: { name: 'CASHIER' }
  };

  // 2. Fetch permissions, live catalog, printing settings, and targeted POS site settings in parallel
  const [activePermissions, liveCatalogRes, printingSettings, settingsRecords] = await Promise.all([
    getEmployeePermissions(employeeId),
    getLivePOSCatalog(),
    getPrintingSettings(),
    prisma.siteSettings.findMany({
      where: {
        key: {
          in: [
            'tax_enabled',
            'tax_rate',
            'prices_include_tax',
            'pos_settings',
            'ghazal_pos_quick_codes'
          ]
        }
      }
    }).catch(() => [] as { key: string; value: string }[])
  ]);

  const hasOrdersViewPermission = activePermissions.includes('pos.orders.view') || activePermissions.includes('manage:orders') || activePermissions.includes('pos:access');
  const hasOrdersManagePermission = activePermissions.includes('pos.orders.manage') || activePermissions.includes('manage:orders') || activePermissions.includes('pos:access');
  const combinedProducts = liveCatalogRes.products || [];

  const settingsMap = new Map(settingsRecords.map(s => [s.key, s.value]));

  const taxEnabled = settingsMap.get('tax_enabled') === 'true';
  const taxRate = parseFloat(settingsMap.get('tax_rate') || '0');
  const pricesIncludeTax = settingsMap.get('prices_include_tax') !== 'false';

  let initialQuickCodes: any[] = [];
  const quickCodesRaw = settingsMap.get('ghazal_pos_quick_codes');
  if (quickCodesRaw) {
    try {
      const parsedCodes = JSON.parse(quickCodesRaw);
      if (Array.isArray(parsedCodes)) initialQuickCodes = parsedCodes;
    } catch {}
  }

  // Load custom JSON-backed POS settings
  const posSettingsRaw = settingsMap.get('pos_settings');
  let posSettings = {
    requireShiftToSell: false,
    defaultIdleLockSeconds: 60,
    allowManagerOverride: true,
    posIdleEnabled: true,
    posIdleTimeoutMinutes: 1,
    posIdleShowClock: true,
    posIdleShowDate: true,
    posIdleRequirePin: false,
    posIdleMessageAr: 'انقر للمتابعة',
    posIdleMessageEn: 'Click to continue',
    posSessionLifetimeHours: 15
  };
  if (posSettingsRaw) {
    try {
      const parsed = JSON.parse(posSettingsRaw);
      posSettings = {
        ...posSettings,
        ...parsed,
        requireShiftToSell: false, // Enforce sales per account without shifts
        posIdleTimeoutMinutes: 1, // Enforce 1 minute idle screensaver per user requirement
        defaultIdleLockSeconds: 60
      };
    } catch {}
  }

  // 3. Calculate absolute session expiry time based on posSessionLifetimeHours
  const rawDate = (session as any)?.createdAt || new Date();
  const sessionCreatedAt = new Date(rawDate);
  const hours = Number(posSettings?.posSessionLifetimeHours) || 15;
  const lifetimeMs = hours * 60 * 60 * 1000;

  let sessionExpiresAt = new Date().toISOString();
  if (sessionCreatedAt instanceof Date && !isNaN(sessionCreatedAt.getTime())) {
    try {
      const expiresDate = new Date(sessionCreatedAt.getTime() + lifetimeMs);
      if (!isNaN(expiresDate.getTime())) {
        sessionExpiresAt = expiresDate.toISOString();
      }
    } catch {}
  }

  return (
    <div className="h-full bg-[var(--color-ivory-100)]">
      <POSCashierWorkspace
        products={combinedProducts}
        settings={{
          taxEnabled,
          taxRate,
          pricesIncludeTax,
          ...posSettings
        }}
        initialPrintingSettings={printingSettings}
        initialQuickCodes={initialQuickCodes}
        cashierName={employee.name}
        sessionExpiresAt={sessionExpiresAt}
        hasOrdersViewPermission={hasOrdersViewPermission}
        hasOrdersManagePermission={hasOrdersManagePermission}
      />
    </div>
  );
}
