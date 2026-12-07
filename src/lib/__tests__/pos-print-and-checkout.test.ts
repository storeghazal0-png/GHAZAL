// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRINTING_SETTINGS, normalizePrintingSettings } from '@/lib/printing-settings';
import { RECEIPT_TEST_SCENARIOS, renderReceiptHtmlDocument } from '@/lib/receipt-renderer';
import { printReceiptUnified, resolveDesktopPrinterName } from '@/lib/pos-print';

vi.mock('@/components/UnifiedReceiptPreview', () => ({
  printReceiptHtmlDocument: vi.fn(async () => true),
  UnifiedReceiptPreview: () => null,
}));

describe('POS Receipt Rendering & Electron Print Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete (window as any).electronAPI;
    global.fetch = vi.fn(async () => new Response(null, { status: 404 })) as any;
  });

  afterEach(() => {
    delete (window as any).electronAPI;
  });

  it('omits Google Fonts external link for system fonts (Arial) and includes it for web fonts (Cairo)', () => {
    const arialDoc = renderReceiptHtmlDocument(DEFAULT_PRINTING_SETTINGS, RECEIPT_TEST_SCENARIOS[0].data);
    expect(arialDoc.diagnostics.usesWebFont).toBe(false);
    expect(arialDoc.documentHtml).not.toContain('fonts.googleapis.com');

    const cairoDoc = renderReceiptHtmlDocument(
      normalizePrintingSettings({ fontFamily: 'Cairo' }),
      RECEIPT_TEST_SCENARIOS[0].data
    );
    expect(cairoDoc.diagnostics.usesWebFont).toBe(true);
    expect(cairoDoc.documentHtml).toContain('fonts.googleapis.com');
  });

  it('resolves relative /logo.png to absolute assetBaseUrl for Desktop data:text/html windows', () => {
    const doc = renderReceiptHtmlDocument(DEFAULT_PRINTING_SETTINGS, RECEIPT_TEST_SCENARIOS[0].data, {
      assetBaseUrl: 'https://www.ghazal-mackup.com',
    });
    expect(doc.documentHtml).toContain('src="https://www.ghazal-mackup.com/logo.png"');
  });

  it('resolves matching installed Windows printer when configured XP-80C name differs', async () => {
    const api = {
      getPrinters: vi.fn(async () => [
        { name: 'Microsoft Print to PDF', isDefault: false },
        { name: 'XPrinter POS-80 Series', description: 'Thermal Receipt', isDefault: true },
      ]),
    };

    const resolved = await resolveDesktopPrinterName(api, 'XP-80C');
    expect(resolved).toBe('XPrinter POS-80 Series');
  });

  it('keeps web-print on the hidden-iframe path even inside Desktop EXE, matching the live preview 1:1', async () => {
    const printReceipt = vi.fn(async () => ({ success: true }));
    const getPrinters = vi.fn(async () => [{ name: 'XP-80C', isDefault: true }]);
    (window as any).electronAPI = { printReceipt, getPrinters };

    const { printReceiptHtmlDocument } = await import('@/components/UnifiedReceiptPreview');

    const result = await printReceiptUnified({
      settings: normalizePrintingSettings({ printEngine: 'web-print', printerName: 'XP-80C' }),
      renderData: RECEIPT_TEST_SCENARIOS[0].data,
    });

    expect(result.success).toBe(true);
    expect(result.usedDesktop).toBe(false);
    expect(printReceipt).not.toHaveBeenCalled();
    expect(printReceiptHtmlDocument).toHaveBeenCalledTimes(1);
  });

  it('routes EXE-specific engines (windows-silent) through electronAPI.printReceipt', async () => {
    const printReceipt = vi.fn(async () => ({ success: true }));
    const getPrinters = vi.fn(async () => [{ name: 'XP-80C', isDefault: true }]);
    (window as any).electronAPI = { printReceipt, getPrinters };

    const { printReceiptHtmlDocument } = await import('@/components/UnifiedReceiptPreview');

    const result = await printReceiptUnified({
      settings: normalizePrintingSettings({ printEngine: 'windows-silent', printerName: 'XP-80C' }),
      renderData: RECEIPT_TEST_SCENARIOS[0].data,
    });

    expect(result.success).toBe(true);
    expect(result.usedDesktop).toBe(true);
    expect(printReceipt).toHaveBeenCalledTimes(1);
    expect((printReceipt.mock.calls[0] as any)[0].renderedHtml).toContain('<svg');
    expect(printReceiptHtmlDocument).not.toHaveBeenCalled();
  });

  it('retries with windows-normal dialog if silent Desktop print fails, and surfaces errors', async () => {
    const printReceipt = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: 'Silent print rejected' })
      .mockResolvedValueOnce({ success: true });
    (window as any).electronAPI = {
      printReceipt,
      getPrinters: vi.fn(async () => [{ name: 'XP-80C', isDefault: true }]),
    };

    const retryOk = await printReceiptUnified({
      settings: normalizePrintingSettings({ printEngine: 'windows-silent' }),
      renderData: RECEIPT_TEST_SCENARIOS[0].data,
    });

    expect(retryOk.success).toBe(true);
    expect(printReceipt).toHaveBeenCalledTimes(2);
    expect((printReceipt.mock.calls[0] as any)[0].settings.printEngine).toBe('windows-silent');
    expect((printReceipt.mock.calls[1] as any)[0].settings.printEngine).toBe('windows-normal');
  });

  it('uses browser printReceiptHtmlDocument when electronAPI is not present', async () => {
    const { printReceiptHtmlDocument } = await import('@/components/UnifiedReceiptPreview');

    const res = await printReceiptUnified({
      settings: DEFAULT_PRINTING_SETTINGS,
      renderData: RECEIPT_TEST_SCENARIOS[0].data,
    });

    expect(res.success).toBe(true);
    expect(res.usedDesktop).toBe(false);
    expect(printReceiptHtmlDocument).toHaveBeenCalledTimes(1);
  });
});
