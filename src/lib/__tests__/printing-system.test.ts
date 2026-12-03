import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRINTING_SETTINGS,
  normalizePrintingSettings,
  SUPPORTED_FONT_OPTIONS,
} from '@/lib/printing-settings';
import { encodeCode128B, generateCode128BarsSvgMarkup } from '@/lib/barcode';
import {
  RECEIPT_TEST_SCENARIOS,
  renderReceiptHtmlDocument,
} from '@/lib/receipt-renderer';
import { allocateInvoiceNumber } from '@/lib/invoice-numbers';

describe('Thermal Printing Schema & Defaults', () => {
  it('enforces exact requested hardware & typography defaults', () => {
    expect(DEFAULT_PRINTING_SETTINGS.printerName).toBe('XP-80C');
    expect(DEFAULT_PRINTING_SETTINGS.printerDriverName).toBe('XP-80C');
    expect(DEFAULT_PRINTING_SETTINGS.printerDriverPackage).toBe('XPrinter V7.77');
    expect(DEFAULT_PRINTING_SETTINGS.printerPortName).toBe('USB001');
    expect(DEFAULT_PRINTING_SETTINGS.printerOs).toBe('Windows 10 x64');
    expect(DEFAULT_PRINTING_SETTINGS.receiptWidthMm).toBe(80);
    expect(DEFAULT_PRINTING_SETTINGS.receiptContentWidthMm).toBe(72.1);
    expect(DEFAULT_PRINTING_SETTINGS.receiptOffsetXmm).toBe(4);

    expect(DEFAULT_PRINTING_SETTINGS.fontFamily).toBe('Arial');
    expect(DEFAULT_PRINTING_SETTINGS.receiptFontSize).toBe(30);
    expect(DEFAULT_PRINTING_SETTINGS.elementStyles.base.fontSize).toBe(30);
    expect(DEFAULT_PRINTING_SETTINGS.elementStyles.storeName.fontSize).toBe(34);
    expect(DEFAULT_PRINTING_SETTINGS.elementStyles.total.fontSize).toBe(34);
    expect(DEFAULT_PRINTING_SETTINGS.lineHeight).toBe(1.4);
    expect(DEFAULT_PRINTING_SETTINGS.textColor).toBe('#000000');
    expect(DEFAULT_PRINTING_SETTINGS.autoShrinkToFit).toBe(false);
    expect(DEFAULT_PRINTING_SETTINGS.preserveArabicLigatures).toBe(true);
    expect(DEFAULT_PRINTING_SETTINGS.letterSpacingPx).toBe(0);
    expect(DEFAULT_PRINTING_SETTINGS.receiptHeader).toBe('غزل للمكياج');
    expect(DEFAULT_PRINTING_SETTINGS.shopSubtitle).toBe('عين الباشا - شارع القدس');
    expect(DEFAULT_PRINTING_SETTINGS.shopAddress).toBe('');
    expect(Object.values(DEFAULT_PRINTING_SETTINGS.elementStyles).every((style) => style.fontWeight >= 700)).toBe(true);
  });

  it('supports all 8 required font families and enforces 10-60px bounds', () => {
    const names = SUPPORTED_FONT_OPTIONS.map((f) => f.family);
    expect(names).toEqual([
      'Arial',
      'Tahoma',
      'Segoe UI',
      'Cairo',
      'Tajawal',
      'Almarai',
      'Noto Sans Arabic',
      'Amiri',
    ]);

    const normalized = normalizePrintingSettings({
      fontFamily: 'Cairo',
      receiptFontSize: 45,
      letterSpacingPx: 3, // Should be zeroed when preserveArabicLigatures is true
      elementStyles: {
        ...DEFAULT_PRINTING_SETTINGS.elementStyles,
        storeName: { fontSize: 120, fontWeight: 800, align: 'center' },
        barcodeText: { fontSize: 4, fontWeight: 700, align: 'center' },
      },
    });

    expect(normalized.fontFamily).toBe('Cairo');
    expect(normalized.receiptFontSize).toBe(45);
    expect(normalized.elementStyles.base.fontSize).toBe(45);
    expect(normalized.elementStyles.storeName.fontSize).toBe(60);
    expect(normalized.elementStyles.barcodeText.fontSize).toBe(10);
    expect(normalized.letterSpacingPx).toBe(0);
  });

  it('converts legacy windows engine to windows-normal cleanly', () => {
    const normalized = normalizePrintingSettings({
      printEngine: 'windows' as any,
    });
    expect(normalized.printEngine).toBe('windows-normal');
  });

  it('updates legacy receipt headings and semi-bold defaults', () => {
    const normalized = normalizePrintingSettings({
      receiptHeader: 'محل غزل للمكياج والعناية — عين الباشا (شارع القدس)',
      shopSubtitle: 'غزل لمستحضرات التجميل والعناية الشخصية',
      shopAddress: 'عين الباشا - شارع القدس',
      elementStyles: {
        ...DEFAULT_PRINTING_SETTINGS.elementStyles,
        base: { fontSize: 30, fontWeight: 600, align: 'right' },
      },
    });
    expect(normalized.receiptHeader).toBe('غزل للمكياج');
    expect(normalized.shopSubtitle).toBe('عين الباشا - شارع القدس');
    expect(normalized.shopAddress).toBe('');
    expect(normalized.elementStyles.base.fontWeight).toBe(700);
  });
});

describe('Code 128 Barcode Reliability', () => {
  it('encodes deterministic Code 128B bars with preserved >=10 module quiet zones', () => {
    const encoded = encodeCode128B('107', 12);
    expect(encoded.validText).toBe('107');
    expect(encoded.quietZone).toBe(12);
    expect(encoded.bars.length).toBeGreaterThan(10);
    expect(encoded.bars[0].x).toBe(12);

    const svg = generateCode128BarsSvgMarkup({
      value: 'INV-000107',
      barHeightPx: 60,
      widthPercent: 90,
      quietZoneModules: 14,
    });
    expect(svg.validText).toBe('INV-000107');
    expect(svg.svgMarkup).toContain('shape-rendering="crispEdges"');
    expect(svg.svgMarkup).toContain('fill="#000000"');
    expect(svg.svgMarkup).toContain('height="60px"');
  });
});

describe('Unified Receipt Renderer (1:1 Preview & Print)', () => {
  it('prints an editable thank-you message once when it also appears in the footer', () => {
    const message = 'شكراً لتسوقكم من محل غزل ❤️';
    const settings = normalizePrintingSettings({
      thankYouMessage: message,
      receiptFooter: `${message}\nسياسة الاستبدال`,
    });
    expect(settings.receiptFooter).toBe('سياسة الاستبدال');
    const rendered = renderReceiptHtmlDocument(settings, RECEIPT_TEST_SCENARIOS[0].data);
    expect(rendered.bodyHtml.split(message)).toHaveLength(2);
    expect(rendered.bodyHtml).toContain('سياسة الاستبدال');

    const edited = renderReceiptHtmlDocument(
      normalizePrintingSettings({ ...settings, thankYouMessage: 'شكراً لزيارتكم' }),
      RECEIPT_TEST_SCENARIOS[0].data
    );
    expect(edited.bodyHtml).toContain('شكراً لزيارتكم');
  });

  it('renders all 12 test scenarios cleanly including 50-item and returned receipts', () => {
    expect(RECEIPT_TEST_SCENARIOS.length).toBe(12);
    for (const sc of RECEIPT_TEST_SCENARIOS) {
      const rendered = renderReceiptHtmlDocument(DEFAULT_PRINTING_SETTINGS, sc.data);
      expect(rendered.documentHtml).toContain(`#${sc.data.invoiceNumber}`);
      expect(rendered.documentHtml).toContain('size: 80mm auto');
      expect(rendered.documentHtml).toContain('margin: 0;');
      expect(rendered.documentHtml).toContain('font-weight: 700;');
      expect(rendered.documentHtml).toContain('width: 72.1mm');
      expect(rendered.documentHtml).toContain('<svg');
    }

    const ret = RECEIPT_TEST_SCENARIOS.find((s) => s.id === 'returned-invoice')!;
    const retRendered = renderReceiptHtmlDocument(DEFAULT_PRINTING_SETTINGS, ret.data);
    expect(retRendered.bodyHtml).toContain('فاتورة مرتجعة / معدلة');
  });

  it('respects Drag & Drop element reordering and paper overflow diagnostics', () => {
    const custom = normalizePrintingSettings({
      receiptWidthMm: 58,
      receiptContentWidthMm: 54,
      marginLeftMm: 5,
      marginRightMm: 5, // 54 + 10 = 64mm > 58mm paper
      printEngine: 'windows-normal',
      elementOrder: ['barcode', 'storeName', 'itemsTable', 'total'],
    });
    const out = renderReceiptHtmlDocument(custom, RECEIPT_TEST_SCENARIOS[0].data);
    expect(out.diagnostics.exceedsPaperWidth).toBe(true);
    expect(out.diagnostics.overflowWarningAr).toBeTruthy();
    expect(out.diagnostics.exeCompatibilityWarningAr).toBeTruthy();

    const centeredDefault = renderReceiptHtmlDocument(
      DEFAULT_PRINTING_SETTINGS,
      RECEIPT_TEST_SCENARIOS[0].data
    );
    expect(centeredDefault.diagnostics.exceedsPaperWidth).toBe(false);
    expect(centeredDefault.scopedCss).toContain('left: 4mm;');

    const shifted = renderReceiptHtmlDocument(
      normalizePrintingSettings({ receiptOffsetXmm: 7 }),
      RECEIPT_TEST_SCENARIOS[0].data
    );
    expect(shifted.diagnostics.exceedsPaperWidth).toBe(true);
    expect(shifted.scopedCss).toContain('left: 7mm;');

    const barcodeIdx = out.bodyHtml.indexOf('data-el="barcode"');
    const storeIdx = out.bodyHtml.indexOf('data-el="storeName"');
    expect(barcodeIdx).toBeGreaterThan(-1);
    expect(storeIdx).toBeGreaterThan(barcodeIdx);
  });
});

describe('Sequential Invoice Number Allocation (1000+ Unique)', () => {
  it('increments sequentially from 1000 and skips any existing collision', async () => {
    let seq = 999;
    const mockTx: any = {
      $executeRawUnsafe: async () => 0,
      $queryRaw: async () => {
        seq += 1;
        return [{ value: seq }];
      },
      invoice: {
        findUnique: async ({ where }: { where: { number: string } }) =>
          where.number === '1001' ? { id: 'existing-1001' } : null,
      },
    };

    const first = await allocateInvoiceNumber(mockTx);
    const second = await allocateInvoiceNumber(mockTx);
    expect(first).toBe('1000');
    expect(second).toBe('1002'); // Skipped '1001' because it existed cleanly
  });
});
