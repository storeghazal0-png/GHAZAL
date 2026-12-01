'use client';

import React, { useEffect, useState } from 'react';
import { 
  Printer, Tag, Save, CheckCircle2, RefreshCw, Barcode, FileText, Image as ImageIcon
} from 'lucide-react';
import { updatePrintingSettings, PrintingSettingsRecord } from '@/actions/admin-pos';

interface Props {
  initialSettings: PrintingSettingsRecord;
}

export default function AdminPrintingClient({ initialSettings }: Props) {
  const [settings, setSettings] = useState<PrintingSettingsRecord>(initialSettings);
  const [isLoading, setIsLoading] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [printerNames, setPrinterNames] = useState<string[]>([]);
  const [printerMetadata, setPrinterMetadata] = useState<any>(null);
  const [testMessage, setTestMessage] = useState('');
  const [diagnostics, setDiagnostics] = useState<any>(null);

  useEffect(() => {
    const api = (window as any).electronAPI;
    if (!api?.getPrinters) return;
    api.getPrinters().then((printers: Array<{ name?: string; windows?: any }>) => { setPrinterNames(printers.map(p => p.name || '').filter(Boolean)); const selected = printers.find(p => p.name === initialSettings.printerName) || printers[0]; setPrinterMetadata(selected?.windows || null); }).catch(() => {});
  }, []);

  useEffect(() => {
    // Preserve every value loaded from the database. Only fill values absent in
    // legacy records; resetting offsets/scale here used to discard saved edits.
    setSettings(current => ({
      ...current,
      printerName: current.printerName || 'XP-80C',
      printEngine: current.printEngine === 'windows' ? 'windows-normal' : current.printEngine,
      receiptContentWidthMm: current.receiptContentWidthMm || 70,
      receiptOffsetXmm: current.receiptOffsetXmm ?? 0,
      receiptOffsetYmm: current.receiptOffsetYmm ?? 0,
      receiptScale: current.receiptScale || 1,
      receiptFontSize: current.receiptFontSize || 30,
    }));
  }, []);

  const handleTestPrint = async () => {
    const api = (window as any).electronAPI;
    setIsLoading(true);
    setTestMessage(api?.printReceipt ? 'جارٍ إرسال فواتير الاختبار (1، 5، 20، 50 منتجاً)…' : 'جارٍ تجهيز معاينة الطباعة بأحجام 1، 5، 20، 50 منتجاً…');
    const now = new Date();
    const sizes = [1, 5, 20, 50];
    const invoices = sizes.map(count => ({
      invoiceNumber: `TEST-${String(count).padStart(2, '0')}`, reference: `TEST-${String(count).padStart(2, '0')}`, cashierName: 'اختبار الطابعة',
      date: now.toLocaleString('ar-JO-u-nu-latn'),
      items: Array.from({ length: count }, (_, i) => ({ name: `منتج تجريبي ${i + 1}`, quantity: 1, unitPriceFils: 1250, totalFils: 1250 })),
      subtotalFils: count * 1250, taxFils: 0, discountFils: 0, grossTotalFils: count * 1250, paymentMethod: 'CASH', settings
    }));
    try {
      if (api?.printReceipt) {
        for (const invoice of invoices) {
          const result = await api.printReceipt(invoice);
          if (!result?.success) throw new Error(result?.error || `فشل اختبار ${invoice.items.length} منتجاً`);
        }
        setTestMessage('تم إرسال الفواتير الأربع إلى طابعة جهاز الكاشير.');
      } else {
        const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
        const paper = settings.receiptPaperWidth === '58mm' ? 58 : 80;
        const content = Math.min(paper, Math.max(30, settings.receiptContentWidthMm || (paper === 58 ? 52 : 72)));
        const receipts = invoices.map(invoice => `<article><header><b>GHAZAL</b><div>${escape(settings.receiptHeader || 'محل غزل للمكياج والعناية')}</div><small>فاتورة اختبار — ${invoice.items.length} منتجاً — ${invoice.reference}</small></header><table>${invoice.items.map(item => `<tr><td>${escape(item.name)}</td><td>1</td><td>1.250</td></tr>`).join('')}</table><hr><b>الإجمالي: ${(invoice.grossTotalFils / 1000).toFixed(3)} د.أ</b><footer>${escape(settings.receiptFooter || 'شكراً لتسوقكم من محل غزل ❤️').replace(/\n/g, '<br>')}</footer></article>`).join('');
        const frame = document.createElement('iframe');
        frame.style.cssText = `position:fixed;width:${paper}mm;height:1000px;left:-10000px;top:0;pointer-events:none;border:0`;
        document.body.appendChild(frame);
        const doc = frame.contentDocument!;
        doc.open(); doc.write(`<!doctype html><html lang="ar"><head><meta charset="utf-8"><style>@page{size:${paper}mm auto;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;width:${paper}mm;height:auto;overflow:visible;font-family:Arial,Tahoma,sans-serif}article{direction:rtl;width:${content}mm;margin:0 auto;padding:2mm 0 8mm;font-size:${(settings.receiptFontSize || 11) * (settings.receiptScale || 1)}px;line-height:1.4;position:relative;left:${settings.receiptOffsetXmm || 0}mm;top:${settings.receiptOffsetYmm || 0}mm;break-after:page;page-break-after:always}header,footer{text-align:center}table{width:100%;border-collapse:collapse;font-size:10px}td{padding:2px 0;border-bottom:1px dotted #aaa}td:nth-child(2){text-align:center}td:last-child{direction:ltr;text-align:left}hr{border:0;border-top:1px dashed #000}</style></head><body>${receipts}</body></html>`); doc.close();
        await (doc.fonts?.ready || Promise.resolve());
        frame.contentWindow?.addEventListener('afterprint', () => frame.remove(), { once: true });
        frame.contentWindow?.focus(); frame.contentWindow?.print();
        setTestMessage('فُتحت معاينة النظام لأربع فواتير تجريبية. اختر طابعة الكاشير من نافذة الطباعة.');
      }
    } catch (error) {
      setTestMessage(`تعذر الاختبار: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`);
    } finally { setIsLoading(false); }
  };

  const handleDiagnostics = async () => {
    const api = (window as any).electronAPI;
    if (!api?.getPrinterDiagnostics) { setDiagnostics({ error: 'التشخيص التفصيلي متاح داخل تطبيق EXE فقط.' }); return; }
    setDiagnostics(await api.getPrinterDiagnostics(settings.printerName || undefined));
  };

  const handleHardwareTest = async (kind: string) => {
    const api = (window as any).electronAPI;
    if (!api?.printerTest) { setTestMessage('اختبارات RAW متاحة داخل تطبيق EXE فقط.'); return; }
    setIsLoading(true); setTestMessage(`جارٍ تنفيذ اختبار ${kind}…`);
    try {
      const result = await api.printerTest(kind, settings.printerName || undefined, { ...settings, printEngine: 'escpos' });
      setTestMessage(result?.success ? `نجح اختبار ${kind} (${result.diagnostics?.bytes || 0} bytes)` : `فشل اختبار ${kind}: ${result?.error || 'خطأ'}`);
    } catch (error) { setTestMessage(`فشل اختبار ${kind}: ${error instanceof Error ? error.message : 'خطأ'}`); }
    finally { setIsLoading(false); }
  };

  const handleWindowsTest = async (kind: 'simple' | 'full', engine: 'windows-normal' | 'windows-silent') => {
    const api = (window as any).electronAPI;
    if (!api?.printerTest) { setTestMessage('اختبار Windows متاح داخل تطبيق EXE فقط.'); return; }
    setIsLoading(true); setTestMessage(`جارٍ اختبار ${engine} (${kind}) على XP-80C…`);
    try {
      const result = await api.printerTest(kind, 'XP-80C', { ...settings, printerName: 'XP-80C', printEngine: engine, receiptContentWidthMm: 70, receiptOffsetXmm: 0, receiptOffsetYmm: 0, receiptScale: 1 });
      setTestMessage(result?.success ? `تم إرسال اختبار ${kind} عبر ${engine} إلى XP-80C.` : `فشل الاختبار: ${result?.error || 'خطأ'}`);
    } catch (error) { setTestMessage(`فشل الاختبار: ${error instanceof Error ? error.message : 'خطأ'}`); }
    finally { setIsLoading(false); }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setSaveSuccess(false);

    try {
      const res = await updatePrintingSettings(settings);
      if (res.success && res.settings) {
        setSettings(res.settings);
        try {
          localStorage.setItem('ghazal_pos_printing_settings', JSON.stringify(res.settings));
        } catch (e) {}
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      }
    } catch (e: any) {
      alert(e.message || 'حدث خطأ أثناء الحفظ');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="p-6 space-y-6 font-sans text-zinc-900" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-zinc-200">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="p-2 rounded-xl bg-purple-100 text-purple-700">
              <Printer className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black text-zinc-900 font-heading">
              إعدادات الإيصالات والملصقات (Printing & Labels)
            </h1>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
            <div className="font-black text-amber-900">محرك الطباعة الفعلي</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <button type="button" onClick={() => setSettings(s => ({ ...s, printEngine: 'windows-normal' }))} className={`rounded-xl border p-2 font-bold ${settings.printEngine === 'windows-normal' || settings.printEngine === 'windows' ? 'bg-zinc-900 text-white' : 'bg-white'}`}>Windows Normal</button>
              <button type="button" onClick={() => setSettings(s => ({ ...s, printEngine: 'windows-silent' }))} className={`rounded-xl border p-2 font-bold ${settings.printEngine === 'windows-silent' ? 'bg-zinc-700 text-white' : 'bg-white'}`}>Windows Silent</button>
              <button type="button" onClick={() => setSettings(s => ({ ...s, printEngine: 'escpos' }))} className={`rounded-xl border p-2 font-bold ${settings.printEngine === 'escpos' ? 'bg-emerald-700 text-white' : 'bg-white'}`}>ESC/POS Raster</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="font-bold">DPI<input type="number" min={72} max={600} value={settings.printerDpi} onChange={e => setSettings(s => ({ ...s, printerDpi: Number(e.target.value) }))} className="mt-1 w-full rounded-xl border p-2" /></label>
              <label className="font-bold">عرض الطباعة بالنقاط<input type="number" min={384} max={832} step={8} value={settings.printableWidthDots} onChange={e => setSettings(s => ({ ...s, printableWidthDots: Number(e.target.value) }))} className="mt-1 w-full rounded-xl border p-2" /></label>
              <label className="font-bold">Feed Lines<input type="number" min={0} max={20} value={settings.feedLines} onChange={e => setSettings(s => ({ ...s, feedLines: Number(e.target.value) }))} className="mt-1 w-full rounded-xl border p-2" /></label>
              <label className="flex items-center gap-2 rounded-xl border bg-white p-2 font-bold"><input type="checkbox" checked={settings.autoCutter} onChange={e => setSettings(s => ({ ...s, autoCutter: e.target.checked }))} /> Auto Cutter</label>
            </div>
            <p className="text-[11px] text-amber-800">ESC/POS يتجاوز أبعاد صفحات المتصفح ويرسل صورة Raster خاماً إلى Windows RAW Spooler. يتطلب تعريفاً يقبل RAW وأمراً للقص.</p>
          </div>
          <p className="text-xs text-zinc-500">
            تخصيص شكل ومقاس الإيصال الحراري 80mm/58mm، طباعة الباركود، وقوالب ملصقات المنتجات
          </p>
        </div>

        {saveSuccess && (
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
            <CheckCircle2 className="w-4 h-4" />
            <span>تم حفظ الإعدادات بنجاح</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        {/* Thermal Receipt Settings */}
        <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-zinc-100">
            <Printer className="w-4 h-4 text-[#E6007E]" />
            <h2 className="font-extrabold text-sm text-zinc-900">إعدادات طابعة الإيصال الحراري (Thermal Receipt)</h2>
          </div>

          <div>
            <label className="block font-bold text-zinc-700 mb-1.5">عرض ورق الطابعة الحرارية:</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSettings(s => ({ ...s, receiptPaperWidth: '80mm', receiptContentWidthMm: 70, receiptOffsetXmm: 0, receiptOffsetYmm: 0, receiptScale: 1 }))}
                className={`py-3 rounded-2xl font-bold border transition ${
                  settings.receiptPaperWidth === '80mm'
                    ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                    : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                }`}
              >
                مقاس 80 مم (الأكثر شيوعاً للمحلات)
              </button>
              <button
                type="button"
                onClick={() => setSettings(s => ({ ...s, receiptPaperWidth: '58mm', receiptContentWidthMm: 52 }))}
                className={`py-3 rounded-2xl font-bold border transition ${
                  settings.receiptPaperWidth === '58mm'
                    ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                    : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                }`}
              >
                مقاس 58 مم (طابعات صغيرة محمولة)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-zinc-700">اسم الطابعة في Windows:
              {printerNames.length > 0 ? <select value={settings.printerName || ''} onChange={e => setSettings(s => ({ ...s, printerName: e.target.value }))} className="mt-1 w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl"><option value="">الطابعة الافتراضية / اكتشاف تلقائي</option>{printerNames.map(name => <option key={name} value={name}>{name}</option>)}</select> : <input value={settings.printerName || ''} onChange={e => setSettings(s => ({ ...s, printerName: e.target.value }))} placeholder="اكتب اسم الطابعة كما يظهر في Windows" className="mt-1 w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl" />}
              {printerMetadata && <span className="mt-1 block text-[10px] text-zinc-500" dir="ltr">Driver: {printerMetadata.DriverName || '—'} · Port: {printerMetadata.PortName || '—'}</span>}
            </label>
            <label className="block font-bold text-zinc-700">عرض المحتوى (مم):
              <input type="number" min={30} max={settings.receiptPaperWidth === '58mm' ? 58 : 80} step="0.5" value={settings.receiptContentWidthMm} onChange={e => setSettings(s => ({ ...s, receiptContentWidthMm: Number(e.target.value) }))} className="mt-1 w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl" />
            </label>
            <label className="block font-bold text-zinc-700">الإزاحة الأفقية (مم):<input type="number" min={-15} max={15} step="0.5" value={settings.receiptOffsetXmm} onChange={e => setSettings(s => ({ ...s, receiptOffsetXmm: Number(e.target.value) }))} className="mt-1 w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl" /></label>
            <label className="block font-bold text-zinc-700">الإزاحة العمودية (مم):<input type="number" min={-20} max={20} step="0.5" value={settings.receiptOffsetYmm} onChange={e => setSettings(s => ({ ...s, receiptOffsetYmm: Number(e.target.value) }))} className="mt-1 w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl" /></label>
            <label className="block font-bold text-zinc-700">حجم الخط (px):<input type="number" min={7} max={72} step="0.5" value={settings.receiptFontSize} onChange={e => setSettings(s => ({ ...s, receiptFontSize: Number(e.target.value) }))} className="mt-1 w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl" /></label>
            <label className="block font-bold text-zinc-700">نسبة التكبير (%):<input type="number" min={70} max={130} step="1" value={Math.round(settings.receiptScale * 100)} onChange={e => setSettings(s => ({ ...s, receiptScale: Number(e.target.value) / 100 }))} className="mt-1 w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl" /></label>
          </div>
          <div className="flex items-center gap-3"><button type="button" onClick={handleTestPrint} disabled={isLoading} className="px-4 py-2 rounded-xl bg-zinc-900 text-white font-bold disabled:opacity-50">اختبار الطباعة (1، 5، 20، 50 منتجاً)</button><span className="text-zinc-600">{testMessage}</span></div>
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3"><span className="col-span-2 font-black text-blue-900">مقارنة Windows على XP-80C — بدون Custom Page Size</span><button type="button" onClick={() => handleWindowsTest('simple', 'windows-normal')} className="rounded-lg bg-blue-700 p-2 font-bold text-white">Normal: فاتورة بسيطة</button><button type="button" onClick={() => handleWindowsTest('full', 'windows-normal')} className="rounded-lg bg-blue-700 p-2 font-bold text-white">Normal: فاتورة غزل كاملة</button><button type="button" onClick={() => handleWindowsTest('simple', 'windows-silent')} className="rounded-lg border border-blue-300 bg-white p-2 font-bold">Silent: فاتورة بسيطة</button><button type="button" onClick={() => handleWindowsTest('full', 'windows-silent')} className="rounded-lg border border-blue-300 bg-white p-2 font-bold">Silent: فاتورة غزل كاملة</button></div>
          <div className="flex flex-wrap gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3"><span className="w-full font-black text-emerald-900">اختبارات ESC/POS مستقلة (RAW)</span>{['text','image','arabic','full','barcode','cutter'].map(kind => <button key={kind} type="button" onClick={() => handleHardwareTest(kind)} disabled={isLoading} className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-bold text-emerald-900 disabled:opacity-50">Test {kind === 'full' ? 'Full Receipt' : kind[0].toUpperCase() + kind.slice(1)}</button>)}</div>
          <div className="flex items-center gap-3"><button type="button" onClick={handleDiagnostics} className="px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold">Print Diagnostics</button>{diagnostics && <pre className="max-w-full overflow-auto rounded-xl bg-slate-950 p-3 text-[10px] text-emerald-300" dir="ltr">{JSON.stringify(diagnostics, null, 2)}</pre>}</div>

          <div>
            <label className="block font-bold text-zinc-700 mb-1">الترويسة العلوية للإيصال (اسم المحل):</label>
            <input
              type="text"
              value={settings.receiptHeader || ''}
              onChange={(e) => setSettings(s => ({ ...s, receiptHeader: e.target.value }))}
              placeholder="محل غزل للمكياج والعناية"
              className="w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl font-bold text-zinc-800"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-zinc-700 mb-1">عنوان الفرع المطبوع:</label>
              <input
                type="text"
                value={settings.shopAddress || ''}
                onChange={(e) => setSettings(s => ({ ...s, shopAddress: e.target.value }))}
                placeholder="عين الباشا - شارع القدس"
                className="w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl font-bold text-zinc-800 text-xs"
              />
            </div>
            <div>
              <label className="block font-bold text-zinc-700 mb-1">هاتف المحل على الفاتورة:</label>
              <input
                type="text"
                value={settings.shopPhone || ''}
                onChange={(e) => setSettings(s => ({ ...s, shopPhone: e.target.value }))}
                placeholder="+962776299243"
                className="w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl font-bold text-zinc-800 text-xs font-mono"
                dir="ltr"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-zinc-700 mb-1">التذييل وسياسة الاسترجاع (أسفل الفاتورة):</label>
            <textarea
              rows={3}
              value={settings.receiptFooter || ''}
              onChange={(e) => setSettings(s => ({ ...s, receiptFooter: e.target.value }))}
              className="w-full p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl font-bold text-zinc-800"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showShopLogo !== false}
                onChange={(e) => setSettings(s => ({ ...s, showShopLogo: e.target.checked }))}
                className="rounded text-[#E6007E]"
              />
              <span className="font-bold text-zinc-700">طباعة شعار غزل أعلى الفاتورة الحرارية</span>
            </label>

            <label className="flex items-center gap-2 p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={settings.showBarcodeOnReceipt !== false}
                onChange={(e) => setSettings(s => ({ ...s, showBarcodeOnReceipt: e.target.checked }))}
                className="rounded text-[#E6007E]"
              />
              <span className="font-bold text-zinc-700">طباعة باركود الفاتورة أسفل الإيصال لتسهيل الإرجاع السريع</span>
            </label>

            <label className="flex items-center gap-2 p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoPrintReceipt !== false}
                onChange={(e) => setSettings(s => ({ ...s, autoPrintReceipt: e.target.checked }))}
                className="rounded text-[#E6007E]"
              />
              <span className="font-bold text-zinc-700">طباعة الفاتورة تلقائياً عند إتمام كل عملية بيع في الكاشير</span>
            </label>
          </div>

          {/* Live Thermal Receipt Preview Box */}
          <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-200 space-y-2">
            <span className="font-bold text-zinc-600 text-[11px] block">معاينة الفاتورة الحرارية الحية (تتحدث مباشرة):</span>
            <div 
              style={{ width: `min(100%, ${settings.receiptContentWidthMm * 3.78}px)`, marginInline: 'auto', position: 'relative', left: `${settings.receiptOffsetXmm * 3.78}px`, top: `${settings.receiptOffsetYmm * 3.78}px`, fontSize: `${settings.receiptFontSize * settings.receiptScale}px` }}
              className="bg-white p-3 rounded-xl border border-zinc-300 mx-auto text-center font-mono text-[10px] text-zinc-900 shadow-sm space-y-1"
            >
              {settings.showShopLogo !== false && (
                <div className="font-black text-xs text-[#E6007E] tracking-wider mb-0.5">GHAZAL</div>
              )}
              <div className="font-bold text-xs">{settings.receiptHeader || 'محل غزل للمكياج والعناية'}</div>
              <div className="text-[9px] text-zinc-500">{settings.shopAddress || 'عين الباشا - شارع القدس'}</div>
              <div className="text-[9px] text-zinc-500" dir="ltr">{settings.shopPhone || '+962776299243'}</div>
              <div className="border-t border-dashed border-zinc-400 my-1" />
              <div className="flex justify-between text-[9px]">
                <span>فاتورة مبيعات</span>
                <span>#GHZ-10024</span>
              </div>
              <div className="flex justify-between font-bold text-xs pt-1 border-t border-zinc-200">
                <span>المجموع النهائي:</span>
                <span dir="ltr">12.500 د.أ</span>
              </div>
              <div className="border-t border-dashed border-zinc-400 my-1" />
              <div className="text-[8px] text-zinc-500 whitespace-pre-line leading-relaxed">
                {settings.receiptFooter || 'شكراً لتسوقكم من محل غزل ❤️'}
              </div>
              {settings.showBarcodeOnReceipt !== false && (
                <div className="pt-1 text-[9px] font-mono tracking-widest text-zinc-400">
                  |||| | ||||| ||| |||
                  <div className="text-[8px]">*GHZ-10024*</div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Product Labels & Barcode Settings */}
        <div className="bg-white p-6 rounded-3xl border border-zinc-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-zinc-100">
            <Tag className="w-4 h-4 text-[#E6007E]" />
            <h2 className="font-extrabold text-sm text-zinc-900">إعدادات ملصقات واستكرات الباركود (Product Labels)</h2>
          </div>

          <div>
            <label className="block font-bold text-zinc-700 mb-1.5">مقاس ملصق الباركود (Sticker Size):</label>
            <div className="grid grid-cols-3 gap-2">
              {(['50x30mm', '40x25mm', '60x40mm'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setSettings(s => ({ ...s, labelPaperSize: sz }))}
                  className={`py-2.5 rounded-xl font-bold border transition ${
                    settings.labelPaperSize === sz
                      ? 'bg-[#E6007E] text-white border-[#E6007E] shadow-xs'
                      : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <label className="flex items-center gap-2 p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={settings.labelShowPrice}
                onChange={(e) => setSettings(s => ({ ...s, labelShowPrice: e.target.checked }))}
                className="rounded text-[#E6007E]"
              />
              <span className="font-bold text-zinc-700">إظهار السعر الموحد بالدينار الأردني على الملصق</span>
            </label>

            <label className="flex items-center gap-2 p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={settings.labelShowShade}
                onChange={(e) => setSettings(s => ({ ...s, labelShowShade: e.target.checked }))}
                className="rounded text-[#E6007E]"
              />
              <span className="font-bold text-zinc-700">إظهار درجة ولون المنتج على الاستكر (للمكياج)</span>
            </label>

            <label className="flex items-center gap-2 p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={settings.labelShowBrand}
                onChange={(e) => setSettings(s => ({ ...s, labelShowBrand: e.target.checked }))}
                className="rounded text-[#E6007E]"
              />
              <span className="font-bold text-zinc-700">إظهار اسم الماركة التجارية (Brand Name)</span>
            </label>
          </div>

          {/* Label Preview Card */}
          <div className="p-4 bg-zinc-50 rounded-2xl border border-zinc-200 space-y-2">
            <span className="font-bold text-zinc-600 text-[11px] block">معاينة شكل ملصق الباركود:</span>
            <div className="bg-white p-3 rounded-xl border border-zinc-300 w-48 mx-auto text-center shadow-xs">
              <p className="font-extrabold text-[11px] text-zinc-900 truncate">Maybelline SuperStay</p>
              <p className="text-[10px] text-zinc-500">درجة: 20 Pioneer</p>
              <div className="py-1 flex justify-center font-mono tracking-widest text-[11px] font-black">
                |||| | ||||| ||| |||
              </div>
              <p className="font-mono text-[9px] text-zinc-400">628100234567</p>
              <p className="font-black text-xs text-[#E6007E] mt-1" dir="ltr">7.900 د.أ</p>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="lg:col-span-2 pt-2">
          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 bg-[#E6007E] hover:bg-[#c4006b] disabled:opacity-50 text-white rounded-2xl font-black text-sm shadow-md transition flex items-center justify-center gap-2"
          >
            {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>حفظ وتطبيق إعدادات الطباعة والملصقات</span>
          </button>
        </div>
      </form>
    </div>
  );
}
