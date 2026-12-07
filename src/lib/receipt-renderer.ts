import { generateCode128BarsSvgMarkup } from '@/lib/barcode';
import {
  DEFAULT_ELEMENT_ORDER,
  DEFAULT_PRINTING_SETTINGS,
  GOOGLE_FONTS_STYLESHEET_URL,
  normalizePrintingSettings,
  PrintingSettingsRecord,
  ReceiptElementKey,
  SUPPORTED_FONT_OPTIONS,
} from '@/lib/printing-settings';

export interface ReceiptLineItem {
  name: string;
  nameEn?: string;
  variantLabel?: string;
  quantity: number;
  unitPriceFils: number;
  lineTotalFils: number;
}

export interface ReceiptRenderData {
  invoiceNumber: string;
  reference: string;
  createdAtIso: string;
  cashierName: string;
  items: ReceiptLineItem[];
  subtotalFils: number;
  discountFils: number;
  finalTotalFils: number;
  paymentMethodCode: string;
  paymentMethodLabelAr: string;
  paymentMethodLabelEn: string;
  isReturned?: boolean;
  returnReason?: string;
  refundFils?: number;
  notes?: string;
}

export interface ReceiptTestScenario {
  id: string;
  titleAr: string;
  descriptionAr: string;
  data: ReceiptRenderData;
}

export function formatFilsToJod(fils: number): string {
  return (Number(fils || 0) / 1000).toFixed(3);
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeRepeatedItems(count: number): ReceiptLineItem[] {
  const catalog: Array<{ ar: string; en: string; variant: string; unitFils: number }> = [
    { ar: 'ماسكارا إيسنس آي لوف إكستريم', en: 'Essence I Love Extreme Mascara', variant: 'Black 12ml', unitFils: 4500 },
    { ar: 'سيروم الشعر إليجانس المغذي', en: 'Elegance Nourishing Hair Serum', variant: 'مغذّي بالكيراتين', unitFils: 7000 },
    { ar: 'لوشن الجسم إم بي سي المرطب 500 مل', en: 'MBC Moisturizing Body Lotion 500ml', variant: 'زبدة الشيا', unitFils: 6250 },
    { ar: 'فازلين للعناية المركزة 400 مل', en: 'Vaseline Intensive Care 400ml', variant: 'الكاكاو', unitFils: 5500 },
    { ar: 'كريم أساس مايبيلين فيت مي', en: 'Maybelline Fit Me Foundation', variant: '120 Classic Ivory', unitFils: 11500 },
    { ar: 'مقشر الجسم بوتيك 600 مل', en: 'Boutique Body Scrub 600ml', variant: 'رمان وفانيلا', unitFils: 4750 },
    { ar: 'حليب الجسم أغرادو 400 مل', en: 'Agrado Body Milk 400ml', variant: 'الألوفيرا', unitFils: 3900 },
    { ar: 'مرطب شفاه نيفيا الأصلي', en: 'Nivea Original Lip Balm', variant: 'كلاسيك', unitFils: 2250 },
  ];

  const items: ReceiptLineItem[] = [];
  for (let i = 0; i < count; i++) {
    const src = catalog[i % catalog.length];
    const qty = (i % 3) + 1;
    items.push({
      name: count > 10 ? `${i + 1}. ${src.ar}` : src.ar,
      nameEn: src.en,
      variantLabel: src.variant,
      quantity: qty,
      unitPriceFils: src.unitFils,
      lineTotalFils: src.unitFils * qty,
    });
  }
  return items;
}

function buildScenarioData(
  invoiceNumber: string,
  reference: string,
  items: ReceiptLineItem[],
  opts?: Partial<ReceiptRenderData>
): ReceiptRenderData {
  const subtotalFils = items.reduce((s, it) => s + it.lineTotalFils, 0);
  const discountFils = opts?.discountFils ?? 0;
  const finalTotalFils = Math.max(0, subtotalFils - discountFils);
  return {
    invoiceNumber,
    reference,
    createdAtIso: opts?.createdAtIso || '2026-12-01T14:30:00.000Z',
    cashierName: opts?.cashierName || 'عمر الكاشير',
    items,
    subtotalFils,
    discountFils,
    finalTotalFils,
    paymentMethodCode: opts?.paymentMethodCode || 'CASH',
    paymentMethodLabelAr: opts?.paymentMethodLabelAr || 'نقداً (CASH)',
    paymentMethodLabelEn: opts?.paymentMethodLabelEn || 'Cash',
    isReturned: opts?.isReturned,
    returnReason: opts?.returnReason,
    refundFils: opts?.refundFils,
    notes: opts?.notes,
  };
}

export const RECEIPT_TEST_SCENARIOS: ReceiptTestScenario[] = [
  {
    id: 'single-item',
    titleAr: 'منتج واحد (افتراضي)',
    descriptionAr: 'فاتورة بسيطة بمنتج واحد — مثالية لاختبار الخط 30px والباركود',
    data: buildScenarioData('1', 'INV-000001', makeRepeatedItems(1)),
  },
  {
    id: 'five-items',
    titleAr: '5 منتجات',
    descriptionAr: 'فاتورة متوسطة بـ 5 منتجات لاختبار توازن الجدول والهوامش',
    data: buildScenarioData('5', 'INV-000005', makeRepeatedItems(5)),
  },
  {
    id: 'twenty-items',
    titleAr: '20 منتجاً',
    descriptionAr: 'فاتورة طويلة بـ 20 منتجاً للتأكد من عدم انقطاع الطول',
    data: buildScenarioData('20', 'INV-000020', makeRepeatedItems(20)),
  },
  {
    id: 'fifty-items',
    titleAr: '50 منتجاً',
    descriptionAr: 'اختبار الإجهاد الحراري لفاتورة تحتوي 50 منتجاً متتالياً',
    data: buildScenarioData('50', 'INV-000050', makeRepeatedItems(50)),
  },
  {
    id: 'long-names',
    titleAr: 'أسماء منتجات طويلة جداً',
    descriptionAr: 'التحقق من التفاف الأسماء الطويلة بالعربية والإنجليزية دون قص الحروف',
    data: buildScenarioData('88', 'INV-000088', [
      {
        name: 'مجموعة العناية الفائقة بالبشرة الحساسة مع حمض الهيالورونيك وفيتامين سي النقي 300 مل — عبوة التوفير العائلية',
        nameEn: 'Ultra Sensitive Skin Repair Serum With Hyaluronic Acid & Pure Vitamin C 300ml Family Value Pack',
        variantLabel: 'تركيز مضاعف بالورد الدمشقي والبانثينول',
        quantity: 2,
        unitPriceFils: 18500,
        lineTotalFils: 37000,
      },
      {
        name: 'باليت ظلال عيون احترافي 24 لوناً ثابتاً ضد الماء والتعرق بلمسة مخملية ناعمة',
        nameEn: 'Professional 24-Shade Waterproof Matte & Shimmer Eyeshadow Palette Velvet Edition',
        variantLabel: 'درجات نيود دافئة وسموكي',
        quantity: 1,
        unitPriceFils: 14750,
        lineTotalFils: 14750,
      },
    ]),
  },
  {
    id: 'with-discount',
    titleAr: 'فاتورة مع خصم',
    descriptionAr: 'التحقق من سطر الخصم والمجموع الفرعي قبل وبعد الخصم',
    data: buildScenarioData('102', 'INV-000102', makeRepeatedItems(3), {
      discountFils: 3500,
      notes: 'خصم عملاء غزل المميزين',
    }),
  },
  {
    id: 'cash-payment',
    titleAr: 'دفع نقدي (CASH)',
    descriptionAr: 'اختبار طريقة الدفع النقدي باللغة العربية والإنجليزية',
    data: buildScenarioData('103', 'INV-000103', makeRepeatedItems(2), {
      paymentMethodCode: 'CASH',
      paymentMethodLabelAr: 'نقداً (CASH)',
      paymentMethodLabelEn: 'Cash Payment',
    }),
  },
  {
    id: 'card-payment',
    titleAr: 'دفع بطاقة (CARD)',
    descriptionAr: 'اختبار طريقة الدفع بالبطاقة البنكية',
    data: buildScenarioData('104', 'INV-000104', makeRepeatedItems(2), {
      paymentMethodCode: 'CARD',
      paymentMethodLabelAr: 'بطاقة بنكية (VISA / MasterCard)',
      paymentMethodLabelEn: 'Card Payment',
    }),
  },
  {
    id: 'wallet-payment',
    titleAr: 'محفظة إلكترونية (WALLET)',
    descriptionAr: 'اختبار طريقة الدفع بالمحفظة الإلكترونية',
    data: buildScenarioData('105', 'INV-000105', makeRepeatedItems(2), {
      paymentMethodCode: 'WALLET',
      paymentMethodLabelAr: 'محفظة إلكترونية (Wallet)',
      paymentMethodLabelEn: 'E-Wallet',
    }),
  },
  {
    id: 'credit-payment',
    titleAr: 'بيع آجل / ذمة (CREDIT)',
    descriptionAr: 'اختبار فاتورة البيع الآجل / الذمم المدينة',
    data: buildScenarioData('106', 'INV-000106', makeRepeatedItems(3), {
      paymentMethodCode: 'CREDIT',
      paymentMethodLabelAr: 'ذمم / بيع آجل (CREDIT)',
      paymentMethodLabelEn: 'Customer Credit / Debt',
      notes: 'ذمة على حساب العميل - يستحق السداد خلال 14 يوماً',
    }),
  },
  {
    id: 'returned-invoice',
    titleAr: 'فاتورة مرتجعة / معدلة',
    descriptionAr: 'إظهار تنبيه الإرجاع والتعديل ورقم الفاتورة المتسلسل بوضوح',
    data: buildScenarioData('107', 'INV-000107', makeRepeatedItems(2), {
      isReturned: true,
      returnReason: 'استبدال درجة المنتج حسب سياسة الـ 3 أيام',
      refundFils: 4500,
      notes: 'مرتجع / تعديل فاتورة رقم #107',
    }),
  },
  {
    id: 'barcode-scanner',
    titleAr: 'اختبار الباركود Code 128',
    descriptionAr: 'رقم واضح متوافق مع الماسح الضوئي مع منطقة بيضاء Quiet Zone',
    data: buildScenarioData('2026', 'POS-2026-002026', makeRepeatedItems(1), {
      notes: 'امسح الباركود في الأسفل بجهاز Scanner للتحقق من القراءة الفورية',
    }),
  },
];

export interface ReceiptRenderDiagnostics {
  paperWidthMm: number;
  contentWidthMm: number;
  horizontalMarginSumMm: number;
  exceedsPaperWidth: boolean;
  overflowWarningAr: string | null;
  usesWebFont: boolean;
  exeCompatibilityWarningAr: string | null;
}

export interface RenderedReceiptOutput {
  bodyHtml: string;
  scopedCss: string;
  pageCss: string;
  documentHtml: string;
  diagnostics: ReceiptRenderDiagnostics;
}

function getDividerCssBorder(settings: PrintingSettingsRecord): string {
  if (settings.dividerStyle === 'none') return 'none';
  return `${settings.dividerThicknessPx}px ${settings.dividerStyle} ${settings.textColor || '#000000'}`;
}

function formatDateTime(iso: string, lang: 'ar' | 'en' | 'bilingual'): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return escapeHtml(iso);
    return d.toLocaleString(lang === 'en' ? 'en-GB' : 'ar-JO', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return escapeHtml(iso);
  }
}

export function computeReceiptDiagnostics(settings: PrintingSettingsRecord): ReceiptRenderDiagnostics {
  const horizontalMarginSumMm = Number((settings.marginLeftMm + settings.marginRightMm).toFixed(2));
  const occupiedWidthMm = settings.receiptContentWidthMm + horizontalMarginSumMm + settings.outerMarginMm * 2;
  const calibratedOffsetDeltaMm = settings.receiptOffsetXmm - DEFAULT_PRINTING_SETTINGS.receiptOffsetXmm;
  const exceedsPaperWidth =
    occupiedWidthMm + (settings.contentAlignment === 'center' ? Math.abs(calibratedOffsetDeltaMm) * 2 : Math.abs(calibratedOffsetDeltaMm)) > settings.receiptWidthMm;

  const overflowWarningAr = exceedsPaperWidth
    ? `تنبيه عرض الورق: عرض المحتوى الفعلي (${settings.receiptContentWidthMm}mm) مع الإزاحة (${settings.receiptOffsetXmm}mm) يتجاوز عرض الورق (${settings.receiptWidthMm}mm) وقد يسبب قصاً جانبياً.`
    : null;

  const fontMeta = SUPPORTED_FONT_OPTIONS.find((f) => f.family === settings.fontFamily);
  const usesWebFont = Boolean(fontMeta?.isWebFont);

  let exeCompatibilityWarningAr: string | null = null;
  if (settings.printEngine === 'windows-normal' || settings.printEngine === 'windows-silent') {
    exeCompatibilityWarningAr =
      'ملاحظة توافق مع EXE الكاشير المثبت: محرك Windows في EXE يحدد الخط بين 7px و18px فقط ويستخدم قالباً مدمجاً (بدون الشعار المرفوع أو باركود SVG). اختر "web-print" لتطبيق 30px والشعار والباركود 100% دون تعديل EXE.';
  } else if (settings.printEngine === 'escpos') {
    exeCompatibilityWarningAr =
      'ملاحظة توافق مع EXE الكاشير المثبت: محرك ESC/POS في EXE يطبع بقالب ثابت بحجم 22px ونص *REF*. اختر "web-print" لتطبيق التصميم المخصص بالكامل.';
  }

  return {
    paperWidthMm: settings.receiptWidthMm,
    contentWidthMm: settings.receiptContentWidthMm,
    horizontalMarginSumMm,
    exceedsPaperWidth,
    overflowWarningAr,
    usesWebFont,
    exeCompatibilityWarningAr,
  };
}

export function renderReceiptHtmlDocument(
  rawSettings: Partial<PrintingSettingsRecord> | PrintingSettingsRecord,
  data: ReceiptRenderData,
  options?: {
    showRulerBorder?: boolean;
    assetBaseUrl?: string;
  }
): RenderedReceiptOutput {
  const settings = normalizePrintingSettings(rawSettings);
  const diagnostics = computeReceiptDiagnostics(settings);
  const isEn = settings.languageMode === 'en';
  const isBi = settings.languageMode === 'bilingual';
  const dir = isEn ? 'ltr' : 'rtl';
  const fontStack = `'${settings.fontFamily}', Arial, Tahoma, sans-serif`;
  const letterSpacing = settings.preserveArabicLigatures ? '0px' : `${settings.letterSpacingPx}px`;
  const textColor = settings.textColor || '#000000';
  const dividerBorder = getDividerCssBorder(settings);
  const sectionGap = `${settings.sectionGapPx}px`;

  const lbl = (ar: string, en: string) => (isEn ? en : isBi ? `${ar} / ${en}` : ar);

  const elStyle = (key: keyof typeof settings.elementStyles) => {
    const st = settings.elementStyles[key] || settings.elementStyles.base;
    const scaledSize = Number((st.fontSize * settings.receiptScale).toFixed(2));
    return `font-size:${scaledSize}px;font-weight:${st.fontWeight};text-align:${st.align};line-height:${settings.lineHeight};letter-spacing:${letterSpacing};color:${textColor};`;
  };

  const baseScaled = Number((settings.receiptFontSize * settings.receiptScale).toFixed(2));
  const dividerHtml =
    dividerBorder === 'none'
      ? `<div style="height:${sectionGap};"></div>`
      : `<div style="border-top:${dividerBorder};margin:${sectionGap} 0;"></div>`;

  const wrapRule = settings.wrapLongProductNames
    ? 'white-space:normal;word-break:break-word;overflow-wrap:anywhere;'
    : 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';

  const rawLogoSrc =
    settings.logoMonochrome && settings.logoMonochromeDataUrl
      ? settings.logoMonochromeDataUrl
      : settings.logoUrl;
  const resolvedLogoSrc =
    rawLogoSrc && rawLogoSrc.startsWith('/') && options?.assetBaseUrl
      ? `${options.assetBaseUrl.replace(/\/$/, '')}${rawLogoSrc}`
      : rawLogoSrc;

  const barcodeValue =
    settings.barcodeSource === 'reference'
      ? (data.reference || data.invoiceNumber)
      : (data.invoiceNumber || data.reference);

  const visibleCols = settings.columns.filter((c) => c.visible);
  const activeCols = visibleCols.length > 0 ? visibleCols : settings.columns.slice(0, 1);

  const totalWeightSum = activeCols.reduce((sum, c) => sum + Math.max(10, c.widthPercent), 0);

  const renderElementBlock = (key: ReceiptElementKey): string => {
    if (!settings.visibleElements[key]) return '';

    switch (key) {
      case 'logo': {
        if (!resolvedLogoSrc) return '';
        const hAttr = settings.logoKeepAspectRatio ? 'auto' : `${settings.logoHeightPx}px`;
        const maxHAttr = `${settings.logoHeightPx}px`;
        const filterCss = settings.logoMonochrome && !settings.logoMonochromeDataUrl ? 'grayscale(100%) contrast(220%)' : 'none';
        return `<div data-el="logo" style="text-align:${settings.logoAlign};margin-top:${settings.logoMarginTopPx}px;margin-bottom:${settings.logoMarginBottomPx}px;page-break-inside:avoid;">
          <img src="${escapeHtml(resolvedLogoSrc)}" alt="GHAZAL" style="display:inline-block;width:${settings.logoWidthPx}px;max-width:100%;height:${hAttr};max-height:${maxHAttr};object-fit:contain;filter:${filterCss};" />
        </div>`;
      }

      case 'storeName':
        return `<div data-el="storeName" style="${elStyle('storeName')}margin-bottom:2px;">
          ${escapeHtml(settings.receiptHeader)}
          ${settings.shopSubtitle ? `<div style="font-size:${Math.max(10, Math.round(settings.elementStyles.storeName.fontSize * 0.58 * settings.receiptScale))}px;font-weight:700;margin-top:2px;">${escapeHtml(settings.shopSubtitle)}</div>` : ''}
        </div>`;

      case 'address':
        return settings.shopAddress
          ? `<div data-el="address" style="${elStyle('address')}margin-bottom:2px;">${escapeHtml(settings.shopAddress)}</div>`
          : '';

      case 'phone':
        return settings.shopPhone
          ? `<div data-el="phone" style="${elStyle('phone')}margin-bottom:${sectionGap};" dir="ltr">${escapeHtml(settings.shopPhone)}</div>`
          : '';

      case 'invoiceNumber':
        return `<div data-el="invoiceNumber" style="${elStyle('invoiceNumber')}margin-bottom:2px;">
          <span>${lbl('رقم الفاتورة', 'Invoice #')}: </span><strong dir="ltr">#${escapeHtml(data.invoiceNumber)}</strong>
        </div>`;

      case 'reference':
        return `<div data-el="reference" style="${elStyle('reference')}margin-bottom:2px;">
          <span>${lbl('المرجع', 'Ref')}: </span><span dir="ltr">${escapeHtml(data.reference)}</span>
        </div>`;

      case 'dateTime':
        return `<div data-el="dateTime" style="${elStyle('dateTime')}margin-bottom:2px;">
          <span>${lbl('التاريخ والوقت', 'Date')}: </span><span dir="ltr">${escapeHtml(formatDateTime(data.createdAtIso, settings.languageMode))}</span>
        </div>`;

      case 'cashierName':
        return `<div data-el="cashierName" style="${elStyle('cashierName')}margin-bottom:${sectionGap};">
          <span>${lbl('الكاشير', 'Cashier')}: </span><span>${escapeHtml(data.cashierName)}</span>
        </div>`;

      case 'itemsTable': {
        const headerCells = activeCols
          .map((col) => {
            const pct = ((Math.max(10, col.widthPercent) / totalWeightSum) * 100).toFixed(1);
            const heading = lbl(col.labelAr, col.labelEn);
            return `<th style="width:${pct}%;text-align:${col.align};padding:4px 2px;font-size:${Math.max(10, Math.round(settings.elementStyles.productName.fontSize * 0.72 * settings.receiptScale))}px;font-weight:800;border-bottom:${dividerBorder === 'none' ? '1px solid #000' : dividerBorder};">${escapeHtml(heading)}</th>`;
          })
          .join('');

        const bodyRows = data.items
          .map((item) => {
            const cells = activeCols
              .map((col) => {
                const pct = ((Math.max(10, col.widthPercent) / totalWeightSum) * 100).toFixed(1);
                if (col.key === 'name') {
                  const displayName = isEn && item.nameEn ? item.nameEn : item.name;
                  return `<td style="width:${pct}%;${elStyle('productName')}text-align:${col.align};vertical-align:top;padding:4px 2px;${wrapRule}">
                    <div>${escapeHtml(displayName)}</div>
                    ${item.variantLabel ? `<div style="font-size:${Math.max(10, Math.round(settings.elementStyles.productName.fontSize * 0.75 * settings.receiptScale))}px;font-weight:700;">${escapeHtml(item.variantLabel)}</div>` : ''}
                  </td>`;
                }
                if (col.key === 'qty') {
                  return `<td dir="ltr" style="width:${pct}%;${elStyle('quantity')}text-align:${col.align};vertical-align:top;padding:4px 2px;">${item.quantity}</td>`;
                }
                if (col.key === 'price') {
                  return `<td dir="ltr" style="width:${pct}%;${elStyle('unitPrice')}text-align:${col.align};vertical-align:top;padding:4px 2px;">${formatFilsToJod(item.unitPriceFils)}</td>`;
                }
                return `<td dir="ltr" style="width:${pct}%;${elStyle('unitPrice')}text-align:${col.align};vertical-align:top;padding:4px 2px;">${formatFilsToJod(item.lineTotalFils)}</td>`;
              })
              .join('');

            return `<tr style="border-bottom:1px dotted ${textColor};page-break-inside:avoid;">${cells}</tr>`;
          })
          .join('');

        return `<div data-el="itemsTable" style="margin:${sectionGap} 0;">
          ${dividerHtml}
          <table style="width:100%;border-collapse:collapse;table-layout:fixed;color:${textColor};font-family:${fontStack};">
            <thead><tr>${headerCells}</tr></thead>
            <tbody>${bodyRows}</tbody>
          </table>
          ${dividerHtml}
        </div>`;
      }

      case 'subtotal':
        return `<div data-el="subtotal" style="display:flex;justify-content:space-between;gap:6px;${elStyle('subtotal')}margin:2px 0;">
          <span>${lbl('المجموع الفرعي', 'Subtotal')}</span>
          <span dir="ltr">${formatFilsToJod(data.subtotalFils)} JOD</span>
        </div>`;

      case 'discount':
        if (data.discountFils <= 0) return '';
        return `<div data-el="discount" style="display:flex;justify-content:space-between;gap:6px;${elStyle('discount')}margin:2px 0;">
          <span>${lbl('الخصم', 'Discount')}</span>
          <span dir="ltr">-${formatFilsToJod(data.discountFils)} JOD</span>
        </div>`;

      case 'total':
        return `<div data-el="total" style="display:flex;justify-content:space-between;gap:6px;${elStyle('total')}padding:4px 0;margin:${sectionGap} 0;border-top:${dividerBorder};border-bottom:${dividerBorder};">
          <span>${lbl('المجموع النهائي', 'TOTAL')}</span>
          <span dir="ltr">${formatFilsToJod(data.finalTotalFils)} JOD</span>
        </div>`;

      case 'paymentMethod':
        return `<div data-el="paymentMethod" style="${elStyle('paymentMethod')}margin:3px 0;">
          <span>${lbl('طريقة الدفع', 'Payment Method')}: </span>
          <strong>${escapeHtml(isEn ? data.paymentMethodLabelEn : data.paymentMethodLabelAr)}</strong>
        </div>`;

      case 'notes': {
        if (!data.isReturned && !data.notes) return '';
        return `<div data-el="notes" style="${elStyle('notes')}border:1px dashed ${textColor};padding:4px 6px;margin:${sectionGap} 0;">
          ${data.isReturned ? `<div style="font-weight:900;">*** ${lbl('فاتورة مرتجعة / معدلة', 'RETURNED / MODIFIED INVOICE')} ***</div>` : ''}
          ${data.returnReason ? `<div>${lbl('سبب الإرجاع', 'Reason')}: ${escapeHtml(data.returnReason)}</div>` : ''}
          ${typeof data.refundFils === 'number' && data.refundFils > 0 ? `<div dir="ltr">${lbl('قيمة المرتجع', 'Refund')}: ${formatFilsToJod(data.refundFils)} JOD</div>` : ''}
          ${data.notes ? `<div>${escapeHtml(data.notes)}</div>` : ''}
        </div>`;
      }

      case 'thankYou':
        return settings.thankYouMessage
          ? `<div data-el="thankYou" style="${elStyle('thankYou')}margin:${sectionGap} 0;">${escapeHtml(settings.thankYouMessage)}</div>`
          : '';

      case 'barcode': {
        const { svgMarkup, validText } = generateCode128BarsSvgMarkup({
          value: barcodeValue,
          barHeightPx: settings.barcodeHeightPx,
          widthPercent: settings.barcodeWidthPercent,
          quietZoneModules: settings.barcodeQuietZoneModules,
        });
        return `<div data-el="barcode" style="margin:${sectionGap} 0;padding:4px 0;background:#FFFFFF;text-align:center;page-break-inside:avoid;">
          ${svgMarkup}
          ${settings.showBarcodeText ? `<div dir="ltr" style="${elStyle('barcodeText')}font-family:monospace;text-align:center;margin-top:3px;letter-spacing:1.5px;word-break:break-all;">${escapeHtml(validText)}</div>` : ''}
        </div>`;
      }

      case 'footer': {
        // Older saved footers may contain the same line as the editable thank-you block.
        const footer = settings.receiptFooter
          .split(/\r?\n/)
          .filter((line) => !(
            settings.visibleElements.thankYou &&
            settings.thankYouMessage.trim() &&
            line.trim() === settings.thankYouMessage.trim()
          ))
          .join('\n')
          .trim();
        return footer
          ? `<div data-el="footer" style="${elStyle('footer')}margin-top:${sectionGap};white-space:pre-line;">${escapeHtml(footer)}</div>`
          : '';
      }

      default:
        return '';
    }
  };

  const orderedBlocksHtml = (settings.elementOrder.length > 0 ? settings.elementOrder : DEFAULT_ELEMENT_ORDER)
    .map((key) => renderElementBlock(key))
    .filter(Boolean)
    .join('\n');

  const marginInlineCss =
    settings.contentAlignment === 'left'
      ? 'margin-left:0;margin-right:auto;'
      : settings.contentAlignment === 'right'
        ? 'margin-left:auto;margin-right:0;'
        : 'margin-left:auto;margin-right:auto;';

  const pageSizeCss =
    settings.paperLengthMode === 'custom'
      ? `${settings.receiptWidthMm}mm ${settings.customPaperLengthMm}mm`
      : `${settings.receiptWidthMm}mm auto`;

  const densityFilterCss =
    settings.printDensity === 'dark'
      ? 'contrast(115%)'
      : settings.printDensity === 'light'
        ? 'opacity(0.85)'
        : 'none';

  const outerPad = `${settings.outerMarginMm}mm`;

  const scopedCss = `
    .ghazal-thermal-sheet,
    .ghazal-thermal-sheet * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .ghazal-thermal-sheet {
      width: ${settings.receiptWidthMm}mm;
      padding: calc(${settings.marginTopMm}mm + ${outerPad}) calc(${settings.marginRightMm}mm + ${outerPad}) calc(${settings.marginBottomMm}mm + ${outerPad}) calc(${settings.marginLeftMm}mm + ${outerPad});
      background: #FFFFFF;
      color: ${textColor};
      filter: ${densityFilterCss};
    }
    .ghazal-thermal-receipt {
      direction: ${dir};
      width: ${settings.receiptContentWidthMm}mm;
      max-width: 100%;
      ${marginInlineCss}
      padding: ${settings.paddingTopPx}px ${settings.paddingRightPx}px ${settings.paddingBottomPx}px ${settings.paddingLeftPx}px;
      position: relative;
      left: ${settings.receiptOffsetXmm}mm;
      top: ${settings.receiptOffsetYmm}mm;
      font-family: ${fontStack};
      font-size: ${baseScaled}px;
      font-weight: ${settings.elementStyles.base.fontWeight};
      line-height: ${settings.lineHeight};
      letter-spacing: ${letterSpacing};
      color: ${textColor};
      ${options?.showRulerBorder ? 'outline: 1px dashed #d4d4d8;' : ''}
    }
  `;

  const pageCss = `
    @page {
      size: ${pageSizeCss};
      margin: 0;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: ${settings.receiptWidthMm}mm;
      background: #FFFFFF;
      color: ${textColor};
      font-family: ${fontStack};
      font-size: ${baseScaled}px;
      font-weight: ${settings.elementStyles.base.fontWeight};
      line-height: ${settings.lineHeight};
      letter-spacing: ${letterSpacing};
      ${settings.autoShrinkToFit ? 'font-size-adjust: 0.5;' : ''}
    }
    ${scopedCss}
  `;

  const bodyHtml = `<div class="ghazal-thermal-sheet">
    <article class="ghazal-thermal-receipt" dir="${dir}">
      ${orderedBlocksHtml}
    </article>
  </div>`;

  const fontLinkTag = diagnostics.usesWebFont
    ? `\n  <link rel="stylesheet" href="${GOOGLE_FONTS_STYLESHEET_URL}" />`
    : '';

  const documentHtml = `<!doctype html>
<html lang="${isEn ? 'en' : 'ar'}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <title>Ghazal Receipt #${escapeHtml(data.invoiceNumber)}</title>${fontLinkTag}
  <style>${pageCss}</style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;

  return {
    bodyHtml,
    scopedCss,
    pageCss,
    documentHtml,
    diagnostics,
  };
}
