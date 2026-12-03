// Comprehensive, isomorphic thermal receipt & printing settings schema
// Shared between Admin Printing Studio, Server Actions, POS Cashier, and HTML/PDF Receipt Renderer

export type PrintEngineType =
  | 'web-print'
  | 'windows-normal'
  | 'windows-silent'
  | 'escpos';

export type SupportedFontFamily =
  | 'Arial'
  | 'Tahoma'
  | 'Cairo'
  | 'Tajawal'
  | 'Almarai'
  | 'Noto Sans Arabic'
  | 'Amiri'
  | 'Segoe UI';

export type TextAlign = 'right' | 'center' | 'left';
export type FontWeightValue = 400 | 500 | 600 | 700 | 800 | 900;

export type ReceiptElementKey =
  | 'logo'
  | 'storeName'
  | 'address'
  | 'phone'
  | 'invoiceNumber'
  | 'reference'
  | 'dateTime'
  | 'cashierName'
  | 'itemsTable'
  | 'discount'
  | 'subtotal'
  | 'total'
  | 'paymentMethod'
  | 'notes'
  | 'thankYou'
  | 'barcode'
  | 'footer';

export type ElementFontTargetKey =
  | 'base'
  | 'storeName'
  | 'address'
  | 'phone'
  | 'invoiceNumber'
  | 'reference'
  | 'dateTime'
  | 'cashierName'
  | 'productName'
  | 'quantity'
  | 'unitPrice'
  | 'discount'
  | 'subtotal'
  | 'total'
  | 'paymentMethod'
  | 'thankYou'
  | 'barcodeText'
  | 'notes'
  | 'footer';

export interface ElementStyleConfig {
  fontSize: number; // 10px - 60px
  fontWeight: FontWeightValue;
  align: TextAlign;
}

export interface ProductColumnConfig {
  key: 'name' | 'qty' | 'price' | 'total';
  labelAr: string;
  labelEn: string;
  visible: boolean;
  widthPercent: number;
  align: TextAlign;
}

export interface PrintingSettingsRecord {
  // Version & Metadata
  version: number;
  updatedAt?: string;
  updatedBy?: string;

  // 1. Printer Settings (XP-80C / XPrinter V7.77 / USB001 / Windows 10 x64)
  printEngine: PrintEngineType;
  printerName: string;
  printerDriverName: string;
  printerDriverPackage: string;
  printerPortName: string;
  printerOs: string;
  printerDpi: number;
  printableWidthDots: number;
  autoPrintReceipt: boolean;

  // 2. Paper & Layout Settings
  receiptPaperWidth: '80mm' | '58mm' | 'custom';
  receiptWidthMm: number; // e.g. 80
  receiptContentWidthMm: number; // e.g. 72.1
  paperLengthMode: 'auto' | 'custom';
  customPaperLengthMm: number;
  marginTopMm: number;
  marginBottomMm: number;
  marginRightMm: number;
  marginLeftMm: number;
  paddingTopPx: number;
  paddingBottomPx: number;
  paddingRightPx: number;
  paddingLeftPx: number;
  outerMarginMm: number;
  receiptOffsetXmm: number;
  receiptOffsetYmm: number;
  receiptScale: number;
  orientation: 'portrait' | 'landscape';
  contentAlignment: TextAlign;
  printDensity: 'light' | 'normal' | 'dark';
  feedLines: number;
  autoCutter: boolean;
  cutMode: 'full' | 'partial' | 'none';

  // 3. Fonts & Typography Settings (Default Base = 30px, StoreName = 34px, Total = 34px, LineHeight = 1.4, Arial, Black)
  fontFamily: SupportedFontFamily;
  receiptFontSize: number; // Base font size (default 30px)
  lineHeight: number; // Default 1.4
  letterSpacingPx: number; // Forced 0px if preserveArabicLigatures is true
  textColor: string; // Default #000000
  languageMode: 'ar' | 'en' | 'bilingual';
  preserveArabicLigatures: boolean;
  wrapLongProductNames: boolean;
  autoShrinkToFit: boolean; // Default false: do NOT shrink fonts automatically unless admin enables
  elementStyles: Record<ElementFontTargetKey, ElementStyleConfig>;

  // 4. Logo Settings
  showShopLogo: boolean;
  logoUrl: string;
  logoMonochromeDataUrl?: string;
  logoMonochrome: boolean;
  logoThreshold: number; // 0-255 B&W thermal threshold
  logoWidthPx: number;
  logoHeightPx: number;
  logoKeepAspectRatio: boolean;
  logoAlign: TextAlign;
  logoMarginTopPx: number;
  logoMarginBottomPx: number;

  // 5. Barcode Settings (Code 128)
  showBarcodeOnReceipt: boolean;
  barcodeSource: 'invoiceNumber' | 'reference';
  barcodeFormat: 'CODE128';
  barcodeWidthPercent: number; // 40-100%
  barcodeHeightPx: number; // 24-120px
  barcodeQuietZoneModules: number; // >= 10
  showBarcodeText: boolean;

  // 6. Content Text & Labels
  receiptHeader: string;
  shopSubtitle: string;
  shopAddress: string;
  shopPhone: string;
  thankYouMessage: string;
  receiptFooter: string;

  // 7. Visibility, Drag & Drop Order, Dividers, Product Columns
  visibleElements: Record<ReceiptElementKey, boolean>;
  elementOrder: ReceiptElementKey[];
  dividerStyle: 'dashed' | 'solid' | 'dotted' | 'double' | 'none';
  dividerThicknessPx: number;
  sectionGapPx: number;
  columns: ProductColumnConfig[];

  // Label Settings (retained for backwards compatibility)
  labelPaperSize: '50x30mm' | '40x25mm' | '60x40mm';
  labelShowPrice: boolean;
  labelShowShade: boolean;
  labelShowBrand: boolean;
}

export interface FontOptionInfo {
  family: SupportedFontFamily;
  label: string;
  isWebFont: boolean;
  googleFontSlug?: string;
  notesAr: string;
}

export const SUPPORTED_FONT_OPTIONS: FontOptionInfo[] = [
  { family: 'Arial', label: 'Arial (افتراضي قياسي)', isWebFont: false, notesAr: 'خط نظام واضح ومعتمد حرارياً' },
  { family: 'Tahoma', label: 'Tahoma', isWebFont: false, notesAr: 'مناسب للطباعة العربية والأرقام' },
  { family: 'Segoe UI', label: 'Segoe UI', isWebFont: false, notesAr: 'خط Windows 10 القياسي' },
  { family: 'Cairo', label: 'Cairo (كايرو)', isWebFont: true, googleFontSlug: 'Cairo:wght@400;600;700;800', notesAr: 'خط ويب عربي حديث (يُحمّل قبل الطباعة)' },
  { family: 'Tajawal', label: 'Tajawal (تجول)', isWebFont: true, googleFontSlug: 'Tajawal:wght@400;500;700;800', notesAr: 'خط ويب هندسي واضح (يُحمّل قبل الطباعة)' },
  { family: 'Almarai', label: 'Almarai (المراعي)', isWebFont: true, googleFontSlug: 'Almarai:wght@400;700;800', notesAr: 'خط عربي مكثف ومثالي للعرض الضيق 72.1mm' },
  { family: 'Noto Sans Arabic', label: 'Noto Sans Arabic', isWebFont: true, googleFontSlug: 'Noto+Sans+Arabic:wght@400;600;700;800', notesAr: 'توافق كامل مع الحروف العربية والإنجليزية' },
  { family: 'Amiri', label: 'Amiri (أميري)', isWebFont: true, googleFontSlug: 'Amiri:wght@400;700', notesAr: 'خط نسخي كلاسيكي واضح' },
];

export const GOOGLE_FONTS_STYLESHEET_URL =
  'https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&family=Amiri:wght@400;700&family=Cairo:wght@400;600;700;800&family=Noto+Sans+Arabic:wght@400;600;700;800&family=Tajawal:wght@400;500;700;800&display=swap';

export interface EngineCompatibilityInfo {
  id: PrintEngineType;
  labelAr: string;
  descriptionAr: string;
  supportsFullWebDesign: boolean;
  exeClampedMaxFontPx?: number;
  notesAr: string[];
}

export const PRINT_ENGINE_OPTIONS: EngineCompatibilityInfo[] = [
  {
    id: 'web-print',
    labelAr: 'الطباعة الموحدة عبر المتصفح (Web Print — مطابقة 100% للمعاينة)',
    descriptionAr: 'تستخدم نفس محرك HTML/CSS/SVG للمعاينة والطباعة على XP-80C دون تعديل ملف الكاشير المثبت.',
    supportsFullWebDesign: true,
    notesAr: [
      'تدعم حجم الخط الافتراضي 30px وكل الأحجام من 10px إلى 60px بدقة.',
      'تدعم خطوط الويب (Cairo, Tajawal, Almarai, Noto Sans Arabic, Amiri) مع انتظار اكتمال التحميل.',
      'تطبع الشعار الحقيقي (IMG) والباركود الحقيقي Code 128 (SVG) وترتيب السحب والإفلات 100%.',
    ],
  },
  {
    id: 'windows-normal',
    labelAr: 'محرك EXE المثبت — نافذة Windows الافتراضية (windows-normal)',
    descriptionAr: 'يمر عبر ملف الكاشير المثبت حالياً (electronAPI.printReceipt).',
    supportsFullWebDesign: false,
    exeClampedMaxFontPx: 18,
    notesAr: [
      'تنبيه توافق مع الـ EXE المثبت: المحرك الحالي يفرض سقفاً لحجم الخط بين 7px و18px ويتجاهل 30px+.',
      'يطبع كلمة GHAZAL كنص بدل الشعار، ويطبع المرجع *REF* كنص بدل باركود Code 128.',
      'لا يطبق ترتيب السحب والإفلات أو الخطوط المستقلة لأن القالب مدمج داخل ملف الكاشير المثبت.',
    ],
  },
  {
    id: 'windows-silent',
    labelAr: 'محرك EXE المثبت — طباعة صامتة Windows (windows-silent)',
    descriptionAr: 'طباعة صامتة عبر ملف الكاشير المثبت حالياً إلى XP-80C.',
    supportsFullWebDesign: false,
    exeClampedMaxFontPx: 18,
    notesAr: [
      'نفس قيود قالب الـ EXE المثبت: الخط محصور بين 7px و18px بدون صورة شعار أو باركود SVG.',
    ],
  },
  {
    id: 'escpos',
    labelAr: 'محرك EXE المثبت — ESC/POS الحراري المباشر (escpos)',
    descriptionAr: 'يرسل أمراً حرارياً عبر خدمة EscPosPrinterService في ملف الكاشير المثبت.',
    supportsFullWebDesign: false,
    exeClampedMaxFontPx: 22,
    notesAr: [
      'تنبيه توافق مع الـ EXE المثبت: المحرك يستخدم قالب HTML ثابتاً بحجم 22px ونص *REF* ولا يقرأ تصميم الويب المخصص.',
    ],
  },
];

export const DEFAULT_ELEMENT_ORDER: ReceiptElementKey[] = [
  'logo',
  'storeName',
  'address',
  'phone',
  'invoiceNumber',
  'reference',
  'dateTime',
  'cashierName',
  'itemsTable',
  'discount',
  'subtotal',
  'total',
  'paymentMethod',
  'notes',
  'thankYou',
  'barcode',
  'footer',
];

export const RECEIPT_ELEMENT_LABELS: Record<ReceiptElementKey, { ar: string; en: string }> = {
  logo: { ar: 'شعار غزل', en: 'Store Logo' },
  storeName: { ar: 'اسم المحل', en: 'Store Name' },
  address: { ar: 'العنوان', en: 'Address' },
  phone: { ar: 'الهاتف', en: 'Phone' },
  invoiceNumber: { ar: 'رقم الفاتورة', en: 'Invoice Number' },
  reference: { ar: 'المرجع', en: 'Reference' },
  dateTime: { ar: 'التاريخ والوقت', en: 'Date & Time' },
  cashierName: { ar: 'اسم الكاشير', en: 'Cashier Name' },
  itemsTable: { ar: 'جدول المنتجات (الأسماء، الكميات، الأسعار)', en: 'Items Table' },
  discount: { ar: 'الخصومات', en: 'Discount' },
  subtotal: { ar: 'المجموع الفرعي', en: 'Subtotal' },
  total: { ar: 'المجموع النهائي', en: 'Final Total' },
  paymentMethod: { ar: 'طريقة الدفع', en: 'Payment Method' },
  notes: { ar: 'ملاحظات / مرتجع الفاتورة', en: 'Notes / Return Banner' },
  thankYou: { ar: 'عبارة الشكر', en: 'Thank You Message' },
  barcode: { ar: 'الباركود (Code 128)', en: 'Barcode (Code 128)' },
  footer: { ar: 'التذييل وسياسة الاستبدال', en: 'Footer & Policy' },
};

export const FONT_TARGET_LABELS: Record<ElementFontTargetKey, string> = {
  base: 'حجم الخط الأساسي (Base)',
  storeName: 'اسم المحل',
  address: 'العنوان',
  phone: 'رقم الهاتف',
  invoiceNumber: 'رقم الفاتورة',
  reference: 'المرجع',
  dateTime: 'التاريخ والوقت',
  cashierName: 'اسم الكاشير',
  productName: 'أسماء المنتجات',
  quantity: 'الكميات',
  unitPrice: 'الأسعار',
  discount: 'الخصومات',
  subtotal: 'المجموع الفرعي',
  total: 'المجموع النهائي',
  paymentMethod: 'طريقة الدفع',
  thankYou: 'عبارة الشكر',
  barcodeText: 'الأرقام أسفل الباركود',
  notes: 'ملاحظات الفاتورة / الإرجاع',
  footer: 'سياسة الاستبدال / التذييل',
};

export const DEFAULT_PRINTING_SETTINGS: PrintingSettingsRecord = {
  version: 1,
  printEngine: 'web-print',
  printerName: 'XP-80C',
  printerDriverName: 'XP-80C',
  printerDriverPackage: 'XPrinter V7.77',
  printerPortName: 'USB001',
  printerOs: 'Windows 10 x64',
  printerDpi: 203,
  printableWidthDots: 576,
  autoPrintReceipt: true,

  receiptPaperWidth: '80mm',
  receiptWidthMm: 80,
  receiptContentWidthMm: 72.1,
  paperLengthMode: 'auto',
  customPaperLengthMm: 220,
  marginTopMm: 2,
  marginBottomMm: 6,
  marginRightMm: 2,
  marginLeftMm: 2,
  paddingTopPx: 4,
  paddingBottomPx: 8,
  paddingRightPx: 4,
  paddingLeftPx: 4,
  outerMarginMm: 0,
  receiptOffsetXmm: 4,
  receiptOffsetYmm: 0,
  receiptScale: 1,
  orientation: 'portrait',
  contentAlignment: 'center',
  printDensity: 'dark',
  feedLines: 4,
  autoCutter: true,
  cutMode: 'partial',

  fontFamily: 'Arial',
  receiptFontSize: 30,
  lineHeight: 1.4,
  letterSpacingPx: 0,
  textColor: '#000000',
  languageMode: 'ar',
  preserveArabicLigatures: true,
  wrapLongProductNames: true,
  autoShrinkToFit: false,
  elementStyles: {
    base: { fontSize: 30, fontWeight: 700, align: 'right' },
    storeName: { fontSize: 34, fontWeight: 800, align: 'center' },
    address: { fontSize: 24, fontWeight: 700, align: 'center' },
    phone: { fontSize: 24, fontWeight: 700, align: 'center' },
    invoiceNumber: { fontSize: 30, fontWeight: 800, align: 'right' },
    reference: { fontSize: 22, fontWeight: 700, align: 'right' },
    dateTime: { fontSize: 24, fontWeight: 700, align: 'right' },
    cashierName: { fontSize: 24, fontWeight: 700, align: 'right' },
    productName: { fontSize: 28, fontWeight: 700, align: 'right' },
    quantity: { fontSize: 28, fontWeight: 700, align: 'center' },
    unitPrice: { fontSize: 28, fontWeight: 700, align: 'left' },
    discount: { fontSize: 26, fontWeight: 700, align: 'right' },
    subtotal: { fontSize: 28, fontWeight: 700, align: 'right' },
    total: { fontSize: 34, fontWeight: 900, align: 'right' },
    paymentMethod: { fontSize: 28, fontWeight: 700, align: 'right' },
    thankYou: { fontSize: 28, fontWeight: 700, align: 'center' },
    barcodeText: { fontSize: 24, fontWeight: 700, align: 'center' },
    notes: { fontSize: 24, fontWeight: 700, align: 'right' },
    footer: { fontSize: 22, fontWeight: 700, align: 'center' },
  },

  showShopLogo: true,
  logoUrl: '/logo.png',
  logoMonochromeDataUrl: '',
  logoMonochrome: true,
  logoThreshold: 140,
  logoWidthPx: 140,
  logoHeightPx: 64,
  logoKeepAspectRatio: true,
  logoAlign: 'center',
  logoMarginTopPx: 4,
  logoMarginBottomPx: 6,

  showBarcodeOnReceipt: true,
  barcodeSource: 'invoiceNumber',
  barcodeFormat: 'CODE128',
  barcodeWidthPercent: 92,
  barcodeHeightPx: 54,
  barcodeQuietZoneModules: 12,
  showBarcodeText: true,

  receiptHeader: 'غزل للمكياج',
  shopSubtitle: 'عين الباشا - شارع القدس',
  shopAddress: '',
  shopPhone: '+962776299243',
  thankYouMessage: 'شكراً لتسوقكم من محل غزل ❤️',
  receiptFooter: 'البضاعة المباعة تستبدل خلال 3 أيام من تاريخ الفاتورة بحالتها الأصلية ومع إبراز أصل الفاتورة.',

  visibleElements: {
    logo: true,
    storeName: true,
    address: true,
    phone: true,
    invoiceNumber: true,
    reference: true,
    dateTime: true,
    cashierName: true,
    itemsTable: true,
    discount: true,
    subtotal: true,
    total: true,
    paymentMethod: true,
    notes: true,
    thankYou: true,
    barcode: true,
    footer: true,
  },
  elementOrder: [...DEFAULT_ELEMENT_ORDER],
  dividerStyle: 'dashed',
  dividerThicknessPx: 2,
  sectionGapPx: 6,
  columns: [
    { key: 'name', labelAr: 'الصنف', labelEn: 'Item', visible: true, widthPercent: 52, align: 'right' },
    { key: 'qty', labelAr: 'ك', labelEn: 'Qty', visible: true, widthPercent: 14, align: 'center' },
    { key: 'price', labelAr: 'سعر', labelEn: 'Price', visible: false, widthPercent: 16, align: 'left' },
    { key: 'total', labelAr: 'المجموع', labelEn: 'Total', visible: true, widthPercent: 34, align: 'left' },
  ],

  labelPaperSize: '50x30mm',
  labelShowPrice: true,
  labelShowShade: true,
  labelShowBrand: true,
};

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizePrintingSettings(
  raw?: Partial<PrintingSettingsRecord> | null
): PrintingSettingsRecord {
  const src = raw || {};
  const defaults = DEFAULT_PRINTING_SETTINGS;

  // Map legacy 'windows' engine string cleanly
  let printEngine: PrintEngineType = defaults.printEngine;
  const rawEngine = (src.printEngine as string) || '';
  if (rawEngine === 'web-print' || rawEngine === 'windows-normal' || rawEngine === 'windows-silent' || rawEngine === 'escpos') {
    printEngine = rawEngine;
  } else if (rawEngine === 'windows') {
    printEngine = 'windows-normal';
  }

  const baseFontSize = clampNum(src.receiptFontSize, 10, 60, defaults.receiptFontSize);

  const mergedElementStyles = { ...defaults.elementStyles };
  if (src.elementStyles && typeof src.elementStyles === 'object') {
    (Object.keys(defaults.elementStyles) as ElementFontTargetKey[]).forEach((key) => {
      const incoming = (src.elementStyles as any)?.[key];
      const def = defaults.elementStyles[key];
      if (incoming && typeof incoming === 'object') {
        mergedElementStyles[key] = {
          fontSize: clampNum(incoming.fontSize, 10, 60, key === 'base' ? baseFontSize : def.fontSize),
          fontWeight: ([400, 500, 600, 700, 800, 900].includes(Number(incoming.fontWeight))
            ? (Number(incoming.fontWeight) === 600 ? 700 : Number(incoming.fontWeight))
            : def.fontWeight) as FontWeightValue,
          align: (incoming.align === 'left' || incoming.align === 'center' || incoming.align === 'right'
            ? incoming.align
            : def.align) as TextAlign,
        };
      }
    });
  }
  mergedElementStyles.base = {
    ...mergedElementStyles.base,
    fontSize: baseFontSize,
  };

  // Deduplicate and preserve any new elements in elementOrder
  const incomingOrder = Array.isArray(src.elementOrder)
    ? src.elementOrder.filter((k): k is ReceiptElementKey => DEFAULT_ELEMENT_ORDER.includes(k as ReceiptElementKey))
    : [];
  const elementOrder: ReceiptElementKey[] = [
    ...Array.from(new Set(incomingOrder)),
    ...DEFAULT_ELEMENT_ORDER.filter((k) => !incomingOrder.includes(k)),
  ];

  const mergedVisibleElements: Record<ReceiptElementKey, boolean> = {
    ...defaults.visibleElements,
    ...(src.visibleElements || {}),
  };
  if (typeof src.showShopLogo === 'boolean') mergedVisibleElements.logo = src.showShopLogo;
  if (typeof src.showBarcodeOnReceipt === 'boolean') mergedVisibleElements.barcode = src.showBarcodeOnReceipt;

  const thankYouMessage = typeof src.thankYouMessage === 'string' ? src.thankYouMessage : defaults.thankYouMessage;
  let receiptFooter = typeof src.receiptFooter === 'string' ? src.receiptFooter : defaults.receiptFooter;
  if (mergedVisibleElements.thankYou && thankYouMessage.trim()) {
    const lines = receiptFooter.split(/\r?\n/);
    if (lines.some((line) => line.trim() === thankYouMessage.trim())) {
      receiptFooter = lines.filter((line) => line.trim() !== thankYouMessage.trim()).join('\n').trim();
    }
  }

  const legacyHeader = typeof src.receiptHeader === 'string' ? src.receiptHeader.trim() : '';
  const receiptHeader = [
    'غزل لمستحضرات التجميل',
    'غزل لمستحضرات التجميل والعناية الشخصية',
    'محل غزل للمكياج والعناية',
    'محل غزل للمكياج والعناية — عين الباشا (شارع القدس)',
  ].includes(legacyHeader) ? defaults.receiptHeader : (src.receiptHeader ?? defaults.receiptHeader);
  const legacySubtitle = typeof src.shopSubtitle === 'string' ? src.shopSubtitle.trim() : '';
  const shopSubtitle = [
    'GHAZAL COSMETICS & CARE',
    'غزل لمستحضرات التجميل والعناية الشخصية',
    'محل غزل للمكياج والعناية — عين الباشا (شارع القدس)',
  ].includes(legacySubtitle) ? defaults.shopSubtitle : (src.shopSubtitle ?? defaults.shopSubtitle);
  const legacyAddress = typeof src.shopAddress === 'string' ? src.shopAddress.trim() : '';
  const shopAddress = [
    'الأردن - عمان | ساعات الدوام: 11:30 صباحاً – 12:30 بعد منتصف الليل',
    defaults.shopSubtitle,
    'غزل لمستحضرات التجميل والعناية الشخصية',
    'محل غزل للمكياج والعناية — عين الباشا (شارع القدس)',
  ].includes(legacyAddress) ? defaults.shopAddress : (src.shopAddress ?? defaults.shopAddress);

  const incomingCols = Array.isArray(src.columns) && src.columns.length > 0 ? src.columns : defaults.columns;
  const colKeys = ['name', 'qty', 'price', 'total'] as const;
  const seenColKeys = new Set<string>();
  const columns: ProductColumnConfig[] = [];
  for (const col of incomingCols) {
    if (col && colKeys.includes(col.key) && !seenColKeys.has(col.key)) {
      seenColKeys.add(col.key);
      const defCol = defaults.columns.find((d) => d.key === col.key)!;
      columns.push({
        key: col.key,
        labelAr: typeof col.labelAr === 'string' ? col.labelAr : defCol.labelAr,
        labelEn: typeof col.labelEn === 'string' ? col.labelEn : defCol.labelEn,
        visible: typeof col.visible === 'boolean' ? col.visible : defCol.visible,
        widthPercent: clampNum(col.widthPercent, 10, 80, defCol.widthPercent),
        align: col.align === 'left' || col.align === 'center' || col.align === 'right' ? col.align : defCol.align,
      });
    }
  }
  for (const defCol of defaults.columns) {
    if (!seenColKeys.has(defCol.key)) columns.push(defCol);
  }

  const receiptWidthMm = clampNum(
    src.receiptWidthMm ?? (src.receiptPaperWidth === '58mm' ? 58 : 80),
    48,
    120,
    defaults.receiptWidthMm
  );
  const receiptPaperWidth: '80mm' | '58mm' | 'custom' =
    src.receiptPaperWidth === '58mm' || src.receiptPaperWidth === '80mm' || src.receiptPaperWidth === 'custom'
      ? src.receiptPaperWidth
      : receiptWidthMm <= 60
        ? '58mm'
        : '80mm';

  const validFont = SUPPORTED_FONT_OPTIONS.some((f) => f.family === src.fontFamily)
    ? (src.fontFamily as SupportedFontFamily)
    : defaults.fontFamily;

  const preserveArabicLigatures =
    typeof src.preserveArabicLigatures === 'boolean' ? src.preserveArabicLigatures : defaults.preserveArabicLigatures;

  return {
    ...defaults,
    ...src,
    version: Math.max(1, Math.floor(Number(src.version) || 1)),
    printEngine,
    printerName: (src.printerName || defaults.printerName).trim() || defaults.printerName,
    printerDriverName: (src.printerDriverName || defaults.printerDriverName).trim() || defaults.printerDriverName,
    printerDriverPackage: (src.printerDriverPackage || defaults.printerDriverPackage).trim() || defaults.printerDriverPackage,
    printerPortName: (src.printerPortName || defaults.printerPortName).trim() || defaults.printerPortName,
    printerOs: (src.printerOs || defaults.printerOs).trim() || defaults.printerOs,
    printerDpi: clampNum(src.printerDpi, 150, 600, defaults.printerDpi),
    printableWidthDots: clampNum(src.printableWidthDots, 256, 1200, defaults.printableWidthDots),

    receiptPaperWidth,
    receiptWidthMm,
    receiptContentWidthMm: clampNum(src.receiptContentWidthMm, 40, receiptWidthMm, defaults.receiptContentWidthMm),
    paperLengthMode: src.paperLengthMode === 'custom' ? 'custom' : 'auto',
    customPaperLengthMm: clampNum(src.customPaperLengthMm, 80, 1200, defaults.customPaperLengthMm),
    marginTopMm: clampNum(src.marginTopMm, 0, 30, defaults.marginTopMm),
    marginBottomMm: clampNum(src.marginBottomMm, 0, 40, defaults.marginBottomMm),
    marginRightMm: clampNum(src.marginRightMm, 0, 20, defaults.marginRightMm),
    marginLeftMm: clampNum(src.marginLeftMm, 0, 20, defaults.marginLeftMm),
    paddingTopPx: clampNum(src.paddingTopPx, 0, 40, defaults.paddingTopPx),
    paddingBottomPx: clampNum(src.paddingBottomPx, 0, 60, defaults.paddingBottomPx),
    paddingRightPx: clampNum(src.paddingRightPx, 0, 32, defaults.paddingRightPx),
    paddingLeftPx: clampNum(src.paddingLeftPx, 0, 32, defaults.paddingLeftPx),
    outerMarginMm: clampNum(src.outerMarginMm, 0, 15, defaults.outerMarginMm),
    receiptOffsetXmm: clampNum(src.receiptOffsetXmm, -15, 15, defaults.receiptOffsetXmm),
    receiptOffsetYmm: clampNum(src.receiptOffsetYmm, -15, 30, defaults.receiptOffsetYmm),
    receiptScale: clampNum(src.receiptScale, 0.5, 1.5, defaults.receiptScale),
    orientation: src.orientation === 'landscape' ? 'landscape' : 'portrait',
    contentAlignment: src.contentAlignment === 'left' || src.contentAlignment === 'right' ? src.contentAlignment : 'center',
    printDensity: src.printDensity === 'light' || src.printDensity === 'normal' ? src.printDensity : 'dark',
    feedLines: clampNum(src.feedLines, 0, 15, defaults.feedLines),
    cutMode: src.cutMode === 'full' || src.cutMode === 'none' ? src.cutMode : 'partial',

    fontFamily: validFont,
    receiptFontSize: baseFontSize,
    lineHeight: clampNum(src.lineHeight, 1.0, 2.5, defaults.lineHeight),
    letterSpacingPx: preserveArabicLigatures ? 0 : clampNum(src.letterSpacingPx, 0, 4, 0),
    textColor: typeof src.textColor === 'string' && src.textColor.trim() ? src.textColor.trim() : '#000000',
    languageMode: src.languageMode === 'en' || src.languageMode === 'bilingual' ? src.languageMode : 'ar',
    preserveArabicLigatures,
    wrapLongProductNames: typeof src.wrapLongProductNames === 'boolean' ? src.wrapLongProductNames : true,
    autoShrinkToFit: typeof src.autoShrinkToFit === 'boolean' ? src.autoShrinkToFit : false,
    elementStyles: mergedElementStyles,

    showShopLogo: mergedVisibleElements.logo,
    logoUrl: typeof src.logoUrl === 'string' && src.logoUrl.trim() ? src.logoUrl.trim() : defaults.logoUrl,
    logoMonochromeDataUrl: typeof src.logoMonochromeDataUrl === 'string' ? src.logoMonochromeDataUrl : '',
    logoMonochrome: typeof src.logoMonochrome === 'boolean' ? src.logoMonochrome : true,
    logoThreshold: clampNum(src.logoThreshold, 40, 220, defaults.logoThreshold),
    logoWidthPx: clampNum(src.logoWidthPx, 32, 260, defaults.logoWidthPx),
    logoHeightPx: clampNum(src.logoHeightPx, 20, 180, defaults.logoHeightPx),
    logoKeepAspectRatio: typeof src.logoKeepAspectRatio === 'boolean' ? src.logoKeepAspectRatio : true,
    logoAlign: src.logoAlign === 'left' || src.logoAlign === 'right' ? src.logoAlign : 'center',
    logoMarginTopPx: clampNum(src.logoMarginTopPx, 0, 32, defaults.logoMarginTopPx),
    logoMarginBottomPx: clampNum(src.logoMarginBottomPx, 0, 32, defaults.logoMarginBottomPx),

    showBarcodeOnReceipt: mergedVisibleElements.barcode,
    barcodeSource: src.barcodeSource === 'reference' ? 'reference' : 'invoiceNumber',
    barcodeFormat: 'CODE128',
    barcodeWidthPercent: clampNum(src.barcodeWidthPercent, 45, 100, defaults.barcodeWidthPercent),
    barcodeHeightPx: clampNum(src.barcodeHeightPx, 24, 120, defaults.barcodeHeightPx),
    barcodeQuietZoneModules: clampNum(src.barcodeQuietZoneModules, 10, 24, defaults.barcodeQuietZoneModules),
    showBarcodeText: typeof src.showBarcodeText === 'boolean' ? src.showBarcodeText : true,

    receiptHeader,
    shopSubtitle,
    shopAddress,
    shopPhone: typeof src.shopPhone === 'string' ? src.shopPhone : defaults.shopPhone,
    thankYouMessage,
    receiptFooter,

    visibleElements: mergedVisibleElements,
    elementOrder,
    dividerStyle: ['dashed', 'solid', 'dotted', 'double', 'none'].includes(String(src.dividerStyle))
      ? (src.dividerStyle as PrintingSettingsRecord['dividerStyle'])
      : defaults.dividerStyle,
    dividerThicknessPx: clampNum(src.dividerThicknessPx, 1, 4, defaults.dividerThicknessPx),
    sectionGapPx: clampNum(src.sectionGapPx, 0, 24, defaults.sectionGapPx),
    columns,
  };
}
