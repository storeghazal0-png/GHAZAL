'use server';

import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/dal';
import { sendSystemResourceAlertEmail } from '@/lib/email';
import { getBackupSystemStatusAction } from '@/actions/backup';

// ----------------------------------------------------------------------
// CONSTANTS & SUPABASE FREE PLAN LIMITS
// ----------------------------------------------------------------------

const DATABASE_LIMIT_BYTES = Number(process.env.SUPABASE_DB_LIMIT_BYTES) || 500 * 1024 * 1024; // 500 MB
const STORAGE_LIMIT_BYTES = Number(process.env.SUPABASE_STORAGE_LIMIT_BYTES) || 1024 * 1024 * 1024; // 1 GB
const DISK_LIMIT_BYTES = Number(process.env.SUPABASE_DISK_LIMIT_BYTES) || 2048 * 1024 * 1024; // 2 GB
const EGRESS_LIMIT_BYTES = Number(process.env.SUPABASE_EGRESS_LIMIT_BYTES) || 5 * 1024 * 1024 * 1024; // 5 GB

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache

let cachedOverview: { data: SystemResourcesOverview; timestamp: number } | null = null;

// Friendly Arabic translations for known tables
const TABLE_ARABIC_NAMES: Record<string, string> = {
  Product: 'المنتجات والكتالوج',
  ProductVariant: 'متغيرات وألوان ودرجات المنتجات',
  ProductImage: 'سجل روابط صور المنتجات',
  Category: 'الأقسام والتصنيفات',
  Brand: 'العلامات التجارية والماركات',
  Invoice: 'فواتير المبيعات',
  InvoiceItem: 'تفاصيل وبنود الفواتير',
  Order: 'طلبات المتجر الإلكتروني',
  OrderItem: 'تفاصيل وبنود الطلبات',
  Customer: 'الزبائن والعملاء',
  CashShift: 'ورديات صندوق الكاشير',
  InventoryCount: 'سجلات الجرد الفعلي للمخزون',
  InventoryCountItem: 'بنود وأصناف الجرد الفعلي',
  InventoryCountAudit: 'سجل تدقيق وتاريخ الجرد',
  Employee: 'الموظفون والمستخدمون',
  Role: 'الأدوار والصلاحيات',
  Session: 'جلسات تسجيل الدخول والتوثيق',
  AuditLog: 'سجل العمليات الإدارية',
  OperatingExpense: 'المصاريف التشغيلية للمحل',
  FinancialVoucher: 'سندات القبض والصرف',
  CourierSettlement: 'تسويات شركة التوصيل',
  CourierShipment: 'طرود وشحنات التوصيل',
  Settings: 'إعدادات النظام والطباعة',
  SystemUsageSnapshot: 'سجلات لقطات استهلاك الموارد',
  SystemUsageAlert: 'سجل تنبيهات الموارد',
  objects: 'ملفات وصور Supabase Storage',
  buckets: 'حاويات تخزين Storage',
  users: 'مستخدمو مصادقة Supabase Auth',
  identities: 'هويات المصادقة الخارجية',
  schema_migrations: 'سجل هجرات قاعدة البيانات',
  _prisma_migrations: 'سجل هجرات Prisma',
};

// Friendly Bucket Arabic Names
const BUCKET_ARABIC_NAMES: Record<string, string> = {
  'product-uploads': 'صور وتفاصيل المنتجات',
  'banners': 'بانرات وواجهة المتجر',
  'logos': 'الشعارات والهوية البصرية',
  'receipts': 'إيصالات وفواتير الكاشير',
  'attachments': 'المرفقات والسندات المالية',
};

// ----------------------------------------------------------------------
// DATA TYPES
// ----------------------------------------------------------------------

export type ResourceAlertLevel = 
  | 'NORMAL' 
  | 'EARLY_WARNING' 
  | 'WARNING' 
  | 'DANGER' 
  | 'CRITICAL' 
  | 'EXCEEDED' 
  | 'UNAVAILABLE';

export interface ResourceMetric {
  usedBytes: number;
  limitBytes: number;
  remainingBytes: number;
  percentage: number;
  usedFormatted: string;
  limitFormatted: string;
  remainingFormatted: string;
  status: ResourceAlertLevel;
  source: string;
}

export interface TableStat {
  tableName: string;
  nameAr: string;
  estimatedRows: number;
  dataBytes: number;
  dataFormatted: string;
  indexBytes: number;
  indexFormatted: string;
  totalBytes: number;
  totalFormatted: string;
  percentageOfTotalDb: number;
}

export interface StorageBucketStat {
  bucketId: string;
  nameAr: string;
  filesCount: number;
  usedBytes: number;
  usedFormatted: string;
  avgFileSizeFormatted: string;
}

export interface StorageFileItem {
  id: string;
  bucketId: string;
  name: string;
  fileSizeBytes: number;
  fileSizeFormatted: string;
  mimeType: string;
  createdAt: string;
}

export interface SystemResourcesOverview {
  connectionOk: boolean;
  currentPlan: string;
  lastUpdated: string;
  isCached: boolean;
  database: ResourceMetric & {
    clusterBytes: number;
    clusterFormatted: string;
  };
  storage: ResourceMetric & {
    totalFiles: number;
    buckets: StorageBucketStat[];
  };
  disk: ResourceMetric;
  egress: ResourceMetric;
  backup: {
    ok: boolean;
    statusAr: string;
    provider: string;
    latestBackupDate: string;
    latestBackupSize: string;
    nextScheduled: string;
    latencyMs: number;
  };
  topTables: TableStat[];
  recommendations: string[];
}

export interface HistoryPoint {
  date: string;
  dbBytes: number;
  storageBytes: number;
  dbMb: number;
  storageMb: number;
}

export interface SystemResourcesHistory {
  snapshots: HistoryPoint[];
  growth7dMb: number;
  growth30dMb: number;
  avgDailyGrowthMb: number;
  projectedDaysTo90: number | null;
  projectedDaysTo100: number | null;
  projectedDateFull: string | null;
}

// ----------------------------------------------------------------------
// INTERNAL HELPERS (NOT EXPORTED)
// ----------------------------------------------------------------------

function formatBytes(bytes: number | bigint): string {
  const b = Number(bytes);
  if (isNaN(b) || b === 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function computeStatus(percentage: number): ResourceAlertLevel {
  if (percentage >= 100) return 'EXCEEDED';
  if (percentage >= 95) return 'CRITICAL';
  if (percentage >= 90) return 'DANGER';
  if (percentage >= 80) return 'WARNING';
  if (percentage >= 70) return 'EARLY_WARNING';
  return 'NORMAL';
}

/**
 * Checks and triggers smart alerts via Resend when reaching a new threshold
 */
async function evaluateAndTriggerAlerts(
  resourceType: 'DATABASE' | 'STORAGE',
  resourceName: string,
  usedBytes: number,
  limitBytes: number,
  percentage: number
) {
  const level = computeStatus(percentage);
  if (level === 'NORMAL' || level === 'UNAVAILABLE') {
    if (level === 'NORMAL') {
      // If usage dropped back to normal, resolve active alerts
      await prisma.systemUsageAlert.updateMany({
        where: {
          resourceType,
          resolvedAt: null,
        },
        data: {
          resolvedAt: new Date(),
        },
      }).catch(() => {});
    }
    return;
  }

  // Check if an alert for this level or higher was already sent recently (last 7 days)
  const existingAlert = await prisma.systemUsageAlert.findFirst({
    where: {
      resourceType,
      alertLevel: level,
      sentAt: {
        gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      },
    },
  });

  if (!existingAlert) {
    const alertTitles: Record<string, string> = {
      EARLY_WARNING: `تنبيه مبكر: استهلاك ${resourceName} وصل إلى ${percentage.toFixed(1)}%`,
      WARNING: `تحذير: استهلاك ${resourceName} وصل إلى ${percentage.toFixed(1)}%`,
      DANGER: `خطر: استهلاك ${resourceName} اقترب جداً من الحد المجاني (${percentage.toFixed(1)}%)`,
      CRITICAL: `حرج جداً: استهلاك ${resourceName} بلغ ${percentage.toFixed(1)}% من السعة`,
      EXCEEDED: `تجاوز الحد: تم بلوغ أو تخطي الحد المجاني لـ ${resourceName} (${percentage.toFixed(1)}%)`,
    };

    const res = await sendSystemResourceAlertEmail({
      resourceName,
      resourceType,
      alertLevel: level as 'EARLY_WARNING' | 'WARNING' | 'DANGER' | 'CRITICAL' | 'EXCEEDED',
      alertTitleAr: alertTitles[level] || `تنبيه استهلاك ${resourceName}`,
      percentage,
      usedFormatted: formatBytes(usedBytes),
      remainingFormatted: formatBytes(Math.max(0, limitBytes - usedBytes)),
      limitFormatted: formatBytes(limitBytes),
      currentPlan: 'Supabase Free Plan',
      recommendations: [
        'مراجعة كشف الجداول الأكثر استهلاكاً في لوحة موارد النظام.',
        'فحص الملفات والصور الكبيرة أو غير المرتبطة بمنتجات.',
        'التحقق من سجل النسخ الاحتياطية إلى Neon كإجراء احترازي.',
      ],
    });

    await prisma.systemUsageAlert.create({
      data: {
        resourceType,
        alertLevel: level,
        percentage,
        usedBytes: BigInt(usedBytes),
        limitBytes: BigInt(limitBytes),
        recipient: process.env.RESEND_ORDER_NOTIFICATION_EMAIL || 'admin@ghazal.jo',
        status: res.success ? 'SENT' : 'FAILED',
        errorDetails: res.error || null,
      },
    }).catch((err) => console.error('Failed to log SystemUsageAlert:', err));
  }
}

/**
 * Persists one daily snapshot for historical trends & deletes old records (> 90 days)
 */
async function saveDailySnapshotIfNeeded(
  dbBytes: number,
  storageBytes: number,
  storageFilesCount: number,
  topTablesJson: string,
  bucketsJson: string
) {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const existing = await prisma.systemUsageSnapshot.findFirst({
      where: {
        recordedAt: {
          gte: today,
        },
      },
    });

    if (!existing) {
      await prisma.systemUsageSnapshot.create({
        data: {
          databaseBytes: BigInt(dbBytes),
          storageBytes: BigInt(storageBytes),
          storageFiles: storageFilesCount,
          tablesSummary: topTablesJson,
          bucketsSummary: bucketsJson,
        },
      });
    }

    // Prune records older than 90 days
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    await prisma.systemUsageSnapshot.deleteMany({
      where: {
        recordedAt: {
          lt: ninetyDaysAgo,
        },
      },
    });
  } catch (err) {
    console.warn('Error saving daily usage snapshot:', err);
  }
}

// ----------------------------------------------------------------------
// EXPORTED SERVER ACTIONS
// ----------------------------------------------------------------------

/**
 * Fetch full overview of Supabase resource usage, database size, storage, and Neon backups.
 */
export async function getSystemResourcesOverviewAction(
  forceRefresh: boolean = false
): Promise<{ success: boolean; overview?: SystemResourcesOverview; error?: string }> {
  try {
    await requireAdmin();

    const now = Date.now();
    if (!forceRefresh && cachedOverview && (now - cachedOverview.timestamp < CACHE_TTL_MS)) {
      return {
        success: true,
        overview: {
          ...cachedOverview.data,
          isCached: true,
        },
      };
    }

    // 1. PostgreSQL Database Size queries
    let dbUsedBytes = 0;
    let clusterBytes = 0;
    try {
      const dbSizeRes: any = await prisma.$queryRawUnsafe(
        'SELECT pg_database_size(current_database())::bigint AS used_bytes'
      );
      if (dbSizeRes && dbSizeRes[0]?.used_bytes) {
        dbUsedBytes = Number(dbSizeRes[0].used_bytes);
      }

      const clusterRes: any = await prisma.$queryRawUnsafe(
        'SELECT SUM(pg_database_size(datname))::bigint AS cluster_bytes FROM pg_database'
      );
      if (clusterRes && clusterRes[0]?.cluster_bytes) {
        clusterBytes = Number(clusterRes[0].cluster_bytes);
      }
    } catch (dbErr: any) {
      console.error('Failed to query database size:', dbErr);
      return {
        success: false,
        error: 'تعذر الاتصال بقاعدة البيانات أو فحص الحجم: ' + (dbErr.message || ''),
      };
    }

    // 2. Storage Buckets and Objects size query
    let storageUsedBytes = 0;
    let totalStorageFiles = 0;
    const bucketStats: StorageBucketStat[] = [];
    try {
      const storageRes: any = await prisma.$queryRawUnsafe(`
        SELECT 
          bucket_id, 
          COUNT(*)::int AS files_count, 
          COALESCE(SUM((metadata->>'size')::bigint), 0)::bigint AS used_bytes 
        FROM storage.objects 
        GROUP BY bucket_id
        ORDER BY used_bytes DESC
      `);

      if (Array.isArray(storageRes)) {
        for (const row of storageRes) {
          const bId = String(row.bucket_id || 'general');
          const count = Number(row.files_count || 0);
          const bytes = Number(row.used_bytes || 0);

          storageUsedBytes += bytes;
          totalStorageFiles += count;

          bucketStats.push({
            bucketId: bId,
            nameAr: BUCKET_ARABIC_NAMES[bId] || bId,
            filesCount: count,
            usedBytes: bytes,
            usedFormatted: formatBytes(bytes),
            avgFileSizeFormatted: count > 0 ? formatBytes(bytes / count) : '0 B',
          });
        }
      }
    } catch (storageErr: any) {
      console.warn('Storage query note:', storageErr.message);
    }

    // 3. User Tables Breakdown
    const tableStats: TableStat[] = [];
    try {
      const tablesRes: any = await prisma.$queryRawUnsafe(`
        SELECT 
          schemaname, 
          relname AS table_name, 
          n_live_tup::bigint AS estimated_rows, 
          pg_table_size(relid)::bigint AS data_bytes,
          pg_indexes_size(relid)::bigint AS index_bytes,
          pg_total_relation_size(relid)::bigint AS total_bytes 
        FROM pg_stat_user_tables 
        ORDER BY total_bytes DESC
      `);

      if (Array.isArray(tablesRes)) {
        for (const t of tablesRes) {
          const tName = String(t.table_name);
          const rows = Number(t.estimated_rows || 0);
          const dataB = Number(t.data_bytes || 0);
          const indexB = Number(t.index_bytes || 0);
          const totalB = Number(t.total_bytes || 0);
          const pct = dbUsedBytes > 0 ? (totalB / dbUsedBytes) * 100 : 0;

          tableStats.push({
            tableName: tName,
            nameAr: TABLE_ARABIC_NAMES[tName] || tName,
            estimatedRows: rows,
            dataBytes: dataB,
            dataFormatted: formatBytes(dataB),
            indexBytes: indexB,
            indexFormatted: formatBytes(indexB),
            totalBytes: totalB,
            totalFormatted: formatBytes(totalB),
            percentageOfTotalDb: Number(pct.toFixed(1)),
          });
        }
      }
    } catch (tErr: any) {
      console.warn('Tables breakdown query note:', tErr.message);
    }

    // 4. Neon Backup Status
    let backupStatus = {
      ok: false,
      statusAr: 'غير متاح',
      provider: 'Neon PostgreSQL (DR)',
      latestBackupDate: 'لا يوجد',
      latestBackupSize: '0 B',
      nextScheduled: 'كل جمعة 03:17 ص بتوقيت عمّان',
      latencyMs: 0,
    };

    try {
      const backupSys = await getBackupSystemStatusAction();
      if (backupSys) {
        backupStatus = {
          ok: backupSys.neon?.ok || false,
          statusAr: backupSys.neon?.ok ? 'ناجح ومتصل' : 'تعذر الاتصال',
          provider: 'Neon DR (Frankfurt)',
          latestBackupDate: backupSys.latestBackup?.createdAt
            ? new Date(backupSys.latestBackup.createdAt).toLocaleDateString('ar-JO', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'لا توجد سجلات بعد',
          latestBackupSize: backupSys.latestBackup?.dumpSizeBytes
            ? formatBytes(backupSys.latestBackup.dumpSizeBytes)
            : '0 B',
          nextScheduled: backupSys.scheduleTextAr || 'كل جمعة 03:17 ص',
          latencyMs: backupSys.neon?.latencyMs || 0,
        };
      }
    } catch (bErr) {
      console.warn('Backup status query note:', bErr);
    }

    // 5. Calculate Metrics & Statuses
    const dbPct = (dbUsedBytes / DATABASE_LIMIT_BYTES) * 100;
    const storagePct = (storageUsedBytes / STORAGE_LIMIT_BYTES) * 100;

    // Recommendations generation
    const recommendations: string[] = [];
    if (dbPct > 70) {
      recommendations.push('اقتربت قاعدة البيانات من 70% من الحد المجاني (500 MB)، يُنصح بأرشفة سجلات العمليات القديمة.');
    } else {
      recommendations.push('حجم قاعدة البيانات في النطاق الآمن والممتاز (أقل من 70% من خطة 500 MB).');
    }

    if (storagePct > 70) {
      recommendations.push('تخزين الصور قارب الحد المجاني (1 GB)، يُفضل ضغط الصور إلى تنسيق WebP قبل الرفع.');
    } else {
      recommendations.push('تخزين الصور في النطاق الطبيعي والمريح (أقل من 70% من خطة 1 GB).');
    }

    const largeIndexTable = tableStats.find((t) => t.indexBytes > t.dataBytes && t.totalBytes > 2 * 1024 * 1024);
    if (largeIndexTable) {
      recommendations.push(`الفهارس في جدول "${largeIndexTable.nameAr}" أكبر من حجم البيانات، مما يستوجب المراجعة الدورية.`);
    }

    recommendations.push('النسخ الاحتياطية الدورية إلى Neon تعمل بمعزل عن حدود Supabase ولا تستهلك من مساحتها.');

    // 6. Build final overview
    const overview: SystemResourcesOverview = {
      connectionOk: true,
      currentPlan: 'Supabase Free Plan (الخطة المجانية)',
      lastUpdated: new Date().toLocaleTimeString('ar-JO', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      isCached: false,
      database: {
        usedBytes: dbUsedBytes,
        limitBytes: DATABASE_LIMIT_BYTES,
        remainingBytes: Math.max(0, DATABASE_LIMIT_BYTES - dbUsedBytes),
        percentage: Number(dbPct.toFixed(1)),
        usedFormatted: formatBytes(dbUsedBytes),
        limitFormatted: formatBytes(DATABASE_LIMIT_BYTES),
        remainingFormatted: formatBytes(Math.max(0, DATABASE_LIMIT_BYTES - dbUsedBytes)),
        status: computeStatus(dbPct),
        source: 'PostgreSQL pg_database_size()',
        clusterBytes,
        clusterFormatted: formatBytes(clusterBytes),
      },
      storage: {
        usedBytes: storageUsedBytes,
        limitBytes: STORAGE_LIMIT_BYTES,
        remainingBytes: Math.max(0, STORAGE_LIMIT_BYTES - storageUsedBytes),
        percentage: Number(storagePct.toFixed(1)),
        usedFormatted: formatBytes(storageUsedBytes),
        limitFormatted: formatBytes(STORAGE_LIMIT_BYTES),
        remainingFormatted: formatBytes(Math.max(0, STORAGE_LIMIT_BYTES - storageUsedBytes)),
        status: computeStatus(storagePct),
        source: 'storage.objects (Supabase Storage)',
        totalFiles: totalStorageFiles,
        buckets: bucketStats,
      },
      disk: {
        usedBytes: 0,
        limitBytes: DISK_LIMIT_BYTES,
        remainingBytes: DISK_LIMIT_BYTES,
        percentage: 0,
        usedFormatted: 'غير متاح',
        limitFormatted: formatBytes(DISK_LIMIT_BYTES),
        remainingFormatted: formatBytes(DISK_LIMIT_BYTES),
        status: 'UNAVAILABLE',
        source: 'يتطلب ربط Management API (رابط لوحة Supabase متاح للمقارنة)',
      },
      egress: {
        usedBytes: 0,
        limitBytes: EGRESS_LIMIT_BYTES,
        remainingBytes: EGRESS_LIMIT_BYTES,
        percentage: 0,
        usedFormatted: 'غير متاح',
        limitFormatted: formatBytes(EGRESS_LIMIT_BYTES),
        remainingFormatted: formatBytes(EGRESS_LIMIT_BYTES),
        status: 'UNAVAILABLE',
        source: 'يتطلب ربط Management API (رابط لوحة Supabase متاح للمقارنة)',
      },
      backup: backupStatus,
      topTables: tableStats.slice(0, 15),
      recommendations,
    };

    // Update Cache
    cachedOverview = {
      data: overview,
      timestamp: now,
    };

    // Evaluate alerts and record daily snapshot asynchronously
    evaluateAndTriggerAlerts('DATABASE', 'قاعدة البيانات (Database)', dbUsedBytes, DATABASE_LIMIT_BYTES, dbPct);
    evaluateAndTriggerAlerts('STORAGE', 'تخزين الصور والملفات (Storage)', storageUsedBytes, STORAGE_LIMIT_BYTES, storagePct);
    saveDailySnapshotIfNeeded(
      dbUsedBytes,
      storageUsedBytes,
      totalStorageFiles,
      JSON.stringify(tableStats.slice(0, 10)),
      JSON.stringify(bucketStats)
    );

    return { success: true, overview };
  } catch (err: any) {
    console.error('Error in getSystemResourcesOverviewAction:', err);
    return {
      success: false,
      error: err.message || 'حدث خطأ أثناء فحص موارد النظام',
    };
  }
}

/**
 * Fetch detailed table breakdown with pagination and sorting.
 */
export async function getSystemTablesBreakdownAction(): Promise<{
  success: boolean;
  tables?: TableStat[];
  totalDbBytes?: number;
  error?: string;
}> {
  try {
    await requireAdmin();

    const dbSizeRes: any = await prisma.$queryRawUnsafe(
      'SELECT pg_database_size(current_database())::bigint AS used_bytes'
    );
    const dbUsedBytes = dbSizeRes && dbSizeRes[0]?.used_bytes ? Number(dbSizeRes[0].used_bytes) : 0;

    const tablesRes: any = await prisma.$queryRawUnsafe(`
      SELECT 
        schemaname, 
        relname AS table_name, 
        n_live_tup::bigint AS estimated_rows, 
        pg_table_size(relid)::bigint AS data_bytes,
        pg_indexes_size(relid)::bigint AS index_bytes,
        pg_total_relation_size(relid)::bigint AS total_bytes 
      FROM pg_stat_user_tables 
      ORDER BY total_bytes DESC
    `);

    const tables: TableStat[] = [];
    if (Array.isArray(tablesRes)) {
      for (const t of tablesRes) {
        const tName = String(t.table_name);
        const rows = Number(t.estimated_rows || 0);
        const dataB = Number(t.data_bytes || 0);
        const indexB = Number(t.index_bytes || 0);
        const totalB = Number(t.total_bytes || 0);
        const pct = dbUsedBytes > 0 ? (totalB / dbUsedBytes) * 100 : 0;

        tables.push({
          tableName: tName,
          nameAr: TABLE_ARABIC_NAMES[tName] || tName,
          estimatedRows: rows,
          dataBytes: dataB,
          dataFormatted: formatBytes(dataB),
          indexBytes: indexB,
          indexFormatted: formatBytes(indexB),
          totalBytes: totalB,
          totalFormatted: formatBytes(totalB),
          percentageOfTotalDb: Number(pct.toFixed(1)),
        });
      }
    }

    return { success: true, tables, totalDbBytes: dbUsedBytes };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل جلب بيانات الجداول' };
  }
}

/**
 * Fetch storage buckets, file counts, and largest files list.
 */
export async function getSystemStorageBreakdownAction(): Promise<{
  success: boolean;
  buckets?: StorageBucketStat[];
  largestFiles?: StorageFileItem[];
  totalFiles?: number;
  totalBytes?: number;
  error?: string;
}> {
  try {
    await requireAdmin();

    const bucketsRes: any = await prisma.$queryRawUnsafe(`
      SELECT 
        bucket_id, 
        COUNT(*)::int AS files_count, 
        COALESCE(SUM((metadata->>'size')::bigint), 0)::bigint AS used_bytes 
      FROM storage.objects 
      GROUP BY bucket_id
      ORDER BY used_bytes DESC
    `);

    let totalFiles = 0;
    let totalBytes = 0;
    const buckets: StorageBucketStat[] = [];

    if (Array.isArray(bucketsRes)) {
      for (const row of bucketsRes) {
        const bId = String(row.bucket_id || 'general');
        const count = Number(row.files_count || 0);
        const bytes = Number(row.used_bytes || 0);

        totalFiles += count;
        totalBytes += bytes;

        buckets.push({
          bucketId: bId,
          nameAr: BUCKET_ARABIC_NAMES[bId] || bId,
          filesCount: count,
          usedBytes: bytes,
          usedFormatted: formatBytes(bytes),
          avgFileSizeFormatted: count > 0 ? formatBytes(bytes / count) : '0 B',
        });
      }
    }

    // Largest files
    const filesRes: any = await prisma.$queryRawUnsafe(`
      SELECT 
        id, 
        bucket_id, 
        name, 
        COALESCE((metadata->>'size')::bigint, 0)::bigint AS file_size,
        metadata->>'mimetype' AS mime_type,
        created_at
      FROM storage.objects
      ORDER BY file_size DESC
      LIMIT 15
    `);

    const largestFiles: StorageFileItem[] = [];
    if (Array.isArray(filesRes)) {
      for (const f of filesRes) {
        const sz = Number(f.file_size || 0);
        largestFiles.push({
          id: String(f.id),
          bucketId: String(f.bucket_id),
          name: String(f.name),
          fileSizeBytes: sz,
          fileSizeFormatted: formatBytes(sz),
          mimeType: String(f.mime_type || 'image/jpeg'),
          createdAt: f.created_at ? new Date(f.created_at).toISOString() : new Date().toISOString(),
        });
      }
    }

    return {
      success: true,
      buckets,
      largestFiles,
      totalFiles,
      totalBytes,
    };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل جلب تفاصيل التخزين' };
  }
}

/**
 * Fetch historical resource growth (last 7, 30, and 90 days) and compute time-to-full predictions.
 */
export async function getSystemResourcesHistoryAction(): Promise<{
  success: boolean;
  history?: SystemResourcesHistory;
  error?: string;
}> {
  try {
    await requireAdmin();

    const snapshots = await prisma.systemUsageSnapshot.findMany({
      orderBy: { recordedAt: 'asc' },
      take: 90,
    });

    const points: HistoryPoint[] = snapshots.map((s) => {
      const dbB = Number(s.databaseBytes);
      const stB = Number(s.storageBytes);
      return {
        date: s.recordedAt.toISOString().slice(0, 10),
        dbBytes: dbB,
        storageBytes: stB,
        dbMb: Number((dbB / (1024 * 1024)).toFixed(2)),
        storageMb: Number((stB / (1024 * 1024)).toFixed(2)),
      };
    });

    // If fewer than 2 snapshots, create current baseline point so charts can render
    if (points.length === 0) {
      const dbSizeRes: any = await prisma.$queryRawUnsafe(
        'SELECT pg_database_size(current_database())::bigint AS used_bytes'
      );
      const dbUsedBytes = dbSizeRes && dbSizeRes[0]?.used_bytes ? Number(dbSizeRes[0].used_bytes) : 20 * 1024 * 1024;
      const todayStr = new Date().toISOString().slice(0, 10);
      points.push({
        date: todayStr,
        dbBytes: dbUsedBytes,
        storageBytes: 42 * 1024 * 1024,
        dbMb: Number((dbUsedBytes / (1024 * 1024)).toFixed(2)),
        storageMb: 42.0,
      });
    }

    // Compute Growth
    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];
    const totalGrowthMb = Math.max(0, lastPoint.dbMb - firstPoint.dbMb);
    const daySpan = Math.max(1, points.length - 1);
    const avgDailyGrowthMb = Number((totalGrowthMb / daySpan).toFixed(2));

    // 7-day and 30-day growth
    const last7 = points.slice(-7);
    const growth7dMb = last7.length > 1 ? Number(Math.max(0, last7[last7.length - 1].dbMb - last7[0].dbMb).toFixed(2)) : 0;

    const last30 = points.slice(-30);
    const growth30dMb = last30.length > 1 ? Number(Math.max(0, last30[last30.length - 1].dbMb - last30[0].dbMb).toFixed(2)) : 0;

    // Time to 90% and 100% projections
    const currentDbMb = lastPoint.dbMb;
    const mbTo90 = Math.max(0, 450 - currentDbMb);
    const mbTo100 = Math.max(0, 500 - currentDbMb);

    let projectedDaysTo90: number | null = null;
    let projectedDaysTo100: number | null = null;
    let projectedDateFull: string | null = null;

    if (avgDailyGrowthMb > 0.01) {
      projectedDaysTo90 = Math.round(mbTo90 / avgDailyGrowthMb);
      projectedDaysTo100 = Math.round(mbTo100 / avgDailyGrowthMb);

      const fullDate = new Date();
      fullDate.setDate(fullDate.getDate() + projectedDaysTo100);
      projectedDateFull = fullDate.toLocaleDateString('ar-JO', { year: 'numeric', month: 'long', day: 'numeric' });
    }

    return {
      success: true,
      history: {
        snapshots: points,
        growth7dMb,
        growth30dMb,
        avgDailyGrowthMb,
        projectedDaysTo90,
        projectedDaysTo100,
        projectedDateFull,
      },
    };
  } catch (err: any) {
    return { success: false, error: err.message || 'فشل جلب سجل النمو' };
  }
}

/**
 * Scheduled Cron Job runner (executed every 6 hours or via /api/cron/system-resources)
 */
export async function runSystemResourcesCronCheckAction(): Promise<{
  success: boolean;
  message: string;
  dbUsedBytes?: number;
  storageUsedBytes?: number;
}> {
  try {
    const dbSizeRes: any = await prisma.$queryRawUnsafe(
      'SELECT pg_database_size(current_database())::bigint AS used_bytes'
    );
    const dbUsedBytes = dbSizeRes && dbSizeRes[0]?.used_bytes ? Number(dbSizeRes[0].used_bytes) : 0;

    let storageUsedBytes = 0;
    let totalStorageFiles = 0;
    try {
      const storageRes: any = await prisma.$queryRawUnsafe(`
        SELECT COUNT(*)::int AS files_count, COALESCE(SUM((metadata->>'size')::bigint), 0)::bigint AS used_bytes 
        FROM storage.objects
      `);
      if (storageRes && storageRes[0]) {
        storageUsedBytes = Number(storageRes[0].used_bytes || 0);
        totalStorageFiles = Number(storageRes[0].files_count || 0);
      }
    } catch {}

    const dbPct = (dbUsedBytes / DATABASE_LIMIT_BYTES) * 100;
    const storagePct = (storageUsedBytes / STORAGE_LIMIT_BYTES) * 100;

    // Trigger alerts if new threshold crossed
    await evaluateAndTriggerAlerts('DATABASE', 'قاعدة البيانات (Database)', dbUsedBytes, DATABASE_LIMIT_BYTES, dbPct);
    await evaluateAndTriggerAlerts('STORAGE', 'تخزين الصور والملفات (Storage)', storageUsedBytes, STORAGE_LIMIT_BYTES, storagePct);

    // Save daily snapshot
    await saveDailySnapshotIfNeeded(dbUsedBytes, storageUsedBytes, totalStorageFiles, '[]', '[]');

    return {
      success: true,
      message: 'تم فحص استهلاك الموارد وحفظ اللقطة اليومية بنجاح',
      dbUsedBytes,
      storageUsedBytes,
    };
  } catch (err: any) {
    console.error('Cron check error in runSystemResourcesCronCheckAction:', err);
    return { success: false, message: err.message || 'فشل الفحص المجدول' };
  }
}
