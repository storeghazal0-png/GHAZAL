'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { 
  Boxes, ArrowRight, Printer, Download, CheckCircle2, 
  Clock, Archive, AlertTriangle, Layers, Calendar, 
  User, ShieldCheck, Tag, FileText, Check, ChevronDown,
  Sparkles, Filter, AlertCircle
} from 'lucide-react';

type ReportType = 
  | 'COMPREHENSIVE' 
  | 'VALID' 
  | 'EXPIRED' 
  | 'DAMAGED' 
  | 'NEAR_EXPIRY' 
  | 'FINANCIAL_SUMMARY' 
  | 'CATEGORY';

export default function InventoryCountReportsClient({ count }: { count: any }) {
  const [selectedReport, setSelectedReport] = useState<ReportType>('COMPREHENSIVE');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const isApproved = count.status === 'APPROVED';
  const isDraft = count.status === 'DRAFT';
  const isInReview = count.status === 'IN_REVIEW';
  const isArchived = count.status === 'ARCHIVED';

  // Categories list
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const it of count.items || []) {
      if (it.categorySnapshot) set.add(it.categorySnapshot);
    }
    return Array.from(set);
  }, [count.items]);

  // Filter items based on report type
  const reportItems = useMemo(() => {
    let list = count.items || [];

    if (selectedReport === 'VALID') {
      list = list.filter((it: any) => it.validQuantity > 0);
    } else if (selectedReport === 'EXPIRED') {
      list = list.filter((it: any) => it.expiredQuantity > 0);
    } else if (selectedReport === 'DAMAGED') {
      list = list.filter((it: any) => it.damagedQuantity > 0);
    } else if (selectedReport === 'NEAR_EXPIRY') {
      list = list.filter((it: any) => it.nearExpiryQuantity > 0);
    } else if (selectedReport === 'CATEGORY' && selectedCategory !== 'ALL') {
      list = list.filter((it: any) => it.categorySnapshot === selectedCategory);
    }

    return list;
  }, [count.items, selectedReport, selectedCategory]);

  // Report Specific Summary
  const reportSummary = useMemo(() => {
    let totalQty = 0;
    let totalValid = 0;
    let totalExpired = 0;
    let totalDamaged = 0;
    let totalNearExpiry = 0;
    let totalCostVal = 0;
    let validCostVal = 0;
    let totalLossVal = 0;
    let expectedSalesVal = 0;
    let grossProfitVal = 0;
    let netProfitVal = 0;

    for (const it of reportItems) {
      totalQty += it.totalQuantity;
      totalValid += it.validQuantity;
      totalExpired += it.expiredQuantity;
      totalDamaged += it.damagedQuantity;
      totalNearExpiry += it.nearExpiryQuantity;
      totalCostVal += it.totalCost;
      validCostVal += it.validCost;
      totalLossVal += it.totalLoss;
      expectedSalesVal += it.expectedSalesValue;
      grossProfitVal += it.grossPotentialProfit;
      netProfitVal += it.profitAfterLosses;
    }

    return {
      count: reportItems.length,
      totalQty,
      totalValid,
      totalExpired,
      totalDamaged,
      totalNearExpiry,
      totalCostVal: Number(totalCostVal.toFixed(3)),
      validCostVal: Number(validCostVal.toFixed(3)),
      totalLossVal: Number(totalLossVal.toFixed(3)),
      expectedSalesVal: Number(expectedSalesVal.toFixed(3)),
      grossProfitVal: Number(grossProfitVal.toFixed(3)),
      netProfitVal: Number(netProfitVal.toFixed(3)),
    };
  }, [reportItems]);

  const reportTitles: Record<ReportType, string> = {
    COMPREHENSIVE: 'كشف الجرد الفعلي الشامل للمخزون (A4 Landscape)',
    VALID: 'كشف الموجودات الصالحة والقابلة للبيع',
    EXPIRED: 'كشف تفصيلي بالمنتجات منتهية الصلاحية وخسائرها',
    DAMAGED: 'كشف بالمنتجات التالفة وخسائر التلف التقديرية',
    NEAR_EXPIRY: 'كشف المنتجات القريبة من انتهاء الصلاحية',
    FINANCIAL_SUMMARY: 'الملخص المالي والتقييم المحاسبي النهائي (A4 Portrait)',
    CATEGORY: 'كشف الجرد التفصيلي حسب التصنيف والأقسام'
  };

  const isLandscape = selectedReport !== 'FINANCIAL_SUMMARY';

  return (
    <div className="max-w-[1500px] mx-auto px-4 sm:px-6 py-6 space-y-6" dir="rtl">
      {/* Dynamic Print CSS */}
      <style jsx global>{`
        @media print {
          @page {
            size: ${isLandscape ? 'A4 landscape' : 'A4 portrait'};
            margin: ${isLandscape ? '10mm 8mm 12mm 8mm' : '12mm 10mm 15mm 10mm'};
          }
          body {
            background: white !important;
            color: black !important;
            font-size: 10pt;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .print-only {
            display: block !important;
          }
          table {
            width: 100% !important;
            border-collapse: collapse !important;
          }
          thead {
            display: table-header-group !important;
          }
          tr {
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      {/* Screen Controls Header (Hidden on Print) */}
      <div className="no-print bg-white border border-zinc-200/80 rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href={`/admin/inventory-counts/${count.id}`}
              className="p-2.5 rounded-2xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition"
              title="الرجوع لصفحة الجرد"
            >
              <ArrowRight className="w-5 h-5" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-xs bg-zinc-100 px-2 py-0.5 rounded text-zinc-800 border border-zinc-200">
                  {count.referenceNumber}
                </span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                  isApproved ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}>
                  {isApproved ? 'معتمد رسمياً' : 'مسودة'}
                </span>
              </div>
              <h1 className="text-xl font-heading font-black text-zinc-900 mt-1">
                مركز التقارير والكشوفات الرسمية — {count.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => window.print()}
              className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-zinc-900 to-black hover:from-black hover:to-zinc-900 text-white font-bold text-xs shadow-lg shadow-black/20 active:scale-95 transition flex items-center gap-2 cursor-pointer border border-zinc-700"
            >
              <Printer className="w-4 h-4 text-[#E6007E]" />
              <span>طباعة / حفظ كملف PDF</span>
            </button>
          </div>
        </div>

        {/* Report Selector Buttons */}
        <div className="pt-2 border-t border-zinc-100 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-zinc-500 ml-2">نوع الكشف:</span>
          
          <button
            onClick={() => setSelectedReport('COMPREHENSIVE')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              selectedReport === 'COMPREHENSIVE'
                ? 'bg-zinc-900 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            الكشف الشامل (A4 Landscape)
          </button>

          <button
            onClick={() => setSelectedReport('FINANCIAL_SUMMARY')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              selectedReport === 'FINANCIAL_SUMMARY'
                ? 'bg-[#E6007E] text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            الملخص المالي والتقييم (A4 Portrait)
          </button>

          <button
            onClick={() => setSelectedReport('VALID')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              selectedReport === 'VALID'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            الموجودات الصالحة ({count.items.filter((x: any) => x.validQuantity > 0).length})
          </button>

          <button
            onClick={() => setSelectedReport('EXPIRED')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              selectedReport === 'EXPIRED'
                ? 'bg-rose-700 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            المنتهية ({count.items.filter((x: any) => x.expiredQuantity > 0).length})
          </button>

          <button
            onClick={() => setSelectedReport('DAMAGED')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              selectedReport === 'DAMAGED'
                ? 'bg-amber-700 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            التالفة ({count.items.filter((x: any) => x.damagedQuantity > 0).length})
          </button>

          <button
            onClick={() => setSelectedReport('NEAR_EXPIRY')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              selectedReport === 'NEAR_EXPIRY'
                ? 'bg-purple-700 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            القريبة من الانتهاء ({count.items.filter((x: any) => x.nearExpiryQuantity > 0).length})
          </button>

          <button
            onClick={() => setSelectedReport('CATEGORY')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              selectedReport === 'CATEGORY'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            حسب التصنيف
          </button>
        </div>

        {/* Category sub-selector if CATEGORY is selected */}
        {selectedReport === 'CATEGORY' && (
          <div className="flex items-center gap-2 pt-2">
            <span className="text-xs font-bold text-zinc-500">اختر القسم:</span>
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              className="h-9 px-3 text-xs font-bold rounded-xl border border-zinc-300 bg-white"
            >
              <option value="ALL">جميع الأقسام ({categories.length})</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* ==============================================================
          OFFICIAL REPORT DOCUMENT (Rendered on screen & printed to PDF)
          ============================================================== */}
      <div className="bg-white p-6 sm:p-10 rounded-3xl border border-zinc-200 shadow-sm print:border-none print:p-0 print:shadow-none text-zinc-900 font-sans">
        {/* Draft Watermark for Unapproved Counts */}
        {!isApproved && (
          <div className="mb-4 p-3 bg-amber-50 border-2 border-dashed border-amber-300 rounded-2xl text-center text-amber-900 font-bold text-xs flex items-center justify-center gap-2 print:border-amber-400">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>تنبيه رسمي: هذه الوثيقة تمثل مسودة جرد قيد المراجعة ولم يتم اعتمادها وتثبيتها نهائياً بعد.</span>
          </div>
        )}

        {/* Document Official Header */}
        <div className="border-b-2 border-zinc-900 pb-5 mb-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-2xl font-black font-heading tracking-tight text-zinc-900">
                GHAZAL • غزل للمكياج والتجميل
              </span>
            </div>
            <h2 className="text-base font-black text-[#E6007E]">
              {reportTitles[selectedReport]}
            </h2>
            <p className="text-xs text-zinc-600 font-medium">
              المملكة الأردنية الهاشمية — عين الباشا (شارع القدس) • هاتف: 0776299243
            </p>
          </div>

          <div className="flex flex-col items-center">
            <div className="w-16 h-16 p-1 border border-zinc-300 rounded-xl bg-white flex items-center justify-center">
              <img src="/logo.png" alt="Ghazal" className="max-w-full max-h-full object-contain" />
            </div>
            <span className="text-[10px] font-bold text-zinc-500 mt-1">كشف جرد رسمي</span>
          </div>
        </div>

        {/* Report Metadata Banner */}
        <div className="bg-zinc-50 p-3.5 rounded-xl border border-zinc-200 mb-6 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-zinc-500 block text-[10px] font-bold">رقم الجرد المرجعي:</span>
            <span className="font-mono font-black text-zinc-900">{count.referenceNumber}</span>
          </div>

          <div>
            <span className="text-zinc-500 block text-[10px] font-bold">اسم الجرد:</span>
            <span className="font-bold text-zinc-900 truncate block">{count.title}</span>
          </div>

          <div>
            <span className="text-zinc-500 block text-[10px] font-bold">تاريخ الجرد:</span>
            <span className="font-mono font-bold text-zinc-900">
              {new Date(count.countDate).toLocaleDateString('ar-JO', { year: 'numeric', month: 'numeric', day: 'numeric' })}
            </span>
          </div>

          <div>
            <span className="text-zinc-500 block text-[10px] font-bold">الحالة الإدارية:</span>
            <span className={`font-black ${isApproved ? 'text-emerald-700' : 'text-amber-700'}`}>
              {isApproved ? 'معتمد ومثبت' : isDraft ? 'مسودة عمل' : isInReview ? 'قيد المراجعة' : 'مؤرشف'}
            </span>
          </div>
        </div>

        {/* -----------------------------------------------------------------
            VIEW 1: FINANCIAL VALUATION SUMMARY (A4 Portrait Layout)
            ----------------------------------------------------------------- */}
        {selectedReport === 'FINANCIAL_SUMMARY' ? (
          <div className="space-y-6 max-w-3xl mx-auto py-2">
            <div className="border border-zinc-300 rounded-2xl overflow-hidden shadow-2xs">
              <div className="bg-zinc-900 text-white p-3.5 text-center font-bold text-sm">
                ملخص التقييم المالي الشامل للموجودات والخسائر (بالدينار الأردني JOD)
              </div>
              <table className="w-full text-right text-xs divide-y divide-zinc-200 font-sans">
                <tbody className="divide-y divide-zinc-100">
                  <tr className="bg-zinc-50/70">
                    <td className="py-3 px-4 font-bold text-zinc-600">إجمالي عدد الأصناف المختلفة المحصورة</td>
                    <td className="py-3 px-4 font-mono font-black text-zinc-900 text-left">{count.summary.distinctProductsCount} صنف</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-bold text-zinc-600">إجمالي عدد القطع الفعلي (صالحة + منتهية + تالفة)</td>
                    <td className="py-3 px-4 font-mono font-black text-zinc-900 text-left">{count.summary.totalQuantity} قطعة</td>
                  </tr>
                  <tr className="bg-emerald-50/40">
                    <td className="py-3 px-4 font-bold text-emerald-900">عدد القطع الصالحة والقابلة للبيع</td>
                    <td className="py-3 px-4 font-mono font-black text-emerald-800 text-left">{count.summary.totalValidQuantity} قطعة</td>
                  </tr>
                  <tr className="bg-rose-50/40">
                    <td className="py-3 px-4 font-bold text-rose-900">عدد القطع المنتهية الصلاحية والتالفة</td>
                    <td className="py-3 px-4 font-mono font-black text-rose-800 text-left">
                      {count.summary.totalExpiredQuantity + count.summary.totalDamagedQuantity} قطعة
                      <span className="text-[10px] text-zinc-500 mr-2 font-normal">
                        ({count.summary.totalExpiredQuantity} منتهية / {count.summary.totalDamagedQuantity} تالفة)
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-bold text-purple-900">القطع القريبة من الانتهاء (جزء من الصالح)</td>
                    <td className="py-3 px-4 font-mono font-bold text-purple-800 text-left">{count.summary.totalNearExpiryQuantity} قطعة</td>
                  </tr>
                  
                  <tr className="border-t-2 border-zinc-900 bg-zinc-100/90 font-bold">
                    <td className="py-3.5 px-4 text-zinc-900 text-sm">إجمالي تكلفة جميع الموجودات (التكلفة التاريخية)</td>
                    <td className="py-3.5 px-4 font-mono font-black text-zinc-900 text-sm text-left">{count.summary.totalCostValue.toFixed(3)} د.أ</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 text-zinc-700">تكلفة البضاعة الصالحة المتاحة للبيع</td>
                    <td className="py-3 px-4 font-mono font-bold text-zinc-900 text-left">{count.summary.validCostValue.toFixed(3)} د.أ</td>
                  </tr>
                  <tr className="bg-rose-50 text-rose-900 font-bold">
                    <td className="py-3 px-4">إجمالي الخسائر التقديرية (بضاعة منتهية وتالفة)</td>
                    <td className="py-3 px-4 font-mono font-black text-rose-700 text-left">-{count.summary.totalLossesValue.toFixed(3)} د.أ</td>
                  </tr>
                  <tr className="bg-emerald-50 text-emerald-900 font-bold">
                    <td className="py-3 px-4">القيمة البيعية المتوقعة للبضاعة الصالحة</td>
                    <td className="py-3 px-4 font-mono font-black text-emerald-700 text-left">{count.summary.expectedSalesValue.toFixed(3)} د.أ</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 text-zinc-700">الربح الإجمالي المحتمل (القيمة البيعية − تكلفة الصالح)</td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-800 text-left">+{count.summary.grossPotentialProfit.toFixed(3)} د.أ</td>
                  </tr>
                  <tr className="border-t-2 border-zinc-900 bg-pink-50 text-[#E6007E] font-black">
                    <td className="py-4 px-4 text-base">الربح المحتمل بعد خصم خسائر التالف والمنتهي</td>
                    <td className="py-4 px-4 font-mono text-base text-left">+{count.summary.profitAfterLosses.toFixed(3)} د.أ</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="p-3.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs text-zinc-600 leading-relaxed font-medium">
              📌 إقرار وتوثيق: جميع القيم والأرقام أعلاه مستخرجة من واقع الجرد الفعلي للمحل وتعتمد على سعر التكلفة الفعلي للقطعة وسعر البيع المعتمد بتاريخ إعداد هذا الكشف، وتعتبر مرجعاً إدارياً ومحاسبياً معتمداً.
            </div>
          </div>
        ) : (
          /* -----------------------------------------------------------------
              VIEW 2: DETAILED ITEMS TABLE (A4 Landscape Layout)
              ----------------------------------------------------------------- */
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-[11px] border border-zinc-300">
                <thead>
                  <tr className="bg-zinc-900 text-white font-bold border-b border-zinc-900">
                    <th className="py-2.5 px-3 w-8 text-center">#</th>
                    <th className="py-2.5 px-3">اسم المنتج والمواصفات</th>
                    <th className="py-2.5 px-2">الباركود</th>
                    <th className="py-2.5 px-2">التصنيف</th>
                    <th className="py-2.5 px-2 text-center">سعر التكلفة</th>
                    <th className="py-2.5 px-2 text-center">سعر البيع</th>
                    <th className="py-2.5 px-2 text-center bg-zinc-800">صالح</th>
                    <th className="py-2.5 px-2 text-center bg-zinc-800">منتهي</th>
                    <th className="py-2.5 px-2 text-center bg-zinc-800">تالف</th>
                    <th className="py-2.5 px-2 text-center bg-zinc-800">قريب</th>
                    <th className="py-2.5 px-2 text-center">إجمالي القطع</th>
                    <th className="py-2.5 px-2 text-center">قيمة التكلفة</th>
                    <th className="py-2.5 px-2 text-center">القيمة البيعية</th>
                    <th className="py-2.5 px-2 text-center">الخسارة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 font-mono">
                  {reportItems.map((it: any, idx: number) => (
                    <tr 
                      key={it.id} 
                      className={`hover:bg-zinc-50 transition-colors ${idx % 2 === 1 ? 'bg-zinc-50/50' : 'bg-white'}`}
                    >
                      <td className="py-2 px-2 text-center text-zinc-400 font-bold">{idx + 1}</td>
                      <td className="py-2 px-3 font-sans font-bold text-zinc-900">
                        {it.productNameSnapshot}
                        {it.variantSnapshot && it.variantSnapshot !== 'قياسي' && (
                          <span className="text-[10px] text-zinc-500 mr-1.5 font-normal">
                            ({it.variantSnapshot})
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-zinc-600 whitespace-nowrap text-[10px]">
                        {it.barcodeSnapshot || '—'}
                      </td>
                      <td className="py-2 px-2 font-sans text-zinc-600 text-[10px] whitespace-nowrap">
                        {it.categorySnapshot || 'عام'}
                      </td>
                      <td className="py-2 px-2 text-center font-bold text-zinc-900 whitespace-nowrap">
                        {it.costPrice.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-center font-bold text-emerald-800 whitespace-nowrap">
                        {it.salePrice.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-center font-black text-emerald-700 bg-emerald-50/30">
                        {it.validQuantity}
                      </td>
                      <td className="py-2 px-2 text-center font-black text-rose-600 bg-rose-50/30">
                        {it.expiredQuantity > 0 ? it.expiredQuantity : '0'}
                      </td>
                      <td className="py-2 px-2 text-center font-black text-amber-600 bg-amber-50/30">
                        {it.damagedQuantity > 0 ? it.damagedQuantity : '0'}
                      </td>
                      <td className="py-2 px-2 text-center text-purple-700">
                        {it.nearExpiryQuantity > 0 ? it.nearExpiryQuantity : '0'}
                      </td>
                      <td className="py-2 px-2 text-center font-black text-zinc-900 bg-zinc-100/50">
                        {it.totalQuantity}
                      </td>
                      <td className="py-2 px-2 text-center font-black text-zinc-900 whitespace-nowrap">
                        {it.totalCost.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-center font-black text-emerald-800 whitespace-nowrap">
                        {it.expectedSalesValue.toFixed(3)}
                      </td>
                      <td className="py-2 px-2 text-center whitespace-nowrap font-bold text-rose-600">
                        {it.totalLoss > 0 ? `-${it.totalLoss.toFixed(3)}` : '0.000'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-zinc-900 text-white font-mono font-black border-t-2 border-zinc-900 text-xs">
                    <td colSpan={6} className="py-3 px-4 font-sans text-right">
                      الإجمالي العام ({reportSummary.count} صنف)
                    </td>
                    <td className="py-3 px-2 text-center text-emerald-300">{reportSummary.totalValid}</td>
                    <td className="py-3 px-2 text-center text-rose-300">{reportSummary.totalExpired}</td>
                    <td className="py-3 px-2 text-center text-amber-300">{reportSummary.totalDamaged}</td>
                    <td className="py-3 px-2 text-center text-purple-300">{reportSummary.totalNearExpiry}</td>
                    <td className="py-3 px-2 text-center text-white">{reportSummary.totalQty}</td>
                    <td className="py-3 px-2 text-center whitespace-nowrap text-amber-300">
                      {reportSummary.totalCostVal.toFixed(3)} د.أ
                    </td>
                    <td className="py-3 px-2 text-center whitespace-nowrap text-emerald-300">
                      {reportSummary.expectedSalesVal.toFixed(3)} د.أ
                    </td>
                    <td className="py-3 px-2 text-center whitespace-nowrap text-rose-300">
                      -{reportSummary.totalLossVal.toFixed(3)} د.أ
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* Official Signatures & Footer (Required on official document) */}
        <div className="mt-8 pt-6 border-t-2 border-zinc-900 flex items-end justify-between text-xs text-zinc-800">
          <div className="space-y-6">
            <div className="font-bold text-zinc-900">إعداد وتدقيق مسؤول الجرد:</div>
            <div className="space-y-1">
              <div>الاسم: <span className="font-bold">{count.createdBy || 'المدير'}</span></div>
              <div>التوقيع: ............................................</div>
              <div>التاريخ: {new Date(count.countDate).toLocaleDateString('ar-JO')}</div>
            </div>
          </div>

          <div className="text-center">
            <div className="w-24 h-24 border border-dashed border-zinc-400 rounded-full flex items-center justify-center text-[10px] text-zinc-400 font-bold p-2 mx-auto">
              الختم الرسمي لمحل غزل
            </div>
          </div>

          <div className="space-y-6 text-left" dir="ltr">
            <div className="font-bold text-zinc-900 text-right">اعتماد الإدارة العامة:</div>
            <div className="space-y-1 text-right" dir="rtl">
              <div>الاسم: <span className="font-bold">{count.approvedBy || 'الإدارة المركزية'}</span></div>
              <div>التوقيع: ............................................</div>
              <div>التاريخ: {count.approvedAt ? new Date(count.approvedAt).toLocaleDateString('ar-JO') : '......................'}</div>
            </div>
          </div>
        </div>

        {/* Small Document Footer */}
        <div className="mt-6 pt-3 border-t border-zinc-200 text-[10px] text-zinc-400 flex items-center justify-between font-mono">
          <span>GHAZAL POS & INVENTORY MANAGEMENT SYSTEM • {count.referenceNumber}</span>
          <span>تاريخ الطباعة: {new Date().toLocaleString('ar-JO')}</span>
        </div>
      </div>
    </div>
  );
}
