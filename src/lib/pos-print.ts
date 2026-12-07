'use client';

import {
  normalizePrintingSettings,
  PrintingSettingsRecord,
} from '@/lib/printing-settings';
import {
  ReceiptRenderData,
  renderReceiptHtmlDocument,
} from '@/lib/receipt-renderer';
import { printReceiptHtmlDocument } from '@/components/UnifiedReceiptPreview';

export interface DesktopPrintDispatchInput {
  settings: PrintingSettingsRecord;
  renderData: ReceiptRenderData;
  /** Optional raw receipt fields from POS checkout or history record */
  rawReceipt?: {
    invoiceNumber?: string;
    reference?: string;
    cashierName?: string;
    createdAt?: string;
    items?: Array<{
      name: string;
      shade?: string | null;
      quantity: number;
      unitPrice?: number;
      unitPriceFils?: number;
      total?: number;
      totalFils?: number;
    }>;
    subtotal?: number;
    taxAmount?: number;
    discount?: number;
    total?: number;
    paymentMethod?: string;
    amountTendered?: number;
    changeDue?: number;
  };
}

export interface DesktopPrintResult {
  success: boolean;
  usedDesktop: boolean;
  printerName?: string;
  error?: string;
}

const THERMAL_PRINTER_KEYWORDS = [
  'xp-80',
  'xprinter',
  'pos',
  'thermal',
  'receipt',
  '80mm',
  '58mm',
  'rp-',
  'zj-',
  'epson',
  'star',
  'bixolon',
  'citizen',
  'rongta',
  'حرارية',
  'طابعة',
];

let cachedLogoDataUrl: string | null = null;
let cachedPrinters: { fetchedAt: number; list: any[] } | null = null;

/**
 * Resolves relative `/logo.png` once into an inline data URL so Electron's
 * `data:text/html` print window renders the logo reliably even offline.
 */
async function resolveLogoForOfflinePrint(
  settings: PrintingSettingsRecord
): Promise<PrintingSettingsRecord> {
  if (
    !settings.showShopLogo ||
    (settings.logoMonochrome && settings.logoMonochromeDataUrl) ||
    !settings.logoUrl ||
    !settings.logoUrl.startsWith('/') ||
    typeof window === 'undefined'
  ) {
    return settings;
  }

  if (cachedLogoDataUrl) {
    return {
      ...settings,
      logoUrl: cachedLogoDataUrl,
    };
  }

  try {
    const resp = await Promise.race([
      fetch(settings.logoUrl),
      new Promise<Response>((_, reject) =>
        setTimeout(() => reject(new Error('logo timeout')), 1500)
      ),
    ]);
    if (resp.ok) {
      const blob = await resp.blob();
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(blob);
      });
      if (dataUrl.startsWith('data:')) {
        cachedLogoDataUrl = dataUrl;
        return { ...settings, logoUrl: dataUrl };
      }
    }
  } catch {
    // Fall back to absolute origin URL in renderReceiptHtmlDocument
  }

  return settings;
}

/**
 * Resolves an installed Windows printer name from `electronAPI.getPrinters()`,
 * falling back to thermal printer heuristics or the Windows default printer if
 * the configured name (e.g. "XP-80C") is absent or named differently.
 */
export async function resolveDesktopPrinterName(
  electronAPI: any,
  configuredName?: string
): Promise<string | undefined> {
  if (!electronAPI?.getPrinters) return configuredName;

  try {
    const now = Date.now();
    let printers: any[] = [];
    if (cachedPrinters && now - cachedPrinters.fetchedAt < 30_000) {
      printers = cachedPrinters.list;
    } else {
      const res = await Promise.race([
        electronAPI.getPrinters(),
        new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 1500)),
      ]);
      if (Array.isArray(res) && res.length > 0) {
        printers = res;
        cachedPrinters = { fetchedAt: now, list: res };
      }
    }

    if (printers.length === 0) return configuredName;

    const target = (configuredName || '').trim().toLowerCase();
    if (target) {
      const exact = printers.find(
        (p) => String(p?.name || '').trim().toLowerCase() === target
      );
      if (exact?.name) return exact.name;

      const partial = printers.find((p) =>
        String(p?.name || '').trim().toLowerCase().includes(target)
      );
      if (partial?.name) return partial.name;
    }

    const thermal = printers.find((p) => {
      const n = String(p?.name || '').toLowerCase();
      const d = String(p?.description || '').toLowerCase();
      return THERMAL_PRINTER_KEYWORDS.some((kw) => n.includes(kw) || d.includes(kw));
    });
    if (thermal?.name) return thermal.name;

    const def = printers.find((p) => p?.isDefault);
    if (def?.name) return def.name;

    return printers[0]?.name || configuredName;
  } catch {
    return configuredName;
  }
}

/**
 * Dispatches thermal receipt printing cleanly across both the already-installed
 * GHAZAL POS Desktop EXE (`window.electronAPI.printReceipt`) and standard browsers.
 */
export async function printReceiptUnified({
  settings: rawSettings,
  renderData,
  rawReceipt,
}: DesktopPrintDispatchInput): Promise<DesktopPrintResult> {
  const settings = normalizePrintingSettings(rawSettings);
  const assetBaseUrl = typeof window !== 'undefined' ? window.location.origin : undefined;

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    // Only wait briefly for fonts when a web font is actually selected
    const fontWaitMs = renderReceiptHtmlDocument(settings, renderData).diagnostics.usesWebFont
      ? 1800
      : 150;
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, fontWaitMs)),
    ]);
  }

  const electronAPI = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;

  // "web-print" (Unified Web Print) must always render through the same hidden-iframe
  // + window.print() path used by the live preview, matching it 1:1 — even inside the
  // installed Desktop EXE. Routing it through electronAPI.printReceipt instead (as a
  // forced 'windows-silent') sends it through a brand-new, isolated Electron print
  // window with different default page/margin handling, producing a different shape
  // than the preview. Only the EXE-specific engines actually need electronAPI.
  const isExeSpecificEngine =
    settings.printEngine === 'windows-normal' ||
    settings.printEngine === 'windows-silent' ||
    settings.printEngine === 'escpos';

  // 1. Installed Desktop EXE engines: route through electronAPI.printReceipt so prints
  //    go directly to the Windows thermal printer (XP-80C / default) instead of
  //    getting swallowed by a hidden browser iframe.
  if (electronAPI?.printReceipt && isExeSpecificEngine) {
    const offlineReadySettings = await resolveLogoForOfflinePrint(settings);
    const rendered = renderReceiptHtmlDocument(offlineReadySettings, renderData, {
      assetBaseUrl,
    });

    const resolvedPrinter = await resolveDesktopPrinterName(
      electronAPI,
      offlineReadySettings.printerName
    );

    // isExeSpecificEngine guarantees this is one of the engines the EXE understands.
    const effectiveEngine = offlineReadySettings.printEngine;

    const desktopItems = rawReceipt?.items
      ? rawReceipt.items.map((it) => {
          const qty = Number(it.quantity || 1);
          const unitFils = Number(it.unitPrice ?? it.unitPriceFils ?? (it as any).price ?? 0);
          return {
            name: String(it.name || ''),
            shade: it.shade ?? null,
            quantity: qty,
            unitPriceFils: unitFils,
            totalFils: Number(it.total ?? it.totalFils ?? unitFils * qty),
          };
        })
      : renderData.items.map((it) => ({
          name: it.name,
          shade: it.variantLabel ?? null,
          quantity: it.quantity,
          unitPriceFils: it.unitPriceFils,
          totalFils: it.lineTotalFils,
        }));

    const buildPayload = (engineOverride: string) => ({
      invoiceNumber: rawReceipt?.invoiceNumber || renderData.invoiceNumber || renderData.reference,
      reference: rawReceipt?.reference || renderData.reference,
      cashierName: rawReceipt?.cashierName || renderData.cashierName,
      date:
        new Date(rawReceipt?.createdAt || renderData.createdAtIso || Date.now()).toLocaleDateString(
          'ar-JO-u-nu-latn'
        ) +
        ' ' +
        new Date(rawReceipt?.createdAt || renderData.createdAtIso || Date.now()).toLocaleTimeString(
          'ar-JO-u-nu-latn',
          { hour: '2-digit', minute: '2-digit' }
        ),
      items: desktopItems,
      subtotalFils: Number(rawReceipt?.subtotal ?? renderData.subtotalFils ?? 0),
      taxFils: Number(rawReceipt?.taxAmount ?? 0),
      discountFils: Number(rawReceipt?.discount ?? renderData.discountFils ?? 0),
      grossTotalFils: Number(rawReceipt?.total ?? renderData.finalTotalFils ?? 0),
      paymentMethod: rawReceipt?.paymentMethod || renderData.paymentMethodCode || 'CASH',
      amountTenderedFils: rawReceipt?.amountTendered,
      changeDueFils: rawReceipt?.changeDue,
      renderedHtml: rendered.documentHtml,
      settingsVersion: offlineReadySettings.version,
      settings: {
        ...offlineReadySettings,
        printerName: resolvedPrinter || offlineReadySettings.printerName,
        printEngine: engineOverride,
      },
    });

    try {
      const firstResult = await electronAPI.printReceipt(buildPayload(effectiveEngine));
      if (firstResult?.success) {
        return { success: true, usedDesktop: true, printerName: resolvedPrinter };
      }

      // If silent thermal printing failed on this driver/device, retry once with Windows print dialog
      if (effectiveEngine !== 'windows-normal') {
        const dialogResult = await electronAPI.printReceipt(buildPayload('windows-normal'));
        if (dialogResult?.success) {
          return { success: true, usedDesktop: true, printerName: resolvedPrinter };
        }
        return {
          success: false,
          usedDesktop: true,
          printerName: resolvedPrinter,
          error: dialogResult?.error || firstResult?.error || 'تعذر إرسال الفاتورة للطابعة',
        };
      }

      return {
        success: false,
        usedDesktop: true,
        printerName: resolvedPrinter,
        error: firstResult?.error || 'تعذر إرسال الفاتورة للطابعة',
      };
    } catch (err: any) {
      return {
        success: false,
        usedDesktop: true,
        printerName: resolvedPrinter,
        error: err?.message || 'حدث خطأ أثناء الاتصال بالطابعة',
      };
    }
  }

  // 2. Standard web browser path
  const rendered = renderReceiptHtmlDocument(settings, renderData, { assetBaseUrl });
  const ok = await printReceiptHtmlDocument(rendered.documentHtml);
  return {
    success: ok,
    usedDesktop: false,
    error: ok ? undefined : 'تعذر فتح نافذة الطباعة في المتصفح',
  };
}
