'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Type,
  Image as ImageIcon,
  ListOrdered,
  SlidersHorizontal,
  Save,
  Printer,
  RotateCcw,
  Undo2,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  GripVertical,
  AlignRight,
  AlignCenter,
  AlignLeft,
  Bold,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Lock,
  ChevronDown,
  ChevronUp,
  Upload,
  Download,
  FileDown,
  FlaskConical,
  Tag,
  X,
} from 'lucide-react';
import {
  DEFAULT_ELEMENT_ORDER,
  DEFAULT_PRINTING_SETTINGS,
  ElementFontTargetKey,
  FontWeightValue,
  GOOGLE_FONTS_STYLESHEET_URL,
  normalizePrintingSettings,
  PRINT_ENGINE_OPTIONS,
  PrintingSettingsRecord,
  RECEIPT_ELEMENT_LABELS,
  ReceiptElementKey,
  SUPPORTED_FONT_OPTIONS,
  SupportedFontFamily,
  TextAlign,
} from '@/lib/printing-settings';
import {
  computeReceiptDiagnostics,
  RECEIPT_TEST_SCENARIOS,
  renderReceiptHtmlDocument,
} from '@/lib/receipt-renderer';
import {
  printReceiptHtmlDocument,
  UnifiedReceiptPreview,
} from '@/components/UnifiedReceiptPreview';
import { BarcodeSvg } from '@/components/BarcodeSvg';
import {
  confirmSuccessfulPrintSettings,
  importPrintingSettingsJson,
  PrintingAuditLogEntry,
  restoreDefaultPrintingSettings,
  rollbackPrintingVersion,
  rollbackToLastConfirmedGoodPrintingSettings,
  updatePrintingSettings,
} from '@/actions/admin-pos';

type SimpleSectionId = 'text' | 'brand' | 'order' | 'advanced';

// Core financial blocks that cannot be hidden to protect receipt integrity
const PROTECTED_ELEMENTS = new Set<ReceiptElementKey>([
  'invoiceNumber',
  'itemsTable',
  'total',
  'paymentMethod',
]);

const ELEMENT_TO_FONT_TARGET: Partial<Record<ReceiptElementKey, ElementFontTargetKey>> = {
  storeName: 'storeName',
  address: 'address',
  phone: 'phone',
  invoiceNumber: 'invoiceNumber',
  reference: 'reference',
  dateTime: 'dateTime',
  cashierName: 'cashierName',
  itemsTable: 'productName',
  discount: 'discount',
  subtotal: 'subtotal',
  total: 'total',
  paymentMethod: 'paymentMethod',
  notes: 'notes',
  thankYou: 'thankYou',
  barcode: 'barcodeText',
  footer: 'footer',
};

const ALL_TEXT_TARGETS: ElementFontTargetKey[] = [
  'storeName',
  'address',
  'phone',
  'invoiceNumber',
  'reference',
  'dateTime',
  'cashierName',
  'productName',
  'quantity',
  'unitPrice',
  'discount',
  'subtotal',
  'total',
  'paymentMethod',
  'thankYou',
  'barcodeText',
  'notes',
  'footer',
];

interface SimpleStepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  presets?: Array<{ label: string; value: number }>;
  onChange: (next: number) => void;
}

function SimpleStepperControl({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  presets,
  onChange,
}: SimpleStepperProps) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Number(v.toFixed(2))));

  return (
    <div className="bg-zinc-50/90 border border-zinc-200 rounded-2xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs sm:text-sm font-black text-zinc-900">{label}</span>
        {presets && presets.length > 0 && (
          <div className="flex items-center gap-1">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => onChange(clamp(p.value))}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  Math.abs(value - p.value) < 0.05
                    ? 'bg-[#E6007E] text-white'
                    : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(clamp(value - step))}
          className="w-12 h-11 rounded-xl bg-white hover:bg-zinc-100 active:scale-95 border border-zinc-300 text-xl font-black text-zinc-900 flex items-center justify-center shadow-2xs cursor-pointer select-none"
          aria-label={`تصغير ${label}`}
        >
          −
        </button>

        <div className="flex-1 flex items-center justify-center bg-white border border-zinc-200 rounded-xl h-11 px-2">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              const num = Number(e.target.value);
              if (Number.isFinite(num)) onChange(clamp(num));
            }}
            className="w-20 text-center font-black text-base text-zinc-900 outline-none bg-transparent"
            dir="ltr"
          />
          {unit && <span className="text-xs font-bold text-zinc-400 ms-1">{unit}</span>}
        </div>

        <button
          type="button"
          onClick={() => onChange(clamp(value + step))}
          className="w-12 h-11 rounded-xl bg-white hover:bg-zinc-100 active:scale-95 border border-zinc-300 text-xl font-black text-zinc-900 flex items-center justify-center shadow-2xs cursor-pointer select-none"
          aria-label={`تكبير ${label}`}
        >
          +
        </button>
      </div>

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(clamp(Number(e.target.value)))}
        className="w-full accent-[#E6007E] cursor-pointer"
      />
    </div>
  );
}

interface AlignmentPickerProps {
  value: TextAlign;
  onChange: (align: TextAlign) => void;
  label?: string;
}

function AlignmentPicker({ value, onChange, label = 'مكان العنصر' }: AlignmentPickerProps) {
  return (
    <div className="flex items-center justify-between gap-2 bg-zinc-50 border border-zinc-200 rounded-2xl p-2.5">
      <span className="text-xs font-black text-zinc-700 ps-1">{label}</span>
      <div className="grid grid-cols-3 gap-1.5">
        {[
          { id: 'right' as const, label: 'يمين', Icon: AlignRight },
          { id: 'center' as const, label: 'وسط', Icon: AlignCenter },
          { id: 'left' as const, label: 'يسار', Icon: AlignLeft },
        ].map(({ id, label: btnLbl, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className={`flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              value === id
                ? 'bg-[#1A1A1A] text-white shadow-xs'
                : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{btnLbl}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

interface PrintingStudioClientProps {
  initialSettings: PrintingSettingsRecord;
  initialAuditLog: PrintingAuditLogEntry[];
}

export default function PrintingStudioClient({
  initialSettings,
  initialAuditLog,
}: PrintingStudioClientProps) {
  const normalizedInitial = useMemo(
    () => normalizePrintingSettings(initialSettings),
    [initialSettings]
  );

  const [savedSettings, setSavedSettings] = useState<PrintingSettingsRecord>(normalizedInitial);
  const [settings, setSettings] = useState<PrintingSettingsRecord>(normalizedInitial);
  const [auditLog, setAuditLog] = useState<PrintingAuditLogEntry[]>(initialAuditLog || []);

  const [activeSection, setActiveSection] = useState<SimpleSectionId>('text');
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');
  const [selectedElement, setSelectedElement] = useState<ReceiptElementKey | null>(null);
  const [customizedTargets, setCustomizedTargets] = useState<Set<ElementFontTargetKey>>(
    () => new Set()
  );

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>('single-item');
  const [previewZoom, setPreviewZoom] = useState<number>(0.78);
  const [saving, setSaving] = useState(false);
  const [printingTest, setPrintingTest] = useState(false);
  const [showPrintConfirmBar, setShowPrintConfirmBar] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const [printerNames, setPrinterNames] = useState<string[]>([]);
  const [exeDiagnostics, setExeDiagnostics] = useState<any>(null);
  const [isExeEnvironment, setIsExeEnvironment] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(
    null
  );
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const api = (window as any)?.electronAPI;
    if (!api) return;
    setIsExeEnvironment(true);
    if (api.getPrinters) {
      api
        .getPrinters()
        .then((printers: Array<{ name?: string }>) => {
          setPrinterNames(printers.map((p) => p.name || '').filter(Boolean));
        })
        .catch(() => {});
    }
  }, []);

  const showNotice = (type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  };

  const hasUnsavedChanges = useMemo(() => {
    const stripMeta = (s: PrintingSettingsRecord) => {
      const { version: _v, updatedAt: _u, updatedBy: _b, ...rest } = s;
      return JSON.stringify(rest);
    };
    return stripMeta(settings) !== stripMeta(savedSettings);
  }, [settings, savedSettings]);

  const selectedScenario = useMemo(
    () =>
      RECEIPT_TEST_SCENARIOS.find((s) => s.id === selectedScenarioId) ||
      RECEIPT_TEST_SCENARIOS[0],
    [selectedScenarioId]
  );

  const diagnostics = useMemo(() => computeReceiptDiagnostics(settings), [settings]);

  // Friendly non-technical error prevention warnings
  const userSafetyWarnings = useMemo(() => {
    const warnings: string[] = [];
    const maxItemFont = Math.max(
      settings.elementStyles.productName.fontSize,
      settings.elementStyles.unitPrice.fontSize,
      settings.elementStyles.quantity.fontSize
    );
    if (
      (settings.receiptWidthMm <= 60 && maxItemFont >= 30) ||
      (settings.receiptWidthMm > 60 && maxItemFont >= 40)
    ) {
      warnings.push(
        'حجم الكتابة كبير جداً وقد لا تظهر الأسعار بشكل صحيح. يمكنك تصغير الكتابة أو توسيع عمود الأسعار.'
      );
    }
    if (settings.showBarcodeOnReceipt && (settings.barcodeWidthPercent < 50 || settings.barcodeHeightPx < 32)) {
      warnings.push(
        'تنبيه الباركود: الباركود قريب من الحد الأدنى للقراءة بالماسح الضوئي، يفضل عدم تصغيره أكثر.'
      );
    }
    if (diagnostics.exceedsPaperWidth) {
      warnings.push(
        'تنبيه العرض: المحتوى أوسع من الورق الحراري الحالي، يفضل تقليل المسافة عن الحواف أو تكبير الفاتورة.'
      );
    }
    return warnings;
  }, [settings, diagnostics.exceedsPaperWidth]);

  // Smart base font size change: proportionally scales uncustomized elements
  const handleBaseFontChange = (nextBase: number) => {
    const clampedBase = Math.min(60, Math.max(10, Math.round(nextBase)));
    setSettings((prev) => {
      const oldBase = Math.max(10, prev.receiptFontSize || 30);
      const ratio = clampedBase / oldBase;
      const nextStyles = { ...prev.elementStyles };
      nextStyles.base = { ...nextStyles.base, fontSize: clampedBase };

      for (const target of ALL_TEXT_TARGETS) {
        if (!customizedTargets.has(target)) {
          const scaled = Math.min(60, Math.max(10, Math.round(nextStyles[target].fontSize * ratio)));
          nextStyles[target] = { ...nextStyles[target], fontSize: scaled };
        }
      }
      return {
        ...prev,
        receiptFontSize: clampedBase,
        elementStyles: nextStyles,
      };
    });
  };

  const handleResetAllFontsToBase = () => {
    const basePx = settings.receiptFontSize || 30;
    setCustomizedTargets(new Set());
    setSettings((prev) => {
      const nextStyles = { ...prev.elementStyles };
      for (const target of ALL_TEXT_TARGETS) {
        const bonus = target === 'storeName' || target === 'total' ? 4 : target === 'footer' || target === 'address' || target === 'phone' ? -6 : 0;
        nextStyles[target] = {
          ...nextStyles[target],
          fontSize: Math.min(60, Math.max(10, basePx + bonus)),
        };
      }
      return { ...prev, elementStyles: nextStyles };
    });
    showNotice('info', 'تمت إعادة جميع النصوص لتتناسب مع الحجم الأساسي');
  };

  const updateIndependentTextTarget = (
    target: ElementFontTargetKey,
    patch: Partial<{ fontSize: number; fontWeight: FontWeightValue; align: TextAlign }>
  ) => {
    if (typeof patch.fontSize === 'number') {
      setCustomizedTargets((prev) => new Set(prev).add(target));
    }
    setSettings((prev) => ({
      ...prev,
      elementStyles: {
        ...prev.elementStyles,
        [target]: {
          ...prev.elementStyles[target],
          ...patch,
        },
      },
    }));
  };

  const handleSelectElementFromPreview = (el: ReceiptElementKey) => {
    setSelectedElement(el);
    if (el === 'logo' || el === 'barcode') {
      setActiveSection('brand');
    } else {
      setActiveSection('text');
    }
    setMobilePane('edit');
  };

  // Auto-convert logo to crisp B&W thermal PNG when user uploads a new logo
  const convertUrlToThermalBw = async (srcUrl: string, threshold = settings.logoThreshold || 140) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('تعذر تحميل صورة الشعار'));
      img.src = srcUrl;
    });
    const targetW = 360;
    const aspect = img.naturalHeight > 0 && img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : 0.5;
    const targetH = Math.max(32, Math.round(targetW * aspect));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const data = ctx.getImageData(0, 0, targetW, targetH).data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const bw = lum < threshold ? 0 : 255;
      data[i] = bw;
      data[i + 1] = bw;
      data[i + 2] = bw;
      data[i + 3] = 255;
    }
    ctx.putImageData(new ImageData(data, targetW, targetH), 0, 0);
    return canvas.toDataURL('image/png');
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const data: any = await res.json();
      if (data.success && data.url) {
        let bwDataUrl = '';
        try {
          bwDataUrl = await convertUrlToThermalBw(data.url);
        } catch {}
        setSettings((prev) => ({
          ...prev,
          logoUrl: data.url,
          logoMonochrome: true,
          logoMonochromeDataUrl: bwDataUrl,
        }));
        showNotice('success', 'تم تحديث صورة الشعار وتجهيزها للطباعة الحرارية');
      } else {
        showNotice('error', data.error || 'تعذر رفع صورة الشعار');
      }
    } catch (err: any) {
      showNotice('error', err?.message || 'حدث خطأ أثناء رفع الشعار');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await updatePrintingSettings(settings);
      if (res.success && res.settings) {
        const normalized = normalizePrintingSettings(res.settings);
        setSettings(normalized);
        setSavedSettings(normalized);
        try {
          localStorage.setItem('ghazal_pos_printing_settings', JSON.stringify(normalized));
        } catch {}
        showNotice('success', 'تم حفظ تصميم الفاتورة بنجاح');
      } else {
        showNotice('error', res.error || 'تعذر حفظ التصميم');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardEdits = () => {
    setSettings(savedSettings);
    setSelectedElement(null);
    showNotice('info', 'تم إلغاء التعديلات غير المحفوظة والعودة لآخر تصميم محفوظ');
  };

  const handleRollbackPrevious = async () => {
    setSaving(true);
    try {
      const res = await rollbackToLastConfirmedGoodPrintingSettings();
      if (res.success && res.settings) {
        const normalized = normalizePrintingSettings(res.settings);
        setSettings(normalized);
        setSavedSettings(normalized);
        setShowPrintConfirmBar(false);
        showNotice('success', 'تم الرجوع إلى الشكل السابق بنجاح');
      } else {
        showNotice('error', res.error || 'لا يوجد تصميم سابق محفوظ');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaults = async () => {
    setSaving(true);
    try {
      const res = await restoreDefaultPrintingSettings();
      if (res.success && res.settings) {
        const normalized = normalizePrintingSettings(res.settings);
        setSettings(normalized);
        setSavedSettings(normalized);
        setCustomizedTargets(new Set());
        showNotice('success', 'تمت استعادة الشكل الافتراضي للفاتورة');
      } else {
        showNotice('error', res.error || 'تعذر استعادة الشكل الافتراضي');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTestPrint = async (mode: 'print' | 'pdf' = 'print') => {
    setPrintingTest(true);
    try {
      const rendered = renderReceiptHtmlDocument(settings, selectedScenario.data);
      const electronAPI = (window as any)?.electronAPI;

      if (
        mode === 'print' &&
        electronAPI?.printReceipt &&
        (settings.printEngine === 'windows-normal' ||
          settings.printEngine === 'windows-silent' ||
          settings.printEngine === 'escpos')
      ) {
        const result = await electronAPI.printReceipt({
          invoiceNumber: selectedScenario.data.invoiceNumber,
          reference: selectedScenario.data.reference,
          date: selectedScenario.data.createdAtIso,
          cashierName: selectedScenario.data.cashierName,
          paymentMethod: selectedScenario.data.paymentMethodCode,
          items: selectedScenario.data.items.map((it) => ({
            name: it.name,
            quantity: it.quantity,
            unitPriceFils: it.unitPriceFils,
            totalFils: it.lineTotalFils,
          })),
          subtotalFils: selectedScenario.data.subtotalFils,
          taxFils: 0,
          discountFils: selectedScenario.data.discountFils,
          grossTotalFils: selectedScenario.data.finalTotalFils,
          renderedHtml: rendered.documentHtml,
          settingsVersion: settings.version,
          settings,
        });
        if (result?.success) {
          setShowPrintConfirmBar(true);
          showNotice('info', 'تم إرسال الفاتورة التجريبية إلى الطابعة. تحقق من الورقة المطبوعة.');
          return;
        }
      }

      if (mode === 'pdf' && electronAPI?.exportReceiptPdf) {
        const pdfRes = await electronAPI.exportReceiptPdf({
          invoiceNumber: selectedScenario.data.invoiceNumber,
          reference: selectedScenario.data.reference,
          date: selectedScenario.data.createdAtIso,
          cashierName: selectedScenario.data.cashierName,
          paymentMethod: selectedScenario.data.paymentMethodCode,
          items: selectedScenario.data.items.map((it) => ({
            name: it.name,
            quantity: it.quantity,
            unitPriceFils: it.unitPriceFils,
            totalFils: it.lineTotalFils,
          })),
          subtotalFils: selectedScenario.data.subtotalFils,
          taxFils: 0,
          discountFils: selectedScenario.data.discountFils,
          grossTotalFils: selectedScenario.data.finalTotalFils,
          renderedHtml: rendered.documentHtml,
          settings,
        });
        if (pdfRes?.success) {
          showNotice('success', 'تم حفظ ملف المعاينة PDF في التنزيلات');
          return;
        }
      }

      const ok = await printReceiptHtmlDocument(rendered.documentHtml);
      if (ok) {
        if (mode === 'print') setShowPrintConfirmBar(true);
        showNotice(
          'success',
          mode === 'pdf'
            ? 'اختر "حفظ كـ PDF" لحفظ التصميم بنفس المقاس والخطوط'
            : 'تم إرسال الفاتورة التجريبية للطباعة بدون إنشاء فاتورة مبيعات'
        );
      } else {
        showNotice('error', 'تعذر فتح نافذة الطباعة التجريبية');
      }
    } finally {
      setPrintingTest(false);
    }
  };

  const handleConfirmSuccessfulPrint = async () => {
    setSaving(true);
    try {
      const res = await confirmSuccessfulPrintSettings(settings);
      if (res.success && res.settings) {
        const normalized = normalizePrintingSettings(res.settings);
        setSettings(normalized);
        setSavedSettings(normalized);
        setShowPrintConfirmBar(false);
        showNotice('success', 'تم اعتماد هذا التصميم وحفظه كآخر طباعة ناجحة في غزل');
      } else {
        showNotice('error', res.error || 'تعذر اعتماد التصميم');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleBatchTestPrint = async () => {
    setPrintingTest(true);
    try {
      const targetIds = ['single-item', 'five-items', 'twenty-items', 'fifty-items'];
      const scenarios = RECEIPT_TEST_SCENARIOS.filter((s) => targetIds.includes(s.id));
      const renderedList = scenarios.map((sc) => renderReceiptHtmlDocument(settings, sc.data));
      const combinedBodies = renderedList
        .map(
          (r) =>
            `<div style="break-after:page;page-break-after:always;padding-bottom:6mm;">${r.bodyHtml}</div>`
        )
        .join('\n');
      const combinedHtml = renderedList[0].documentHtml.replace(
        renderedList[0].bodyHtml,
        combinedBodies
      );
      const ok = await printReceiptHtmlDocument(combinedHtml);
      if (ok) showNotice('success', 'تم تجهيز دفعة الاختبار (1، 5، 20، 50 منتجاً) للطباعة');
    } finally {
      setPrintingTest(false);
    }
  };

  const handleRollbackVersion = async (version: number) => {
    setSaving(true);
    try {
      const res = await rollbackPrintingVersion(version);
      if (res.success && res.settings) {
        const normalized = normalizePrintingSettings(res.settings);
        setSettings(normalized);
        setSavedSettings(normalized);
        showNotice('success', `تمت استعادة النسخة v${version}`);
      } else {
        showNotice('error', res.error || 'تعذر استعادة النسخة');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghazal-receipt-design-v${settings.version || 1}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotice('success', 'تم تصدير ملف التصميم (JSON)');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importPrintingSettingsJson(text);
      if (res.success && res.settings) {
        const normalized = normalizePrintingSettings(res.settings);
        setSettings(normalized);
        setSavedSettings(normalized);
        showNotice('success', 'تم استيراد التصميم وحفظه بنجاح');
      } else {
        showNotice('error', res.error || 'ملف الإعدادات غير صالح');
      }
    } finally {
      if (jsonInputRef.current) jsonInputRef.current.value = '';
    }
  };

  const moveElement = (index: number, delta: number) => {
    setSettings((prev) => {
      const order = [...prev.elementOrder];
      const target = index + delta;
      if (target < 0 || target >= order.length) return prev;
      const [item] = order.splice(index, 1);
      order.splice(target, 0, item);
      return { ...prev, elementOrder: order };
    });
  };

  const handleElementDrop = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    setSettings((prev) => {
      const order = [...prev.elementOrder];
      const [moved] = order.splice(dragIndex, 1);
      order.splice(targetIndex, 0, moved);
      return { ...prev, elementOrder: order };
    });
    setDragIndex(null);
  };

  const moveBarcodeInOrder = (position: 'top' | 'middle' | 'bottom') => {
    setSettings((prev) => {
      const order: ReceiptElementKey[] = prev.elementOrder.filter((k) => k !== 'barcode');
      if (position === 'top') {
        order.splice(1, 0, 'barcode');
      } else if (position === 'middle') {
        const totalIdx = order.indexOf('total');
        order.splice(totalIdx >= 0 ? totalIdx + 1 : Math.floor(order.length / 2), 0, 'barcode');
      } else {
        const footerIdx = order.indexOf('footer');
        order.splice(footerIdx >= 0 ? footerIdx : order.length, 0, 'barcode');
      }
      return { ...prev, elementOrder: order };
    });
  };

  // Selected element quick editor (shown when clicking directly inside the Live Preview)
  const renderSelectedElementCard = () => {
    if (!selectedElement) return null;
    const elMeta = RECEIPT_ELEMENT_LABELS[selectedElement];
    const fontTarget = ELEMENT_TO_FONT_TARGET[selectedElement];
    const isProtected = PROTECTED_ELEMENTS.has(selectedElement);

    return (
      <div className="bg-pink-50/70 border-2 border-[#E6007E] rounded-3xl p-4 space-y-3 shadow-sm animate-fade-in">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-[#E6007E] text-white text-[11px] font-black">
              محدد الآن
            </span>
            <h3 className="text-sm sm:text-base font-black text-zinc-900">
              {elMeta?.ar || selectedElement}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {!isProtected && (
              <button
                type="button"
                onClick={() =>
                  setSettings((p) => {
                    const nextVis = !p.visibleElements[selectedElement];
                    return {
                      ...p,
                      showShopLogo: selectedElement === 'logo' ? nextVis : p.showShopLogo,
                      showBarcodeOnReceipt:
                        selectedElement === 'barcode' ? nextVis : p.showBarcodeOnReceipt,
                      visibleElements: { ...p.visibleElements, [selectedElement]: nextVis },
                    };
                  })
                }
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-pink-200 text-xs font-bold text-zinc-800 cursor-pointer"
              >
                {settings.visibleElements[selectedElement] ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[#E6007E]" />
                    <span>ظاهر</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
                    <span>مخفي</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedElement(null)}
              className="p-1.5 rounded-xl bg-white border border-pink-200 text-zinc-500 hover:text-zinc-900 cursor-pointer"
              title="إغلاق التحديد"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {selectedElement === 'logo' && (
          <div className="space-y-3">
            <SimpleStepperControl
              label="حجم الشعار"
              value={settings.logoWidthPx}
              min={40}
              max={240}
              step={5}
              unit="px"
              presets={[
                { label: 'صغير', value: 85 },
                { label: 'متوسط', value: 140 },
                { label: 'كبير', value: 195 },
              ]}
              onChange={(val) => setSettings((p) => ({ ...p, logoWidthPx: val }))}
            />
            <AlignmentPicker
              label="مكان الشعار"
              value={settings.logoAlign}
              onChange={(align) => setSettings((p) => ({ ...p, logoAlign: align }))}
            />
          </div>
        )}

        {selectedElement === 'barcode' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SimpleStepperControl
              label="عرض الباركود"
              value={settings.barcodeWidthPercent}
              min={50}
              max={100}
              step={2}
              unit="%"
              onChange={(val) => setSettings((p) => ({ ...p, barcodeWidthPercent: val }))}
            />
            <SimpleStepperControl
              label="طول الباركود"
              value={settings.barcodeHeightPx}
              min={28}
              max={110}
              step={2}
              unit="px"
              onChange={(val) => setSettings((p) => ({ ...p, barcodeHeightPx: val }))}
            />
          </div>
        )}

        {selectedElement !== 'logo' && fontTarget && (
          <div className="space-y-3">
            <SimpleStepperControl
              label={`حجم الكتابة — ${elMeta?.ar || ''}`}
              value={settings.elementStyles[fontTarget].fontSize}
              min={12}
              max={56}
              step={1}
              unit="px"
              presets={[
                { label: 'صغير', value: 22 },
                { label: 'متوسط', value: 30 },
                { label: 'كبير', value: 38 },
              ]}
              onChange={(val) => updateIndependentTextTarget(fontTarget, { fontSize: val })}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <AlignmentPicker
                value={settings.elementStyles[fontTarget].align}
                onChange={(align) => updateIndependentTextTarget(fontTarget, { align })}
              />
              <button
                type="button"
                onClick={() =>
                  updateIndependentTextTarget(fontTarget, {
                    fontWeight: settings.elementStyles[fontTarget].fontWeight >= 700 ? 400 : 800,
                  })
                }
                className={`flex items-center justify-center gap-2 rounded-2xl border p-2.5 text-xs font-black cursor-pointer transition ${
                  settings.elementStyles[fontTarget].fontWeight >= 700
                    ? 'bg-[#1A1A1A] text-white border-[#1A1A1A]'
                    : 'bg-white text-zinc-700 border-zinc-200'
                }`}
              >
                <Bold className="w-4 h-4" />
                <span>خط عريض</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="p-3 sm:p-5 lg:p-6 max-w-[1440px] mx-auto space-y-4 font-sans pb-28" dir="rtl">
      <link rel="stylesheet" href={GOOGLE_FONTS_STYLESHEET_URL} />

      {/* Simple Clean Header */}
      <div className="bg-white rounded-3xl border border-zinc-200 shadow-xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-zinc-900">تصميم الفاتورة</h1>
          <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
            عدّل شكل فاتورتك بسهولة — اضغط على أي عنصر داخل المعاينة لتكبيره أو تعديله مباشرة
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasUnsavedChanges && (
            <span className="px-3 py-1.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-black">
              لديك تعديلات غير محفوظة
            </span>
          )}
          <span className="px-3 py-1.5 rounded-full bg-zinc-100 text-zinc-600 text-xs font-bold">
            ورق حراري {settings.receiptWidthMm}mm
          </span>
        </div>
      </div>

      {/* Notifications & Safety Warnings */}
      {toast && (
        <div
          className={`px-4 py-3 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : toast.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-blue-50 border-blue-200 text-blue-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {userSafetyWarnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 space-y-1 text-xs font-bold text-amber-900">
          {userSafetyWarnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Post-Test Print Confirmation Bar */}
      {showPrintConfirmBar && (
        <div className="bg-emerald-50 border-2 border-emerald-400 rounded-3xl p-4 space-y-3 shadow-sm">
          <div className="text-sm font-black text-emerald-950 flex items-center gap-2">
            <Printer className="w-5 h-5 text-emerald-700" />
            <span>هل خرجت الفاتورة الورقية من الطابعة بالشكل المطلوب؟</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={handleConfirmSuccessfulPrint}
              disabled={saving}
              className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
            >
              ✓ الطباعة ممتازة — اعتماد هذا التصميم
            </button>
            <button
              type="button"
              onClick={() => setShowPrintConfirmBar(false)}
              className="py-2.5 px-4 rounded-xl bg-white border border-emerald-300 text-emerald-900 text-xs font-bold cursor-pointer"
            >
              الطباعة غير مناسبة — متابعة التعديل
            </button>
            <button
              type="button"
              onClick={handleRollbackPrevious}
              disabled={saving}
              className="py-2.5 px-4 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
            >
              الرجوع للتصميم السابق
            </button>
          </div>
        </div>
      )}

      {/* Phone Toggle (Edit vs Preview) */}
      <div className="lg:hidden grid grid-cols-2 gap-2 bg-white p-1.5 rounded-2xl border border-zinc-200 shadow-xs">
        <button
          type="button"
          onClick={() => setMobilePane('edit')}
          className={`py-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
            mobilePane === 'edit' ? 'bg-[#1A1A1A] text-white' : 'text-zinc-600'
          }`}
        >
          <Type className="w-4 h-4" />
          <span>تعديل الفاتورة</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className={`py-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
            mobilePane === 'preview' ? 'bg-[#E6007E] text-white' : 'text-zinc-600'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>شكل الفاتورة</span>
        </button>
      </div>

      {/* 4 Clean Sections Navigation */}
      <div
        className={`${mobilePane === 'preview' ? 'hidden lg:grid' : 'grid'} grid-cols-2 sm:grid-cols-4 gap-2.5 bg-white p-2.5 rounded-3xl border border-zinc-200 shadow-xs`}
      >
        {[
          { id: 'text' as const, title: 'الكتابة والخطوط', Icon: Type },
          { id: 'brand' as const, title: 'الشعار والباركود', Icon: ImageIcon },
          { id: 'order' as const, title: 'ترتيب الفاتورة', Icon: ListOrdered },
          { id: 'advanced' as const, title: 'الإعدادات المتقدمة', Icon: SlidersHorizontal },
        ].map(({ id, title, Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveSection(id);
                if (id === 'advanced') setIsAdvancedOpen(true);
                setMobilePane('edit');
              }}
              className={`flex items-center justify-center gap-2 py-3 px-3 rounded-2xl text-xs sm:text-sm font-black transition cursor-pointer ${
                active
                  ? 'bg-[#1A1A1A] text-white shadow-sm'
                  : 'bg-zinc-50 hover:bg-zinc-100 text-zinc-700 border border-zinc-200/80'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E6007E]' : 'text-zinc-500'}`} />
              <span>{title}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split: Right Editor Controls + Left Sticky Interactive Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_370px] gap-5 items-start">
        {/* RIGHT SIDE: 4 SIMPLE SECTIONS */}
        <div className={`space-y-4 min-w-0 ${mobilePane === 'preview' ? 'hidden lg:block' : 'block'}`}>
          {renderSelectedElementCard()}

          {/* SECTION 1: الكتابة والخطوط */}
          {activeSection === 'text' && (
            <section className="bg-white rounded-3xl border border-zinc-200 p-4 sm:p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                <h2 className="text-base font-black text-zinc-900">1. الكتابة والخطوط</h2>
                <button
                  type="button"
                  onClick={handleResetAllFontsToBase}
                  className="text-xs font-bold px-3 py-1.5 rounded-xl bg-pink-50 hover:bg-pink-100 text-[#E6007E] border border-pink-200 cursor-pointer"
                >
                  إعادة جميع النصوص إلى الحجم الأساسي
                </button>
              </div>

              <SimpleStepperControl
                label="حجم الكتابة الأساسي (الافتراضي 30)"
                value={settings.receiptFontSize}
                min={12}
                max={54}
                step={1}
                unit="px"
                presets={[
                  { label: 'صغير', value: 22 },
                  { label: 'متوسط', value: 30 },
                  { label: 'كبير', value: 38 },
                ]}
                onChange={handleBaseFontChange}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SimpleStepperControl
                  label="حجم اسم المحل"
                  value={settings.elementStyles.storeName.fontSize}
                  min={14}
                  max={60}
                  step={1}
                  unit="px"
                  onChange={(val) => updateIndependentTextTarget('storeName', { fontSize: val })}
                />
                <SimpleStepperControl
                  label="حجم المجموع النهائي"
                  value={settings.elementStyles.total.fontSize}
                  min={14}
                  max={60}
                  step={1}
                  unit="px"
                  onChange={(val) => updateIndependentTextTarget('total', { fontSize: val })}
                />
                <SimpleStepperControl
                  label="حجم أسماء المنتجات"
                  value={settings.elementStyles.productName.fontSize}
                  min={12}
                  max={52}
                  step={1}
                  unit="px"
                  onChange={(val) => updateIndependentTextTarget('productName', { fontSize: val })}
                />
                <SimpleStepperControl
                  label="حجم الأسعار والكميات"
                  value={settings.elementStyles.unitPrice.fontSize}
                  min={12}
                  max={52}
                  step={1}
                  unit="px"
                  onChange={(val) => {
                    updateIndependentTextTarget('unitPrice', { fontSize: val });
                    updateIndependentTextTarget('quantity', { fontSize: val });
                  }}
                />
                <SimpleStepperControl
                  label="حجم عبارة الشكر"
                  value={settings.elementStyles.thankYou.fontSize}
                  min={12}
                  max={52}
                  step={1}
                  unit="px"
                  onChange={(val) => updateIndependentTextTarget('thankYou', { fontSize: val })}
                />
                <SimpleStepperControl
                  label="المسافة بين السطور"
                  value={settings.lineHeight}
                  min={1.0}
                  max={2.2}
                  step={0.05}
                  onChange={(val) => setSettings((p) => ({ ...p, lineHeight: val }))}
                />
              </div>

              {/* Font Family Selector with live Arabic example */}
              <div className="space-y-2 bg-zinc-50 border border-zinc-200 rounded-2xl p-3.5">
                <label className="block text-xs sm:text-sm font-black text-zinc-900">نوع الخط</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SUPPORTED_FONT_OPTIONS.map((f) => {
                    const selected = settings.fontFamily === f.family;
                    return (
                      <button
                        key={f.family}
                        type="button"
                        onClick={() =>
                          setSettings((p) => ({ ...p, fontFamily: f.family as SupportedFontFamily }))
                        }
                        className={`p-3 rounded-2xl border text-right transition cursor-pointer ${
                          selected
                            ? 'border-[#E6007E] bg-pink-50/70 ring-2 ring-[#E6007E]/20'
                            : 'border-zinc-200 bg-white hover:bg-zinc-100/70'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-zinc-700">
                          <span>{f.family}</span>
                          {selected && <CheckCircle2 className="w-4 h-4 text-[#E6007E]" />}
                        </div>
                        <div
                          className="text-sm font-bold text-zinc-900 mt-1"
                          style={{ fontFamily: `'${f.family}', Arial, sans-serif` }}
                        >
                          مثال: محل غزل للمكياج 12.500
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <AlignmentPicker
                  label="محاذاة النصوص"
                  value={settings.elementStyles.base.align}
                  onChange={(align) => updateIndependentTextTarget('base', { align })}
                />
                <button
                  type="button"
                  onClick={() => {
                    const makeBold = settings.elementStyles.productName.fontWeight < 700;
                    const weight: FontWeightValue = makeBold ? 700 : 400;
                    setSettings((p) => ({
                      ...p,
                      elementStyles: {
                        ...p.elementStyles,
                        base: { ...p.elementStyles.base, fontWeight: weight },
                        productName: { ...p.elementStyles.productName, fontWeight: weight },
                        unitPrice: { ...p.elementStyles.unitPrice, fontWeight: weight },
                        quantity: { ...p.elementStyles.quantity, fontWeight: weight },
                      },
                    }));
                  }}
                  className={`flex items-center justify-center gap-2 rounded-2xl border p-3 text-xs sm:text-sm font-black cursor-pointer transition ${
                    settings.elementStyles.productName.fontWeight >= 700
                      ? 'bg-[#1A1A1A] text-white border-[#1A1A1A]'
                      : 'bg-zinc-50 text-zinc-800 border-zinc-200'
                  }`}
                >
                  <Bold className="w-4 h-4" />
                  <span>خط عريض للمنتجات والأسعار</span>
                </button>
              </div>
            </section>
          )}

          {/* SECTION 2: الشعار والباركود */}
          {activeSection === 'brand' && (
            <div className="space-y-4">
              {/* Card 1: شعار المحل */}
              <section className="bg-white rounded-3xl border border-zinc-200 p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                  <h2 className="text-base font-black text-zinc-900">شعار المحل</h2>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((p) => ({
                        ...p,
                        showShopLogo: !p.showShopLogo,
                        visibleElements: { ...p.visibleElements, logo: !p.showShopLogo },
                      }))
                    }
                    className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
                      settings.showShopLogo
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                    }`}
                  >
                    {settings.showShopLogo ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    <span>{settings.showShopLogo ? 'الشعار ظاهر' : 'الشعار مخفي'}</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4 bg-zinc-50 border border-zinc-200 rounded-2xl p-4">
                  <div className="w-32 h-24 bg-white border border-zinc-200 rounded-xl flex items-center justify-center p-2 shrink-0">
                    <img
                      src={
                        settings.logoMonochrome && settings.logoMonochromeDataUrl
                          ? settings.logoMonochromeDataUrl
                          : settings.logoUrl
                      }
                      alt="شعار غزل"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 space-y-2 text-center sm:text-right">
                    <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                      <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1A1A1A] hover:bg-black text-white text-xs font-black cursor-pointer">
                        <Upload className="w-4 h-4" />
                        <span>{uploadingLogo ? 'جاري الرفع...' : 'تغيير الشعار'}</span>
                        <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((p) => ({
                            ...p,
                            logoWidthPx: DEFAULT_PRINTING_SETTINGS.logoWidthPx,
                            logoHeightPx: DEFAULT_PRINTING_SETTINGS.logoHeightPx,
                            logoMarginTopPx: DEFAULT_PRINTING_SETTINGS.logoMarginTopPx,
                            logoMarginBottomPx: DEFAULT_PRINTING_SETTINGS.logoMarginBottomPx,
                          }))
                        }
                        className="px-3.5 py-2.5 rounded-xl bg-white border border-zinc-300 text-xs font-bold cursor-pointer"
                      >
                        استعادة الحجم الأصلي
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      يتم الحفاظ على أبعاد الشعار وتحويله تلقائياً لوضوح الطباعة الحرارية بالأبيض والأسود.
                    </p>
                  </div>
                </div>

                <SimpleStepperControl
                  label="حجم الشعار"
                  value={settings.logoWidthPx}
                  min={40}
                  max={240}
                  step={5}
                  unit="px"
                  presets={[
                    { label: 'صغير', value: 85 },
                    { label: 'متوسط', value: 140 },
                    { label: 'كبير', value: 195 },
                  ]}
                  onChange={(val) => setSettings((p) => ({ ...p, logoWidthPx: val }))}
                />

                <AlignmentPicker
                  label="مكان الشعار"
                  value={settings.logoAlign}
                  onChange={(align) => setSettings((p) => ({ ...p, logoAlign: align }))}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <SimpleStepperControl
                    label="المسافة قبل الشعار"
                    value={settings.logoMarginTopPx}
                    min={0}
                    max={30}
                    step={2}
                    unit="px"
                    onChange={(val) => setSettings((p) => ({ ...p, logoMarginTopPx: val }))}
                  />
                  <SimpleStepperControl
                    label="المسافة بعد الشعار"
                    value={settings.logoMarginBottomPx}
                    min={0}
                    max={30}
                    step={2}
                    unit="px"
                    onChange={(val) => setSettings((p) => ({ ...p, logoMarginBottomPx: val }))}
                  />
                </div>
              </section>

              {/* Card 2: باركود الفاتورة */}
              <section className="bg-white rounded-3xl border border-zinc-200 p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                  <h2 className="text-base font-black text-zinc-900">باركود الفاتورة</h2>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((p) => ({
                          ...p,
                          showBarcodeOnReceipt: !p.showBarcodeOnReceipt,
                          visibleElements: { ...p.visibleElements, barcode: !p.showBarcodeOnReceipt },
                        }))
                      }
                      className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black cursor-pointer ${
                        settings.showBarcodeOnReceipt
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                      }`}
                    >
                      {settings.showBarcodeOnReceipt ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      <span>{settings.showBarcodeOnReceipt ? 'الباركود ظاهر' : 'الباركود مخفي'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((p) => ({
                          ...p,
                          barcodeWidthPercent: DEFAULT_PRINTING_SETTINGS.barcodeWidthPercent,
                          barcodeHeightPx: DEFAULT_PRINTING_SETTINGS.barcodeHeightPx,
                          elementStyles: {
                            ...p.elementStyles,
                            barcodeText: {
                              ...p.elementStyles.barcodeText,
                              fontSize: DEFAULT_PRINTING_SETTINGS.elementStyles.barcodeText.fontSize,
                            },
                          },
                        }))
                      }
                      className="px-3 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-xs font-bold cursor-pointer"
                    >
                      استعادة الحجم الافتراضي
                    </button>
                  </div>
                </div>

                {/* Live Real Code 128 Preview */}
                <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 flex flex-col items-center">
                  <BarcodeSvg
                    value={selectedScenario.data.invoiceNumber}
                    barHeight={settings.barcodeHeightPx}
                    widthPercent={settings.barcodeWidthPercent}
                    quietZoneModules={settings.barcodeQuietZoneModules}
                    showText={settings.showBarcodeText}
                    textSize={Math.min(28, settings.elementStyles.barcodeText.fontSize)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <SimpleStepperControl
                    label="عرض الباركود"
                    value={settings.barcodeWidthPercent}
                    min={50}
                    max={100}
                    step={2}
                    unit="%"
                    onChange={(val) => setSettings((p) => ({ ...p, barcodeWidthPercent: val }))}
                  />
                  <SimpleStepperControl
                    label="طول الباركود"
                    value={settings.barcodeHeightPx}
                    min={28}
                    max={110}
                    step={2}
                    unit="px"
                    onChange={(val) => setSettings((p) => ({ ...p, barcodeHeightPx: val }))}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <SimpleStepperControl
                    label="حجم رقم الفاتورة أسفل الباركود"
                    value={settings.elementStyles.barcodeText.fontSize}
                    min={12}
                    max={48}
                    step={1}
                    unit="px"
                    onChange={(val) => updateIndependentTextTarget('barcodeText', { fontSize: val })}
                  />

                  <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-3.5 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-black text-zinc-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.showBarcodeText}
                        onChange={(e) =>
                          setSettings((p) => ({ ...p, showBarcodeText: e.target.checked }))
                        }
                      />
                      <span>إظهار رقم الفاتورة أسفل الباركود</span>
                    </label>
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      <button type="button" onClick={() => moveBarcodeInOrder('top')} className="py-2 rounded-xl bg-white border text-xs font-bold cursor-pointer">أعلى</button>
                      <button type="button" onClick={() => moveBarcodeInOrder('middle')} className="py-2 rounded-xl bg-white border text-xs font-bold cursor-pointer">وسط</button>
                      <button type="button" onClick={() => moveBarcodeInOrder('bottom')} className="py-2 rounded-xl bg-white border text-xs font-bold cursor-pointer">أسفل</button>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* SECTION 3: ترتيب الفاتورة */}
          {activeSection === 'order' && (
            <section className="bg-white rounded-3xl border border-zinc-200 p-4 sm:p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-3">
                <div>
                  <h2 className="text-base font-black text-zinc-900">3. ترتيب الفاتورة</h2>
                  <p className="text-xs text-zinc-500">
                    رتّب العناصر للأعلى والأسفل أو أخفِ العناصر الاختيارية (البيانات المالية الأساسية محمية).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettings((p) => ({ ...p, elementOrder: [...DEFAULT_ELEMENT_ORDER] }))}
                  className="px-3.5 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-xs font-bold cursor-pointer"
                >
                  استعادة الترتيب الأصلي
                </button>
              </div>

              <SimpleStepperControl
                label="المسافة بين العناصر"
                value={settings.sectionGapPx}
                min={0}
                max={20}
                step={1}
                unit="px"
                presets={[
                  { label: 'متقارب', value: 3 },
                  { label: 'متوسط', value: 6 },
                  { label: 'متباعد', value: 12 },
                ]}
                onChange={(val) => setSettings((p) => ({ ...p, sectionGapPx: val }))}
              />

              <div className="space-y-2">
                {settings.elementOrder.map((elKey, idx) => {
                  const meta = RECEIPT_ELEMENT_LABELS[elKey];
                  const isProtected = PROTECTED_ELEMENTS.has(elKey);
                  const isVisible = isProtected ? true : settings.visibleElements[elKey];

                  return (
                    <div
                      key={elKey}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleElementDrop(idx)}
                      onClick={() => setSelectedElement(elKey)}
                      className={`flex items-center justify-between gap-2 p-3 rounded-2xl border transition cursor-pointer ${
                        selectedElement === elKey
                          ? 'border-[#E6007E] bg-pink-50/50'
                          : 'border-zinc-200 bg-zinc-50/80 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GripVertical className="w-4 h-4 text-zinc-400 shrink-0 cursor-grab" />
                        <span className="text-xs sm:text-sm font-black text-zinc-900 truncate">
                          {meta?.ar || elKey}
                        </span>
                        {isProtected && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-200/80 text-zinc-600 text-[10px] font-bold shrink-0">
                            <Lock className="w-2.5 h-2.5" />
                            <span>أساسي</span>
                          </span>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!isProtected && (
                          <button
                            type="button"
                            onClick={() =>
                              setSettings((p) => ({
                                ...p,
                                showShopLogo: elKey === 'logo' ? !isVisible : p.showShopLogo,
                                showBarcodeOnReceipt:
                                  elKey === 'barcode' ? !isVisible : p.showBarcodeOnReceipt,
                                visibleElements: { ...p.visibleElements, [elKey]: !isVisible },
                              }))
                            }
                            className={`p-2 rounded-xl border cursor-pointer ${
                              isVisible
                                ? 'bg-white border-zinc-300 text-zinc-800'
                                : 'bg-zinc-200 border-zinc-300 text-zinc-500'
                            }`}
                            title={isVisible ? 'إخفاء العنصر' : 'إظهار العنصر'}
                          >
                            {isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => moveElement(idx, -1)}
                          className="p-2 rounded-xl bg-white border border-zinc-300 hover:bg-zinc-100 cursor-pointer"
                          title="تحريك للأعلى"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveElement(idx, 1)}
                          className="p-2 rounded-xl bg-white border border-zinc-300 hover:bg-zinc-100 cursor-pointer"
                          title="تحريك للأسفل"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Simple Store Text Fields */}
              <div className="pt-3 border-t border-zinc-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">اسم المحل</label>
                  <input
                    type="text"
                    value={settings.receiptHeader}
                    onChange={(e) => setSettings((p) => ({ ...p, receiptHeader: e.target.value }))}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">السطر الثاني في رأس الفاتورة</label>
                  <input
                    type="text"
                    value={settings.shopSubtitle}
                    onChange={(e) => setSettings((p) => ({ ...p, shopSubtitle: e.target.value }))}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settings.shopPhone}
                    onChange={(e) => setSettings((p) => ({ ...p, shopPhone: e.target.value }))}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-zinc-700 mb-1">عنوان إضافي وساعات الدوام (اختياري)</label>
                  <input
                    type="text"
                    value={settings.shopAddress}
                    onChange={(e) => setSettings((p) => ({ ...p, shopAddress: e.target.value }))}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-zinc-700 mb-1">عبارة الشكر</label>
                  <input
                    type="text"
                    value={settings.thankYouMessage}
                    onChange={(e) => setSettings((p) => ({ ...p, thankYouMessage: e.target.value }))}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-zinc-700 mb-1">ملاحظات أسفل الفاتورة</label>
                  <textarea
                    rows={2}
                    value={settings.receiptFooter}
                    onChange={(e) => setSettings((p) => ({ ...p, receiptFooter: e.target.value }))}
                    className="w-full border border-zinc-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-3 flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">الإزاحة الأفقية للفاتورة (مم)</label>
                  <input
                    type="number"
                    min={-15}
                    max={15}
                    step={0.5}
                    value={settings.receiptOffsetXmm}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setSettings((p) => ({ ...p, receiptOffsetXmm: Number.isFinite(next) ? next : DEFAULT_PRINTING_SETTINGS.receiptOffsetXmm }));
                    }}
                    className="w-28 border border-zinc-300 rounded-xl px-3 py-2 text-xs font-mono"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSettings((p) => ({ ...p, contentAlignment: 'center', receiptOffsetXmm: 4, marginLeftMm: 2, marginRightMm: 2 }))}
                  className="rounded-xl bg-zinc-900 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  توسيط الفاتورة (4 مم)
                </button>
                <span className="text-xs text-zinc-600">التوسيط الافتراضي هو 4 مم (نقطة الصفر للطابعة). القيمة الأصغر لليسار والأكبر لليمين.</span>
              </div>
            </section>
          )}

          {/* SECTION 4: الإعدادات المتقدمة (مغلق افتراضياً) */}
          {activeSection === 'advanced' && (
            <section className="bg-white rounded-3xl border border-zinc-200 p-4 sm:p-5 space-y-4 shadow-xs">
              <button
                type="button"
                onClick={() => setIsAdvancedOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-right cursor-pointer"
              >
                <div>
                  <h2 className="text-base font-black text-zinc-900">4. الإعدادات المتقدمة والتقنية</h2>
                  <p className="text-xs text-zinc-500">
                    الطابعة، الورق، المحرك، الهوامش، ملصقات المنتجات، التشخيص، وسجل التعديلات
                  </p>
                </div>
                {isAdvancedOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
              </button>

              {isAdvancedOpen && (
                <div className="space-y-5 pt-3 border-t border-zinc-200">
                  <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3 text-xs font-bold text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>
                      تنبيه: هذه الإعدادات تقنية ومخصّصة لفنيّي النظام. لا تغيّر محرك الطباعة أو أبعاد الورق إذا كانت الطابعة تعمل بشكل سليم.
                    </span>
                  </div>

                  {/* Printer & Engine */}
                  <div className="space-y-3 bg-zinc-50 p-4 rounded-2xl border border-zinc-200">
                    <h3 className="text-xs font-black text-zinc-800">الطابعة ومحرك الطباعة</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div><span className="text-zinc-400 block">Printer</span><strong dir="ltr">{settings.printerName}</strong></div>
                      <div><span className="text-zinc-400 block">Driver</span><strong dir="ltr">{settings.printerDriverPackage}</strong></div>
                      <div><span className="text-zinc-400 block">Port</span><strong dir="ltr">{settings.printerPortName}</strong></div>
                      <div><span className="text-zinc-400 block">Width</span><strong dir="ltr">80mm / 72.1mm</strong></div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-bold mb-1">محرك الطباعة</label>
                        <select
                          value={settings.printEngine}
                          onChange={(e) => setSettings((p) => ({ ...p, printEngine: e.target.value as any }))}
                          className="w-full border rounded-xl px-3 py-2 bg-white font-bold"
                        >
                          {PRINT_ENGINE_OPTIONS.map((eng) => (
                            <option key={eng.id} value={eng.id}>{eng.labelAr}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold mb-1">اسم الطابعة في Windows</label>
                        {printerNames.length > 0 ? (
                          <select
                            value={settings.printerName}
                            onChange={(e) => setSettings((p) => ({ ...p, printerName: e.target.value }))}
                            className="w-full border rounded-xl px-3 py-2 bg-white font-mono"
                            dir="ltr"
                          >
                            {printerNames.map((n) => (
                              <option key={n} value={n}>{n}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            dir="ltr"
                            value={settings.printerName}
                            onChange={(e) => setSettings((p) => ({ ...p, printerName: e.target.value }))}
                            className="w-full border rounded-xl px-3 py-2 bg-white font-mono"
                          />
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div><label className="block font-bold mb-1">DPI</label><input type="number" value={settings.printerDpi} onChange={(e) => setSettings((p) => ({ ...p, printerDpi: Number(e.target.value) || 203 }))} className="w-full border rounded-xl px-2.5 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">Dots</label><input type="number" step={8} value={settings.printableWidthDots} onChange={(e) => setSettings((p) => ({ ...p, printableWidthDots: Number(e.target.value) || 576 }))} className="w-full border rounded-xl px-2.5 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">Feed Lines</label><input type="number" value={settings.feedLines} onChange={(e) => setSettings((p) => ({ ...p, feedLines: Number(e.target.value) || 4 }))} className="w-full border rounded-xl px-2.5 py-1.5 bg-white font-mono" /></div>
                      <div>
                        <label className="block font-bold mb-1">القص</label>
                        <select value={settings.cutMode} onChange={(e) => setSettings((p) => ({ ...p, cutMode: e.target.value as any, autoCutter: e.target.value !== 'none' }))} className="w-full border rounded-xl px-2 py-1.5 bg-white">
                          <option value="partial">جزئي</option>
                          <option value="full">كامل</option>
                          <option value="none">بدون</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Paper, Margins, Padding, Scale */}
                  <div className="space-y-3 bg-zinc-50 p-4 rounded-2xl border border-zinc-200 text-xs">
                    <h3 className="font-black text-zinc-800">الورق، الهوامش، المسافة عن الحواف، والتكبير العام</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div><label className="block font-bold mb-1">عرض الورق (mm)</label><input type="number" step="0.1" value={settings.receiptWidthMm} onChange={(e) => setSettings((p) => ({ ...p, receiptWidthMm: Number(e.target.value) || 80 }))} className="w-full border rounded-xl px-2 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">عرض الطباعة (mm)</label><input type="number" step="0.1" value={settings.receiptContentWidthMm} onChange={(e) => setSettings((p) => ({ ...p, receiptContentWidthMm: Number(e.target.value) || 72.1 }))} className="w-full border rounded-xl px-2 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">إزاحة X (mm)</label><input type="number" step="0.5" value={settings.receiptOffsetXmm} onChange={(e) => { const next = Number(e.target.value); setSettings((p) => ({ ...p, receiptOffsetXmm: Number.isFinite(next) ? next : DEFAULT_PRINTING_SETTINGS.receiptOffsetXmm })); }} className="w-full border rounded-xl px-2 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">إزاحة Y (mm)</label><input type="number" step="0.5" value={settings.receiptOffsetYmm} onChange={(e) => setSettings((p) => ({ ...p, receiptOffsetYmm: Number(e.target.value) }))} className="w-full border rounded-xl px-2 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">تكبير الفاتورة</label><input type="number" step="0.05" min={0.5} max={1.5} value={settings.receiptScale} onChange={(e) => setSettings((p) => ({ ...p, receiptScale: Number(e.target.value) || 1 }))} className="w-full border rounded-xl px-2 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">المسافة عن الحواف (px)</label><input type="number" value={settings.paddingRightPx} onChange={(e) => { const v = Number(e.target.value) || 0; setSettings((p) => ({ ...p, paddingRightPx: v, paddingLeftPx: v })); }} className="w-full border rounded-xl px-2 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">Quiet Zone باركود</label><input type="number" min={10} max={24} value={settings.barcodeQuietZoneModules} onChange={(e) => setSettings((p) => ({ ...p, barcodeQuietZoneModules: Math.max(10, Number(e.target.value) || 12) }))} className="w-full border rounded-xl px-2 py-1.5 bg-white font-mono" /></div>
                      <div><label className="block font-bold mb-1">عتبة الشعار B&W</label><input type="number" min={40} max={220} value={settings.logoThreshold} onChange={(e) => setSettings((p) => ({ ...p, logoThreshold: Number(e.target.value) || 140 }))} className="w-full border rounded-xl px-2 py-1.5 bg-white font-mono" /></div>
                    </div>

                    <div className="flex flex-wrap gap-4 pt-1">
                      <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                        <input type="checkbox" checked={settings.wrapLongProductNames} onChange={(e) => setSettings((p) => ({ ...p, wrapLongProductNames: e.target.checked }))} />
                        <span>التفاف الأسماء الطويلة</span>
                      </label>
                      <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                        <input type="checkbox" checked={settings.preserveArabicLigatures} onChange={(e) => setSettings((p) => ({ ...p, preserveArabicLigatures: e.target.checked, letterSpacingPx: e.target.checked ? 0 : p.letterSpacingPx }))} />
                        <span>الحفاظ على اتصال الحروف العربية</span>
                      </label>
                      <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                        <input type="checkbox" checked={settings.autoShrinkToFit} onChange={(e) => setSettings((p) => ({ ...p, autoShrinkToFit: e.target.checked }))} />
                        <span>السماح بالتصغير التلقائي</span>
                      </label>
                    </div>
                  </div>

                  {/* Product Labels (Merged) */}
                  <div className="space-y-3 bg-zinc-50 p-4 rounded-2xl border border-zinc-200 text-xs">
                    <div className="flex items-center gap-2 font-black text-zinc-800">
                      <Tag className="w-4 h-4 text-[#E6007E]" />
                      <span>إعدادات ملصقات الباركود للمنتجات</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['50x30mm', '40x25mm', '60x40mm'] as const).map((sz) => (
                        <button key={sz} type="button" onClick={() => setSettings((p) => ({ ...p, labelPaperSize: sz }))} className={`py-2 rounded-xl font-bold border cursor-pointer ${settings.labelPaperSize === sz ? 'bg-[#E6007E] text-white border-[#E6007E]' : 'bg-white'}`}>
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Scenarios, Batch Test, PDF, Diagnostics, JSON & Audit Log */}
                  <div className="space-y-3 bg-zinc-50 p-4 rounded-2xl border border-zinc-200 text-xs">
                    <h3 className="font-black text-zinc-800">الاختبارات والتشخيص والنسخ الاحتياطي</h3>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={handleBatchTestPrint} disabled={printingTest} className="px-3 py-2 rounded-xl bg-zinc-900 text-white font-bold cursor-pointer flex items-center gap-1.5">
                        <FlaskConical className="w-3.5 h-3.5" />
                        <span>طباعة دفعة (1، 5، 20، 50)</span>
                      </button>
                      <button type="button" onClick={() => handleTestPrint('pdf')} className="px-3 py-2 rounded-xl bg-white border font-bold cursor-pointer flex items-center gap-1.5">
                        <FileDown className="w-3.5 h-3.5" />
                        <span>تحميل المعاينة PDF</span>
                      </button>
                      <button type="button" onClick={handleRestoreDefaults} className="px-3 py-2 rounded-xl bg-white border font-bold cursor-pointer flex items-center gap-1.5">
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>استعادة الشكل الافتراضي</span>
                      </button>
                      <button type="button" onClick={handleExportJson} className="px-3 py-2 rounded-xl bg-white border font-bold cursor-pointer flex items-center gap-1.5">
                        <Download className="w-3.5 h-3.5" />
                        <span>تصدير JSON</span>
                      </button>
                      <button type="button" onClick={() => jsonInputRef.current?.click()} className="px-3 py-2 rounded-xl bg-white border font-bold cursor-pointer flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        <span>استيراد JSON</span>
                      </button>
                      <input ref={jsonInputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportJson} />
                      <button
                        type="button"
                        onClick={async () => {
                          const api = (window as any)?.electronAPI;
                          setExeDiagnostics(
                            api?.getPrinterDiagnostics
                              ? await api.getPrinterDiagnostics(settings.printerName || undefined)
                              : { info: isExeEnvironment ? 'تشخيص EXE جاهز' : 'التشخيص التفصيلي متاح داخل تطبيق الكاشير EXE' }
                          );
                        }}
                        className="px-3 py-2 rounded-xl bg-white border font-bold cursor-pointer"
                      >
                        تشخيص الطابعة
                      </button>
                    </div>

                    {exeDiagnostics && (
                      <pre className="max-h-40 overflow-auto rounded-xl bg-slate-950 p-3 text-[10px] text-emerald-300" dir="ltr">
                        {JSON.stringify(exeDiagnostics, null, 2)}
                      </pre>
                    )}

                    {auditLog.length > 0 && (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pt-2">
                        <div className="font-black text-zinc-700">سجل الإصدارات:</div>
                        {auditLog.slice(0, 12).map((entry) => (
                          <div key={entry.id} className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-zinc-200">
                            <div>
                              <span className="font-mono font-bold text-[#E6007E] me-2" dir="ltr">v{entry.version}</span>
                              <span className="font-bold">{entry.summaryAr}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRollbackVersion(entry.version)}
                              className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 font-bold cursor-pointer shrink-0"
                            >
                              استعادة
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* LEFT SIDE: STICKY INTERACTIVE LIVE PREVIEW */}
        <div
          className={`w-full lg:sticky lg:top-4 bg-white rounded-3xl border border-zinc-200 p-4 space-y-3 shadow-xs ${
            mobilePane === 'preview' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#E6007E]" />
              <h2 className="text-sm font-black text-zinc-900">شكل الفاتورة</h2>
            </div>
            <select
              value={selectedScenarioId}
              onChange={(e) => setSelectedScenarioId(e.target.value)}
              className="border border-zinc-200 rounded-xl px-2.5 py-1.5 text-xs font-bold bg-zinc-50 max-w-[180px]"
            >
              {RECEIPT_TEST_SCENARIOS.map((sc) => (
                <option key={sc.id} value={sc.id}>{sc.titleAr}</option>
              ))}
            </select>
          </div>

          <p className="text-[11px] font-bold text-[#E6007E] text-center bg-pink-50/70 py-1.5 px-2 rounded-xl border border-pink-100">
            اضغط على أي عنصر داخل الفاتورة لتحديده وتعديله مباشرة
          </p>

          <UnifiedReceiptPreview
            settings={settings}
            data={selectedScenario.data}
            previewZoom={previewZoom}
            interactive={true}
            selectedElement={selectedElement}
            onSelectElement={handleSelectElementFromPreview}
          />

          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-zinc-500">
            <span>تقريب العرض:</span>
            <input
              type="range"
              min={0.55}
              max={1.0}
              step={0.05}
              value={previewZoom}
              onChange={(e) => setPreviewZoom(Number(e.target.value))}
              className="w-32 accent-[#E6007E]"
            />
            <span dir="ltr">{Math.round(previewZoom * 100)}%</span>
          </div>
        </div>
      </div>

      {/* Fixed Bottom Bar: 4 Main Actions */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-zinc-200 shadow-[0_-8px_24px_rgba(0,0,0,0.06)] px-3 sm:px-6 py-3">
        <div className="max-w-[1440px] mx-auto grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5">
          <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[#E6007E] hover:bg-[#c4006b] text-white text-xs sm:text-sm font-black shadow-md shadow-pink-600/25 transition cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleTestPrint('print')}
              disabled={printingTest}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#1A1A1A] hover:bg-black text-white text-xs sm:text-sm font-black transition cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-4 h-4 text-pink-400" />
              <span>طباعة تجريبية</span>
            </button>
          </div>

          <div className="col-span-2 sm:col-span-1 flex items-center gap-2">
            <button
              type="button"
              onClick={handleDiscardEdits}
              disabled={!hasUnsavedChanges || saving}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-zinc-100 hover:bg-zinc-200 disabled:opacity-45 text-zinc-800 text-xs font-bold transition cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>إلغاء التعديلات</span>
            </button>

            <button
              type="button"
              onClick={handleRollbackPrevious}
              disabled={saving}
              className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold transition cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
              <span>الرجوع للشكل السابق</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
