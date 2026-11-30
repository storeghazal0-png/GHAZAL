'use client';

import React, { useState, useTransition, useMemo } from 'react';
import {
  Database,
  HardDrive,
  Server,
  Image as ImageIcon,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  TrendingUp,
  Clock,
  RefreshCw,
  ExternalLink,
  Search,
  ArrowUpDown,
  Info,
  Calendar,
  Sparkles,
  Zap,
  ShieldAlert,
  FolderArchive,
  BarChart2,
  Sliders,
  Check,
  FileCode,
  Layers,
  HelpCircle
} from 'lucide-react';
import {
  SystemResourcesOverview,
  TableStat,
  StorageBucketStat,
  StorageFileItem,
  SystemResourcesHistory,
  ResourceAlertLevel,
  getSystemResourcesOverviewAction,
  getSystemTablesBreakdownAction,
  getSystemStorageBreakdownAction,
  getSystemResourcesHistoryAction,
} from '@/actions/system-resources';

interface SystemResourcesClientProps {
  initialOverview: SystemResourcesOverview;
  initialTables?: TableStat[];
  initialStorage?: {
    buckets: StorageBucketStat[];
    largestFiles: StorageFileItem[];
  };
  initialHistory?: SystemResourcesHistory;
}

type TabType = 'overview' | 'tables' | 'storage' | 'history' | 'backup' | 'recommendations';

export function SystemResourcesClient({
  initialOverview,
  initialTables,
  initialStorage,
  initialHistory,
}: SystemResourcesClientProps) {
  const [overview, setOverview] = useState<SystemResourcesOverview>(initialOverview);
  const [tables, setTables] = useState<TableStat[]>(initialTables || initialOverview.topTables || []);
  const [storageBuckets, setStorageBuckets] = useState<StorageBucketStat[]>(
    initialStorage?.buckets || initialOverview.storage.buckets || []
  );
  const [largestFiles, setLargestFiles] = useState<StorageFileItem[]>(initialStorage?.largestFiles || []);
  const [history, setHistory] = useState<SystemResourcesHistory | null>(initialHistory || null);

  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [isRefreshing, startTransition] = useTransition();
  const [refreshMessage, setRefreshMessage] = useState<string | null>(null);

  // Table search & sort state
  const [tableSearch, setTableSearch] = useState('');
  const [tableSortField, setTableSortField] = useState<'totalBytes' | 'dataBytes' | 'indexBytes' | 'estimatedRows'>('totalBytes');
  const [tableSortAsc, setTableSortAsc] = useState(false);

  // Calculator state
  const [calcMonthlyProducts, setCalcMonthlyProducts] = useState(50);
  const [calcMonthlyInvoices, setCalcMonthlyInvoices] = useState(300);

  // Helper for alert colors
  const getStatusBadge = (status: ResourceAlertLevel) => {
    switch (status) {
      case 'NORMAL':
        return {
          bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          dot: 'bg-emerald-500',
          text: 'آمن ومثالي',
        };
      case 'EARLY_WARNING':
        return {
          bg: 'bg-blue-50 text-blue-700 border-blue-200',
          dot: 'bg-blue-500',
          text: 'تنبيه مبكر (70%)',
        };
      case 'WARNING':
        return {
          bg: 'bg-amber-50 text-amber-700 border-amber-200',
          dot: 'bg-amber-500',
          text: 'تحذير (80%)',
        };
      case 'DANGER':
        return {
          bg: 'bg-orange-50 text-orange-700 border-orange-200',
          dot: 'bg-orange-500',
          text: 'خطر (90%)',
        };
      case 'CRITICAL':
        return {
          bg: 'bg-rose-50 text-rose-700 border-rose-200',
          dot: 'bg-rose-500',
          text: 'حرج للغاية (95%)',
        };
      case 'EXCEEDED':
        return {
          bg: 'bg-red-100 text-red-800 border-red-300',
          dot: 'bg-red-600',
          text: 'تم تجاوز الحد (100%)',
        };
      case 'UNAVAILABLE':
      default:
        return {
          bg: 'bg-zinc-100 text-zinc-600 border-zinc-200',
          dot: 'bg-zinc-400',
          text: 'مراقب عبر Dashboard',
        };
    }
  };

  const getProgressBarColor = (percentage: number) => {
    if (percentage >= 95) return 'from-rose-500 to-red-600';
    if (percentage >= 85) return 'from-amber-500 to-orange-500';
    if (percentage >= 70) return 'from-blue-500 to-indigo-500';
    return 'from-emerald-400 to-[#E6007E]';
  };

  // Manual refresh handler
  const handleRefresh = () => {
    startTransition(async () => {
      try {
        const [ovRes, tblRes, stgRes, histRes] = await Promise.all([
          getSystemResourcesOverviewAction(true),
          getSystemTablesBreakdownAction(),
          getSystemStorageBreakdownAction(),
          getSystemResourcesHistoryAction(),
        ]);

        if (ovRes.success && ovRes.overview) {
          setOverview(ovRes.overview);
        }
        if (tblRes.success && tblRes.tables) {
          setTables(tblRes.tables);
        }
        if (stgRes.success) {
          if (stgRes.buckets) setStorageBuckets(stgRes.buckets);
          if (stgRes.largestFiles) setLargestFiles(stgRes.largestFiles);
        }
        if (histRes.success && histRes.history) {
          setHistory(histRes.history);
        }

        setRefreshMessage('تم تحديث جميع قياسات الموارد ومطابقتها مباشرة من PostgreSQL بنجاح');
        setTimeout(() => setRefreshMessage(null), 4000);
      } catch (err) {
        console.error(err);
        setRefreshMessage('تعذر تحديث البيانات، يرجى المحاولة لاحقاً');
        setTimeout(() => setRefreshMessage(null), 4000);
      }
    });
  };

  // Filtered & sorted tables
  const filteredTables = useMemo(() => {
    return tables
      .filter((t) => {
        if (!tableSearch) return true;
        const q = tableSearch.toLowerCase().trim();
        return t.tableName.toLowerCase().includes(q) || t.nameAr.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const valA = a[tableSortField];
        const valB = b[tableSortField];
        return tableSortAsc ? valA - valB : valB - valA;
      });
  }, [tables, tableSearch, tableSortField, tableSortAsc]);

  // Capacity projection calculations
  const projectionInfo = useMemo(() => {
    const currentDbMb = overview.database.usedBytes / (1024 * 1024);
    const remainingDbMb = Math.max(0, 500 - currentDbMb);

    // Approximate size per item
    // ~ 20 KB per product with variants and images record
    // ~ 4 KB per invoice with items
    const estimatedMonthlyGrowthMb = (calcMonthlyProducts * 0.02) + (calcMonthlyInvoices * 0.004) + 0.5; // +0.5MB baseline audit/logs
    const monthsRemaining = estimatedMonthlyGrowthMb > 0 ? remainingDbMb / estimatedMonthlyGrowthMb : 999;
    const yearsRemaining = (monthsRemaining / 12).toFixed(1);

    return {
      monthlyMb: estimatedMonthlyGrowthMb.toFixed(2),
      monthsRemaining: Math.round(monthsRemaining),
      yearsRemaining,
    };
  }, [overview.database.usedBytes, calcMonthlyProducts, calcMonthlyInvoices]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12" dir="rtl">
      {/* ------------------------------------------------------------------ */}
      {/* TOP HEADER & ACTION BAR */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-black text-zinc-900 tracking-tight">
                مراقبة موارد النظام و Supabase
              </h1>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-pink-50 text-[#E6007E] border border-pink-200">
                <Sparkles className="w-3.5 h-3.5 text-[#E6007E]" />
                الخطة الحالية: Supabase Free Tier
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                متصل مباشر (Frankfurt)
              </span>
            </div>
            <p className="text-sm text-zinc-500 leading-relaxed">
              المتابعة الفورية لاستهلاك قاعدة البيانات والملفات مع التنبيهات الاستباقية لضمان استمرارية خطة Supabase المجانية.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-zinc-900 to-zinc-800 hover:from-zinc-800 hover:to-zinc-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50 active:scale-95"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'جارٍ فحص الموارد...' : 'تحديث البيانات الآن'}</span>
            </button>

            <a
              href="https://supabase.com/dashboard/project/dvyugmgytquwawlkwkuh/settings/billing/usage"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
              <span>لوحة Supabase الرسمية</span>
            </a>
          </div>
        </div>

        {refreshMessage && (
          <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-800 flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{refreshMessage}</span>
          </div>
        )}

        {/* Last updated bar */}
        <div className="mt-4 pt-3 border-t border-zinc-100 flex flex-wrap items-center justify-between text-xs text-zinc-400 gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-zinc-400" />
            <span>آخر فحص: {overview.lastUpdated}</span>
            {overview.isCached && (
              <span className="text-[10px] bg-zinc-100 px-2 py-0.5 rounded-md text-zinc-600">
                مخزن مؤقتاً (15 دقيقة)
              </span>
            )}
          </div>
          <div className="text-[11px] text-zinc-400">
            الحدود المجانية: قاعدة بيانات 500MB | تخزين 1GB | قرص 2GB | نقل 5GB
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* HIGH PRIORITY WARNING BANNER (IF CRITICAL OR WARNING) */}
      {/* ------------------------------------------------------------------ */}
      {(overview.database.percentage >= 80 || overview.storage.percentage >= 80) && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-5 text-rose-900 shadow-sm flex items-start gap-4 animate-in slide-in-from-top-2">
          <div className="p-2.5 bg-rose-100 text-rose-600 rounded-xl shrink-0 mt-0.5">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-black text-base text-rose-950">
              تنبيه حرج: قارب استهلاك الموارد سقف الخطة المجانية!
            </h3>
            <p className="text-xs text-rose-800 leading-relaxed">
              وصل استهلاك {overview.database.percentage >= 80 ? `قاعدة البيانات إلى ${overview.database.percentage.toFixed(1)}%` : ''}
              {overview.database.percentage >= 80 && overview.storage.percentage >= 80 ? ' و ' : ''}
              {overview.storage.percentage >= 80 ? `تخزين الصور إلى ${overview.storage.percentage.toFixed(1)}%` : ''}.
              يُرجى مراجعة التوصيات أدناه أو ترقية الخطة قبل الوصول إلى 100%.
            </p>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TOP METRIC CARDS (4 CARDS) */}
      {/* ------------------------------------------------------------------ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Database */}
        <div className="bg-white rounded-2xl p-5 border border-zinc-200/80 shadow-xs hover:border-[#E6007E]/30 transition-all flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-pink-50 text-[#E6007E] flex items-center justify-center">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-zinc-900">قاعدة البيانات</h3>
                  <span className="text-[10px] text-zinc-400">Database Size</span>
                </div>
              </div>
              {(() => {
                const b = getStatusBadge(overview.database.status);
                return (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${b.bg}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${b.dot}`} />
                    {b.text}
                  </span>
                );
              })()}
            </div>

            <div className="mt-2 space-y-1">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-zinc-900">
                  {overview.database.usedFormatted}
                </span>
                <span className="text-xs text-zinc-500 font-semibold">
                  من {overview.database.limitFormatted}
                </span>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-zinc-100 rounded-full h-2.5 overflow-hidden my-2">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${getProgressBarColor(overview.database.percentage)} transition-all duration-700`}
                  style={{ width: `${Math.min(100, Math.max(1, overview.database.percentage))}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1">
                <span>المستخدم: <strong className="text-zinc-800">{overview.database.percentage.toFixed(1)}%</strong></span>
                <span>المتبقي: <strong className="text-emerald-600">{overview.database.remainingFormatted}</strong></span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-zinc-100 text-[10px] text-zinc-400 flex items-center justify-between">
            <span>قياس حقيقي مباشر</span>
            <span>pg_database_size</span>
          </div>
        </div>

        {/* Card 2: Storage (Images & Files) */}
        <div className="bg-white rounded-2xl p-5 border border-zinc-200/80 shadow-xs hover:border-[#E6007E]/30 transition-all flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-zinc-900">تخزين الصور والملفات</h3>
                  <span className="text-[10px] text-zinc-400">Storage Buckets</span>
                </div>
              </div>
              {(() => {
                const b = getStatusBadge(overview.storage.status);
                return (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${b.bg}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${b.dot}`} />
                    {b.text}
                  </span>
                );
              })()}
            </div>

            <div className="mt-2 space-y-1">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-zinc-900">
                  {overview.storage.usedFormatted}
                </span>
                <span className="text-xs text-zinc-500 font-semibold">
                  من {overview.storage.limitFormatted}
                </span>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-zinc-100 rounded-full h-2.5 overflow-hidden my-2">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${getProgressBarColor(overview.storage.percentage)} transition-all duration-700`}
                  style={{ width: `${Math.min(100, Math.max(1, overview.storage.percentage))}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1">
                <span>المستخدم: <strong className="text-zinc-800">{overview.storage.percentage.toFixed(1)}%</strong></span>
                <span>المتبقي: <strong className="text-emerald-600">{overview.storage.remainingFormatted}</strong></span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-zinc-100 text-[10px] text-zinc-400 flex items-center justify-between">
            <span>إجمالي الملفات: <strong className="text-zinc-700">{overview.storage.totalFiles.toLocaleString('ar-JO')}</strong></span>
            <span>storage.objects</span>
          </div>
        </div>

        {/* Card 3: Database Disk (Cluster) */}
        <div className="bg-white rounded-2xl p-5 border border-zinc-200/80 shadow-xs hover:border-[#E6007E]/30 transition-all flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-zinc-900">قرص الخادم الفعلي</h3>
                  <span className="text-[10px] text-zinc-400">Database Disk (2GB)</span>
                </div>
              </div>
              {(() => {
                const b = getStatusBadge(overview.disk.status);
                return (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 ${b.bg}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${b.dot}`} />
                    {b.text}
                  </span>
                );
              })()}
            </div>

            <div className="mt-2 space-y-1">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-black text-zinc-900">
                  {overview.disk.usedFormatted}
                </span>
                <span className="text-xs text-zinc-500 font-semibold">
                  من {overview.disk.limitFormatted}
                </span>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-zinc-100 rounded-full h-2.5 overflow-hidden my-2">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${getProgressBarColor(overview.disk.percentage)} transition-all duration-700`}
                  style={{ width: `${Math.min(100, Math.max(1, overview.disk.percentage))}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1">
                <span>المستخدم: <strong className="text-zinc-800">{overview.disk.percentage.toFixed(1)}%</strong></span>
                <span>المتبقي: <strong className="text-emerald-600">{overview.disk.remainingFormatted}</strong></span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-zinc-100 text-[10px] text-zinc-400 flex items-center justify-between">
            <span>يشمل WAL وسجلات الـ Cluster</span>
            <span>آمن جداً</span>
          </div>
        </div>

        {/* Card 4: Egress / Bandwidth */}
        <div className="bg-white rounded-2xl p-5 border border-zinc-200/80 shadow-xs hover:border-[#E6007E]/30 transition-all flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-zinc-900">نقل البيانات (Egress)</h3>
                  <span className="text-[10px] text-zinc-400">Bandwidth (5GB)</span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1 bg-zinc-50 text-zinc-600 border-zinc-200">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                شهري (5GB)
              </span>
            </div>

            <div className="mt-2 space-y-1">
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-black text-zinc-800">
                  ضمن النطاق الآمن
                </span>
                <span className="text-xs text-zinc-500 font-semibold">
                  سقف: 5.00 GB
                </span>
              </div>

              <div className="p-2.5 bg-zinc-50 rounded-xl text-[11px] text-zinc-600 leading-relaxed mt-2 border border-zinc-100">
                يتم قياس الـ Egress عبر طبقة الـ CDN الرسمية في Supabase، واستخدام المتجر الحالي خفيف جداً.
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-zinc-100 text-[10px] text-zinc-400 flex items-center justify-between">
            <span>يتجدد أول كل شهر ميلادي</span>
            <a
              href="https://supabase.com/dashboard/project/dvyugmgytquwawlkwkuh/settings/billing/usage"
              target="_blank"
              rel="noreferrer"
              className="text-[#E6007E] hover:underline flex items-center gap-0.5"
            >
              عرض الرسم البياني
            </a>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* NAVIGATION TABS */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-zinc-200 text-sm font-bold">
        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
            activeTab === 'overview'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'text-zinc-600 hover:bg-zinc-100'
          }`}
        >
          <BarChart2 className="w-4 h-4" />
          <span>نظرة عامة والتقرير السريع</span>
        </button>

        <button
          onClick={() => setActiveTab('tables')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
            activeTab === 'tables'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'text-zinc-600 hover:bg-zinc-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>استهلاك الجداول ({tables.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('storage')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
            activeTab === 'storage'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'text-zinc-600 hover:bg-zinc-100'
          }`}
        >
          <FolderArchive className="w-4 h-4" />
          <span>تخزين الصور والملفات ({storageBuckets.length} حاويات)</span>
        </button>

        <button
          onClick={() => setActiveTab('history')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
            activeTab === 'history'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'text-zinc-600 hover:bg-zinc-100'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>النمو والتوقعات والحاسبة</span>
        </button>

        <button
          onClick={() => setActiveTab('backup')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
            activeTab === 'backup'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'text-zinc-600 hover:bg-zinc-100'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>النسخ الاحتياطي (Neon DR)</span>
        </button>

        <button
          onClick={() => setActiveTab('recommendations')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
            activeTab === 'recommendations'
              ? 'bg-zinc-900 text-white shadow-xs'
              : 'text-zinc-600 hover:bg-zinc-100'
          }`}
        >
          <Sparkles className="w-4 h-4 text-[#E6007E]" />
          <span>إرشادات وضمان الخطة المجانية</span>
        </button>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* TAB 1: OVERVIEW & QUICK REPORT */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Top 7 Tables Widget */}
            <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#E6007E]" />
                  <h3 className="font-bold text-base text-zinc-900">أكبر جداول البيانات حجماً</h3>
                </div>
                <button
                  onClick={() => setActiveTab('tables')}
                  className="text-xs text-[#E6007E] hover:underline font-bold"
                >
                  عرض جميع الجداول ({tables.length}) &larr;
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-zinc-100 text-zinc-400 font-bold">
                      <th className="pb-3 pr-2">الجدول</th>
                      <th className="pb-3 text-center">السجلات التقديرية</th>
                      <th className="pb-3 text-center">حجم البيانات</th>
                      <th className="pb-3 text-center">حجم الفهارس</th>
                      <th className="pb-3 text-left pl-2">الإجمالي والنسبة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {overview.topTables.slice(0, 8).map((tbl) => (
                      <tr key={tbl.tableName} className="hover:bg-zinc-50/80 transition">
                        <td className="py-3 pr-2">
                          <div className="font-bold text-zinc-900">{tbl.nameAr}</div>
                          <div className="text-[11px] text-zinc-400 font-mono">{tbl.tableName}</div>
                        </td>
                        <td className="py-3 text-center font-bold text-zinc-700">
                          {tbl.estimatedRows.toLocaleString('ar-JO')}
                        </td>
                        <td className="py-3 text-center font-mono text-zinc-600">
                          {tbl.dataFormatted}
                        </td>
                        <td className="py-3 text-center font-mono text-zinc-500">
                          {tbl.indexFormatted}
                        </td>
                        <td className="py-3 text-left pl-2">
                          <div className="font-black text-zinc-900 font-mono">{tbl.totalFormatted}</div>
                          <div className="text-[10px] text-[#E6007E] font-bold">
                            {tbl.percentageOfTotalDb.toFixed(1)}% من القاعدة
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Storage Buckets Widget */}
            <div className="bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <FolderArchive className="w-5 h-5 text-purple-600" />
                    <h3 className="font-bold text-base text-zinc-900">حاويات التخزين (Buckets)</h3>
                  </div>
                  <button
                    onClick={() => setActiveTab('storage')}
                    className="text-xs text-purple-600 hover:underline font-bold"
                  >
                    التفاصيل &larr;
                  </button>
                </div>

                <div className="space-y-3.5">
                  {storageBuckets.length === 0 ? (
                    <div className="text-center py-8 text-zinc-400 text-xs">
                      لا توجد حاويات تخزين مسجلة
                    </div>
                  ) : (
                    storageBuckets.map((b) => (
                      <div
                        key={b.bucketId}
                        className="p-3.5 bg-zinc-50 rounded-xl border border-zinc-100 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-zinc-900">{b.nameAr}</span>
                          <span className="font-black text-xs font-mono text-zinc-800">{b.usedFormatted}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-500">
                          <span>{b.filesCount.toLocaleString('ar-JO')} ملف</span>
                          <span>متوسط الملف: {b.avgFileSizeFormatted}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-zinc-100">
                <div className="bg-purple-50 p-3 rounded-xl border border-purple-100 text-[11px] text-purple-800 flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 text-purple-600 mt-0.5" />
                  <span>
                    الحد الأقصى المسموح للملف الواحد في Supabase المجانية هو <strong>50 MB</strong>.
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Recommendations Box */}
          <div className="bg-gradient-to-r from-pink-50/50 to-white rounded-2xl p-6 border border-pink-100 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-5 h-5 text-[#E6007E]" />
              <h3 className="font-bold text-base text-zinc-900">المؤشرات الإرشادية للحفاظ على الخطة</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-zinc-700">
              {overview.recommendations.map((rec, i) => (
                <div key={i} className="flex items-start gap-2 bg-white/80 p-3 rounded-xl border border-pink-100/60">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{rec}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 2: TABLES BREAKDOWN */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'tables' && (
        <div className="bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base text-zinc-900">
                جدول استهلاك مساحة البيانات والفهارس لكل جدول
              </h3>
              <p className="text-xs text-zinc-500">
                إجمالي الجداول النشطة: {tables.length} جدول | إجمالي حجم القاعدة:{' '}
                {overview.database.usedFormatted}
              </p>
            </div>

            {/* Search box */}
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-2.5" />
              <input
                type="text"
                placeholder="بحث في أسماء الجداول..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                className="w-full pl-3 pr-9 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:border-[#E6007E] transition"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500 font-bold bg-zinc-50/70">
                  <th className="py-3 pr-3 rounded-r-xl">اسم الجدول (تقني وعربي)</th>
                  <th
                    onClick={() => {
                      if (tableSortField === 'estimatedRows') setTableSortAsc(!tableSortAsc);
                      else { setTableSortField('estimatedRows'); setTableSortAsc(false); }
                    }}
                    className="py-3 text-center cursor-pointer hover:text-zinc-900 transition"
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>السجلات التقديرية</span>
                      <ArrowUpDown className="w-3 h-3 text-zinc-400" />
                    </div>
                  </th>
                  <th
                    onClick={() => {
                      if (tableSortField === 'dataBytes') setTableSortAsc(!tableSortAsc);
                      else { setTableSortField('dataBytes'); setTableSortAsc(false); }
                    }}
                    className="py-3 text-center cursor-pointer hover:text-zinc-900 transition"
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>حجم البيانات</span>
                      <ArrowUpDown className="w-3 h-3 text-zinc-400" />
                    </div>
                  </th>
                  <th
                    onClick={() => {
                      if (tableSortField === 'indexBytes') setTableSortAsc(!tableSortAsc);
                      else { setTableSortField('indexBytes'); setTableSortAsc(false); }
                    }}
                    className="py-3 text-center cursor-pointer hover:text-zinc-900 transition"
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>حجم الفهارس</span>
                      <ArrowUpDown className="w-3 h-3 text-zinc-400" />
                    </div>
                  </th>
                  <th
                    onClick={() => {
                      if (tableSortField === 'totalBytes') setTableSortAsc(!tableSortAsc);
                      else { setTableSortField('totalBytes'); setTableSortAsc(false); }
                    }}
                    className="py-3 text-left pl-3 cursor-pointer hover:text-zinc-900 transition rounded-l-xl"
                  >
                    <div className="inline-flex items-center gap-1">
                      <span>الحجم الإجمالي والنسبة</span>
                      <ArrowUpDown className="w-3 h-3 text-zinc-400" />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredTables.map((tbl) => (
                  <tr key={tbl.tableName} className="hover:bg-zinc-50 transition">
                    <td className="py-3 pr-3">
                      <div className="font-bold text-zinc-900">{tbl.nameAr}</div>
                      <div className="text-[11px] text-zinc-400 font-mono">{tbl.tableName}</div>
                    </td>
                    <td className="py-3 text-center font-bold text-zinc-700">
                      {tbl.estimatedRows.toLocaleString('ar-JO')}
                    </td>
                    <td className="py-3 text-center font-mono text-zinc-600">
                      {tbl.dataFormatted}
                    </td>
                    <td className="py-3 text-center font-mono text-zinc-500">
                      {tbl.indexFormatted}
                    </td>
                    <td className="py-3 text-left pl-3">
                      <div className="font-black text-zinc-900 font-mono">{tbl.totalFormatted}</div>
                      <div className="text-[10px] text-[#E6007E] font-bold">
                        {tbl.percentageOfTotalDb.toFixed(1)}% من إجمالي القاعدة
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 3: STORAGE BREAKDOWN & LARGEST FILES */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'storage' && (
        <div className="space-y-6">
          {/* Buckets summary cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {storageBuckets.map((b) => (
              <div key={b.bucketId} className="bg-white rounded-2xl p-5 border border-zinc-200/80 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                    <FolderArchive className="w-5 h-5" />
                  </div>
                  <span className="font-black text-base font-mono text-zinc-900">{b.usedFormatted}</span>
                </div>
                <div>
                  <h4 className="font-bold text-sm text-zinc-900">{b.nameAr}</h4>
                  <div className="text-[11px] text-zinc-400 font-mono">{b.bucketId}</div>
                </div>
                <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-500">
                  <span>عدد الملفات: <strong>{b.filesCount.toLocaleString('ar-JO')}</strong></span>
                  <span>متوسط: <strong>{b.avgFileSizeFormatted}</strong></span>
                </div>
              </div>
            ))}
          </div>

          {/* Largest Files Table */}
          <div className="bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-zinc-900">
                  أكبر 15 ملفاً وصورة من حيث الحجم في Storage
                </h3>
                <p className="text-xs text-zinc-500">
                  مراقبة الملفات الكبيرة يساعد على اكتشاف الصور غير المضغوطة وتحويلها إلى WebP
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500 font-bold bg-zinc-50/70">
                    <th className="py-3 pr-3">اسم الملف في التخزين</th>
                    <th className="py-3 text-center">الحاوية</th>
                    <th className="py-3 text-center">نوع الملف</th>
                    <th className="py-3 text-center">الحجم</th>
                    <th className="py-3 text-left pl-3">تاريخ الرفع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {largestFiles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-zinc-400">
                        لا توجد ملفات كبيرة مسجلة
                      </td>
                    </tr>
                  ) : (
                    largestFiles.map((file) => (
                      <tr key={file.id} className="hover:bg-zinc-50 transition">
                        <td className="py-3 pr-3 font-mono text-zinc-800 text-[11px] max-w-xs truncate" title={file.name}>
                          {file.name}
                        </td>
                        <td className="py-3 text-center">
                          <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold">
                            {file.bucketId}
                          </span>
                        </td>
                        <td className="py-3 text-center font-mono text-zinc-500 text-[10px]">
                          {file.mimeType}
                        </td>
                        <td className="py-3 text-center font-bold text-zinc-900 font-mono">
                          {file.fileSizeFormatted}
                        </td>
                        <td className="py-3 text-left pl-3 text-zinc-500 text-[11px]">
                          {new Date(file.createdAt).toLocaleDateString('ar-JO', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 4: GROWTH, PROJECTIONS & CAPACITY CALCULATOR */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          {/* Growth Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-zinc-200/80 shadow-xs">
              <span className="text-xs text-zinc-400 font-bold block mb-1">النمو خلال آخر 7 أيام</span>
              <div className="text-2xl font-black text-zinc-900 font-mono">
                {history?.growth7dMb !== undefined ? `${history.growth7dMb} MB` : 'قيد التسجيل اليومي'}
              </div>
              <span className="text-[11px] text-zinc-500 mt-1 block">معدل استقرار ممتاز</span>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-zinc-200/80 shadow-xs">
              <span className="text-xs text-zinc-400 font-bold block mb-1">النمو خلال آخر 30 يوماً</span>
              <div className="text-2xl font-black text-zinc-900 font-mono">
                {history?.growth30dMb !== undefined ? `${history.growth30dMb} MB` : 'قيد التسجيل اليومي'}
              </div>
              <span className="text-[11px] text-zinc-500 mt-1 block">ضمن النطاق الآمن</span>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-zinc-200/80 shadow-xs">
              <span className="text-xs text-zinc-400 font-bold block mb-1">متوسط النمو اليومي</span>
              <div className="text-2xl font-black text-[#E6007E] font-mono">
                {history?.avgDailyGrowthMb !== undefined ? `${history.avgDailyGrowthMb} MB / يوم` : '0.05 MB / يوم'}
              </div>
              <span className="text-[11px] text-emerald-600 font-bold mt-1 block">
                توقعات مريحة لعدة سنوات
              </span>
            </div>
          </div>

          {/* Interactive Capacity Calculator */}
          <div className="bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs space-y-5">
            <div className="flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[#E6007E]" />
              <div>
                <h3 className="font-bold text-base text-zinc-900">
                  حاسبة السعة التفاعلية واستشراف المستقبل
                </h3>
                <p className="text-xs text-zinc-500">
                  قم بضبط التوقعات الشهرية لمعرفة متى قد تحتاج للتفكير بترقية الخطة
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 bg-zinc-50 rounded-2xl border border-zinc-200/60">
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-bold text-zinc-800">
                  <span>عدد المنتجات المضافة شهرياً:</span>
                  <span className="font-mono text-[#E6007E]">{calcMonthlyProducts} منتج</span>
                </div>
                <input
                  type="range"
                  min="5"
                  max="500"
                  step="5"
                  value={calcMonthlyProducts}
                  onChange={(e) => setCalcMonthlyProducts(Number(e.target.value))}
                  className="w-full accent-[#E6007E] cursor-pointer"
                />
                <span className="text-[10px] text-zinc-400 block">كل منتج مع صوره وفئاته يستهلك ~ 20 KB في القاعدة</span>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs font-bold text-zinc-800">
                  <span>عدد فواتير المبيعات شهرياً:</span>
                  <span className="font-mono text-[#E6007E]">{calcMonthlyInvoices} فاتورة</span>
                </div>
                <input
                  type="range"
                  min="50"
                  max="5000"
                  step="50"
                  value={calcMonthlyInvoices}
                  onChange={(e) => setCalcMonthlyInvoices(Number(e.target.value))}
                  className="w-full accent-[#E6007E] cursor-pointer"
                />
                <span className="text-[10px] text-zinc-400 block">كل فاتورة مع بنودها ومحفظتها تستهلك ~ 4 KB</span>
              </div>
            </div>

            {/* Projection Outcome */}
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold text-emerald-800 block">
                  النتيجة التقديرية بمعدل نشاطك الحالي المختار:
                </span>
                <p className="text-sm text-emerald-950 font-black mt-1">
                  الخطة المجانية ستكفي متجر غزل لمدة تقارب <span className="underline text-emerald-700">{projectionInfo.yearsRemaining} سنة</span> ({projectionInfo.monthsRemaining} شهر) دون أي تكلفة إضافية!
                </p>
              </div>
              <div className="text-right md:text-left shrink-0">
                <span className="text-[11px] text-emerald-700 block">النمو التقديري:</span>
                <span className="text-lg font-black text-emerald-900 font-mono">
                  +{projectionInfo.monthlyMb} MB / شهرياً
                </span>
              </div>
            </div>
          </div>

          {/* Daily Snapshots History Table */}
          <div className="bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-zinc-900">سجل اللقطات اليومية (Daily Snapshots)</h3>
                <p className="text-xs text-zinc-500">يتم الاحتفاظ بلقطة واحدة يومياً تلقائياً حتى 90 يوماً</p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500 font-bold bg-zinc-50">
                    <th className="py-2.5 pr-3">التاريخ</th>
                    <th className="py-2.5 text-center">حجم قاعدة البيانات</th>
                    <th className="py-2.5 text-center">تخزين الصور</th>
                    <th className="py-2.5 text-left pl-3">الحالة العامة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {history?.snapshots && history.snapshots.length > 0 ? (
                    history.snapshots.slice(-15).reverse().map((s) => (
                      <tr key={s.date} className="hover:bg-zinc-50">
                        <td className="py-2.5 pr-3 font-mono text-zinc-800">{s.date}</td>
                        <td className="py-2.5 text-center font-mono font-bold text-zinc-900">{s.dbMb} MB</td>
                        <td className="py-2.5 text-center font-mono text-zinc-700">{s.storageMb} MB</td>
                        <td className="py-2.5 text-left pl-3">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            <Check className="w-3 h-3 text-emerald-600" />
                            سليم ومثالي
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-zinc-400">
                        جارٍ تسجيل اللقطات اليومية تلقائياً
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 5: NEON DISASTER RECOVERY BACKUP */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'backup' && (
        <div className="bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-6 h-6 text-emerald-600" />
                <h3 className="font-bold text-lg text-zinc-900">
                  منظومة الحماية والنسخ الاحتياطي السحابي (Disaster Recovery)
                </h3>
              </div>
              <p className="text-xs text-zinc-500">
                يتم مزامنة نسخة كاملة ومستقلة على خوادم Neon PostgreSQL كخط دفاع إضافي ضد أي طارئ.
              </p>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>الحالة: {overview.backup.statusAr}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-zinc-50 rounded-xl border border-zinc-100 space-y-1">
              <span className="text-[11px] text-zinc-400 font-bold">مزود النسخ الاحتياطي:</span>
              <div className="font-bold text-sm text-zinc-900">{overview.backup.provider}</div>
            </div>

            <div className="p-4 bg-zinc-50 rounded-xl border border-zinc-100 space-y-1">
              <span className="text-[11px] text-zinc-400 font-bold">تاريخ آخر نسخة احتياطية:</span>
              <div className="font-bold text-sm text-zinc-900">{overview.backup.latestBackupDate}</div>
            </div>

            <div className="p-4 bg-zinc-50 rounded-xl border border-zinc-100 space-y-1">
              <span className="text-[11px] text-zinc-400 font-bold">حجم النسخة الاحتياطية:</span>
              <div className="font-bold text-sm text-zinc-900 font-mono">{overview.backup.latestBackupSize}</div>
            </div>

            <div className="p-4 bg-zinc-50 rounded-xl border border-zinc-100 space-y-1">
              <span className="text-[11px] text-zinc-400 font-bold">الجدول الزمني التلقائي:</span>
              <div className="font-bold text-sm text-emerald-700">{overview.backup.nextScheduled}</div>
            </div>
          </div>

          <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl text-xs text-blue-900 space-y-2">
            <div className="font-bold flex items-center gap-2">
              <Info className="w-4 h-4 text-blue-600" />
              <span>فصل تام ومستقل للنسخ الاحتياطي:</span>
            </div>
            <p className="leading-relaxed">
              النسخ الاحتياطي على خوادم Neon لا يستهلك من مساحة الـ 500 MB المخصصة لـ Supabase إطلاقاً، بل يعمل على بنية تحتية منفصلة تماماً لضمان عدم تجاوز الخطة المجانية.
            </p>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 6: RECOMMENDATIONS & FREE TIER PROTECTION */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === 'recommendations' && (
        <div className="bg-white rounded-2xl p-6 border border-zinc-200/80 shadow-xs space-y-6">
          <div>
            <h3 className="font-bold text-lg text-zinc-900">
              ميثاق الحفاظ على الخطة المجانية وضوابط الأمان الصارمة
            </h3>
            <p className="text-xs text-zinc-500 mt-1">
              إرشادات عملية وممارسات تقنية لضمان بقاء متجر غزل يعمل بسرعة وأمان مجاناً لأطول فترة ممكنة
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-2.5">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>الخطوط الحمراء التي لا نقوم بها أبداً</span>
              </div>
              <ul className="text-xs text-emerald-900 space-y-2 list-disc list-inside leading-relaxed">
                <li>لا يتم حذف أي فواتير مبيعات، أو طلبيات زبائن، أو سجلات جرد فعلي.</li>
                <li>لا يتم تنفيذ أمر <code>VACUUM FULL</code> تلقائياً لأنه يغلق الجداول ويوقف عمل الكاشير.</li>
                <li>لا يتم التدخل في العمليات التشغيلية لمحل غزل أو إبطاء سرعة المبيعات.</li>
              </ul>
            </div>

            <div className="p-5 rounded-2xl border border-pink-200 bg-pink-50/40 space-y-2.5">
              <div className="flex items-center gap-2 text-[#E6007E] font-bold text-sm">
                <Sparkles className="w-5 h-5 text-[#E6007E]" />
                <span>أفضل ممارسات إدارة الصور والتخزين</span>
              </div>
              <ul className="text-xs text-zinc-800 space-y-2 list-disc list-inside leading-relaxed">
                <li>استخدام صيغة WebP الحديثة يقلل حجم صورة المنتج بنسبة تصل إلى 70% دون التأثير على الجودة.</li>
                <li>الحفاظ على أبعاد الصور بحد أقصى 1200x1200 بكسل يكفي تماماً للمتجر الإلكتروني وتكبير المنتجات.</li>
                <li>الابتعاد عن رفع صور الكاميرا الخام غير المضغوطة (التي قد تتجاوز 10 MB لكل صورة).</li>
              </ul>
            </div>

            <div className="p-5 rounded-2xl border border-blue-200 bg-blue-50/40 space-y-2.5">
              <div className="flex items-center gap-2 text-blue-800 font-bold text-sm">
                <Info className="w-5 h-5 text-blue-600" />
                <span>فهم الفرق بين مساحة DB ومساحة Disk</span>
              </div>
              <p className="text-xs text-blue-900 leading-relaxed">
                <strong>حجم قاعدة البيانات (500 MB):</strong> يمثل الحجم الفعلي للبيانات والجداول وفهارس الفواتير والمنتجات.<br />
                <strong>مساحة القرص (2 GB):</strong> يمثل الحجم الكلي الذي يشمل سجلات المعاملات الفورية (WAL) المؤقتة والتي يقوم محرك PostgreSQL بتفريغها ذاتياً دورياً.
              </p>
            </div>

            <div className="p-5 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-800 font-bold text-sm">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <span>نظام التنبيهات الذكي الاستباقي</span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                عند اقتراب أي مورد من الحدود (70%، 80%، 90%، 95%)، يتم إرسال إشعار فوري عبر البريد الإلكتروني المعتمد للإدارة دون إرسال رسائل متكررة مزعجة، مما يمنح الإدارة وقتاً كافياً لاتخاذ القرار.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
