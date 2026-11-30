'use client';

import React, { useState, useEffect, useRef, useMemo, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  Boxes, Search, Barcode, Plus, Trash2, ArrowRight, 
  Save, CheckCircle2, AlertTriangle, AlertCircle, Clock, 
  FileText, Printer, Check, X, Loader2, Sparkles, Filter,
  HelpCircle, ChevronDown, RefreshCw, Calendar, Tag, Camera
} from 'lucide-react';
import { 
  searchCatalogProductsForInventoryAction,
  addInventoryCountItemAction,
  updateInventoryCountItemAction,
  removeInventoryCountItemAction,
  setInventoryCountStatusAction,
  approveInventoryCountAction
} from '@/actions/inventory-counts';
import { CameraBarcodeScannerModal } from '@/components/CameraBarcodeScannerModal';

interface EditorItem {
  id: string;
  productId: string | null;
  variantId: string | null;
  productNameSnapshot: string;
  barcodeSnapshot: string | null;
  categorySnapshot: string | null;
  variantSnapshot: string | null;
  imageUrlSnapshot: string | null;
  costPrice: number;
  salePrice: number;
  validQuantity: number;
  expiredQuantity: number;
  damagedQuantity: number;
  nearExpiryQuantity: number;
  expiryDate: string | null;
  batchDetails: string | null;
  notes: string | null;
  totalQuantity: number;
  totalCost: number;
  validCost: number;
  expiredLoss: number;
  damagedLoss: number;
  totalLoss: number;
  expectedSalesValue: number;
  grossPotentialProfit: number;
  profitAfterLosses: number;
  hasCostPrice: boolean;
}

interface EditableNumberCellProps {
  value: number;
  isDecimal?: boolean;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  className?: string;
  dataField: string;
  dataRowId: string;
  dir?: 'ltr' | 'rtl';
  title?: string;
  onCommit: (val: number) => void;
  onLiveChange?: (val: number) => void;
}

function EditableNumberCell({
  value,
  isDecimal = false,
  min = 0,
  max,
  step = 1,
  placeholder = '0',
  className = '',
  dataField,
  dataRowId,
  dir = 'ltr',
  title,
  onCommit,
  onLiveChange,
}: EditableNumberCellProps) {
  const [text, setText] = useState<string>(() => {
    if (value === 0 && isDecimal) return '';
    return value.toString();
  });
  const [isFocused, setIsFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync external value when not actively typing
  useEffect(() => {
    if (!isFocused) {
      if (value === 0 && isDecimal) {
        setText('');
      } else {
        setText(value.toString());
      }
    }
  }, [value, isFocused, isDecimal]);

  const commitValue = (rawString: string) => {
    let parsed = 0;
    if (isDecimal) {
      parsed = parseFloat(rawString) || 0;
    } else {
      parsed = parseInt(rawString, 10) || 0;
    }

    if (min !== undefined && parsed < min) parsed = min;
    if (max !== undefined && parsed > max) parsed = max;

    if (parsed === 0 && isDecimal) {
      setText('');
    } else {
      setText(parsed.toString());
    }
    onCommit(parsed);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;

    if (isDecimal) {
      // Allow empty string, numbers, and at most one decimal dot
      if (/^$|^\d*\.?\d*$/.test(val)) {
        setText(val);
        const num = parseFloat(val);
        if (!isNaN(num) && onLiveChange) {
          onLiveChange(num);
        }
      }
    } else {
      // Integers only
      if (/^$|^\d+$/.test(val)) {
        setText(val);
        const num = parseInt(val, 10);
        if (!isNaN(num) && onLiveChange) {
          onLiveChange(num);
        }
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitValue(text);

      // Navigate to the next input in the table
      const allInputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-nav-input="true"]'));
      const currentIndex = allInputs.indexOf(e.currentTarget);
      if (currentIndex !== -1 && currentIndex + 1 < allInputs.length) {
        const nextInput = allInputs[currentIndex + 1];
        nextInput.focus();
        nextInput.select();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const current = (isDecimal ? parseFloat(text) : parseInt(text, 10)) || 0;
      const inc = isDecimal ? (step || 0.25) : 1;
      const nextVal = current + inc;
      if (max === undefined || nextVal <= max) {
        const formatted = isDecimal ? nextVal.toFixed(3).replace(/\.?0+$/, '') : nextVal.toString();
        setText(formatted);
        commitValue(formatted);
        setTimeout(() => inputRef.current?.select(), 0);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const current = (isDecimal ? parseFloat(text) : parseInt(text, 10)) || 0;
      const dec = isDecimal ? (step || 0.25) : 1;
      const nextVal = Math.max(min, current - dec);
      const formatted = isDecimal ? nextVal.toFixed(3).replace(/\.?0+$/, '') : nextVal.toString();
      setText(formatted);
      commitValue(formatted);
      setTimeout(() => inputRef.current?.select(), 0);
    } else if (e.key === 'Escape') {
      setIsFocused(false);
      setText(value === 0 && isDecimal ? '' : value.toString());
      e.currentTarget.blur();
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode={isDecimal ? 'decimal' : 'numeric'}
      autoComplete="off"
      spellCheck={false}
      data-nav-input="true"
      data-field={dataField}
      data-row-id={dataRowId}
      value={text}
      onChange={handleChange}
      onFocus={(e) => {
        setIsFocused(true);
        e.target.select();
      }}
      onBlur={() => {
        setIsFocused(false);
        commitValue(text);
      }}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      title={title}
      dir={dir}
      className={`text-center font-mono font-black outline-none transition select-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${className}`}
    />
  );
}

export default function InventoryCountEditorClient({ initialCount }: { initialCount: any }) {
  const router = useRouter();
  const [count, setCount] = useState(initialCount);
  const [items, setItems] = useState<EditorItem[]>(initialCount.items || []);
  
  // Search & Barcode state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Camera Barcode Scanner state
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [scanToast, setScanToast] = useState<{ message: string; type: 'success' | 'warning' | 'error' } | null>(null);

  useEffect(() => {
    if (scanToast) {
      const timer = setTimeout(() => setScanToast(null), 4500);
      return () => clearTimeout(timer);
    }
  }, [scanToast]);
  
  // Table filters & sorting
  const [tableFilter, setTableFilter] = useState<'ALL' | 'EXPIRED' | 'DAMAGED' | 'NEAR_EXPIRY' | 'NO_COST'>('ALL');
  const [tableSearch, setTableSearch] = useState('');

  // Auto-save state
  const [saveStatus, setSaveStatus] = useState<'SAVED' | 'SAVING' | 'ERROR'>('SAVED');
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);

  // Approval Modal
  const [isApproveOpen, setIsApproveOpen] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [approvalError, setApprovalError] = useState('');

  // Focus search input on mount
  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  // Debounced search for catalog products
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await searchCatalogProductsForInventoryAction(q);
        if (res.success) {
          setSearchResults(res.products || []);
        }
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Recalculate full summary
  const summary = useMemo(() => {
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
    let missingCost = 0;

    for (const it of items) {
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
      if (!it.hasCostPrice) missingCost += 1;
    }

    return {
      distinctProductsCount: items.length,
      totalQuantity: totalQty,
      totalValidQuantity: totalValid,
      totalExpiredQuantity: totalExpired,
      totalDamagedQuantity: totalDamaged,
      totalNearExpiryQuantity: totalNearExpiry,
      totalCostValue: Number(totalCostVal.toFixed(3)),
      validCostValue: Number(validCostVal.toFixed(3)),
      totalLossesValue: Number(totalLossVal.toFixed(3)),
      expectedSalesValue: Number(expectedSalesVal.toFixed(3)),
      grossPotentialProfit: Number(grossProfitVal.toFixed(3)),
      profitAfterLosses: Number(netProfitVal.toFixed(3)),
      missingCostCount: missingCost,
    };
  }, [items]);

  // Filtered Items in table
  const filteredItems = useMemo(() => {
    return items.filter(it => {
      if (tableFilter === 'EXPIRED' && it.expiredQuantity <= 0) return false;
      if (tableFilter === 'DAMAGED' && it.damagedQuantity <= 0) return false;
      if (tableFilter === 'NEAR_EXPIRY' && it.nearExpiryQuantity <= 0) return false;
      if (tableFilter === 'NO_COST' && it.hasCostPrice) return false;

      if (tableSearch.trim()) {
        const q = tableSearch.trim().toLowerCase();
        const matchesName = it.productNameSnapshot.toLowerCase().includes(q);
        const matchesBarcode = it.barcodeSnapshot?.toLowerCase().includes(q) || false;
        const matchesCategory = it.categorySnapshot?.toLowerCase().includes(q) || false;
        const matchesVariant = it.variantSnapshot?.toLowerCase().includes(q) || false;
        return matchesName || matchesBarcode || matchesCategory || matchesVariant;
      }
      return true;
    });
  }, [items, tableFilter, tableSearch]);

  // Camera Barcode Scanning Handler
  const handleCameraScan = async (scannedCode: string) => {
    const code = scannedCode.trim();
    if (!code) return;

    // 1. Check if already exists in table
    const existing = items.find(it => 
      it.barcodeSnapshot && it.barcodeSnapshot.trim().toLowerCase() === code.toLowerCase()
    );

    if (existing) {
      const newValid = existing.validQuantity + 1;
      await handleUpdateItem(existing.id, { validQuantity: newValid }, true);
      setHighlightedItemId(existing.id);
      setScanToast({
        message: `✅ تم العثور على الصنف "${existing.productNameSnapshot}" وزيادة كميته إلى ${newValid} قطعة`,
        type: 'success'
      });
      
      const row = document.getElementById(`row-${existing.id}`);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => {
          const input = row.querySelector<HTMLInputElement>('input[data-field="validQuantity"]');
          if (input) {
            input.focus();
            input.select();
          }
        }, 150);
      }
      return;
    }

    // 2. Not in table: search catalog by barcode
    setSaveStatus('SAVING');
    setScanToast({
      message: `🔍 جاري البحث عن الباركود (${code}) في كتالوج المتجر...`,
      type: 'warning'
    });

    try {
      const res = await searchCatalogProductsForInventoryAction(code);
      if (res.success && res.products && res.products.length > 0) {
        const exactMatch = res.products.find(p => p.barcode?.trim().toLowerCase() === code.toLowerCase()) || res.products[0];
        await handleAddProduct(exactMatch);
        setScanToast({
          message: `✅ تم إدراج الصنف "${exactMatch.nameAr}" في الجرد الفعلي`,
          type: 'success'
        });
      } else {
        setScanToast({
          message: `⚠️ الباركود (${code}) غير مسجل في كتالوج المتجر`,
          type: 'error'
        });
      }
    } catch (err: any) {
      console.error('Camera scan catalog search error:', err);
      setScanToast({
        message: `❌ تعذر فحص الباركود، يرجى المحاولة مرة أخرى`,
        type: 'error'
      });
    }
  };

  // Handle Barcode Scan / Enter Key in Search Input
  const handleSearchKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const code = searchQuery.trim();
      if (!code) return;

      // 1. Check if already exists in table
      const existing = items.find(it => 
        (it.barcodeSnapshot && it.barcodeSnapshot.trim() === code) ||
        it.productNameSnapshot.toLowerCase() === code.toLowerCase()
      );

      if (existing) {
        setHighlightedItemId(existing.id);
        setSearchQuery('');
        setSearchResults([]);
        const row = document.getElementById(`row-${existing.id}`);
        if (row) {
          row.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => {
            const input = row.querySelector<HTMLInputElement>('input[data-field="validQuantity"]');
            if (input) {
              input.focus();
              input.select();
            }
          }, 150);
        }
        return;
      }

      // 2. If single search result, add it directly!
      if (searchResults.length === 1) {
        handleAddProduct(searchResults[0]);
        return;
      }

      // 3. Exact search match
      const exactMatch = searchResults.find(p => p.barcode === code);
      if (exactMatch) {
        handleAddProduct(exactMatch);
      }
    }
  };

  // Add Product to Inventory
  const handleAddProduct = async (prod: any) => {
    setSearchQuery('');
    setSearchResults([]);
    setSearchError('');
    setSaveStatus('SAVING');

    try {
      const res = await addInventoryCountItemAction(count.id, {
        productId: prod.productId || undefined,
        variantId: prod.variantId || undefined,
        productName: prod.nameAr,
        barcode: prod.barcode || undefined,
        category: prod.category || undefined,
        variantName: prod.variantName || undefined,
        imageUrl: prod.imageUrl || undefined,
        costPrice: prod.costPriceJod || 0,
        salePrice: prod.salePriceJod || 0,
        validQuantity: 1, // Start with 1 piece
      });

      if (res.success) {
        if (res.alreadyExists && res.existingItemId) {
          setHighlightedItemId(res.existingItemId);
          const row = document.getElementById(`row-${res.existingItemId}`);
          if (row) {
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setTimeout(() => {
              const input = row.querySelector<HTMLInputElement>('input[data-field="validQuantity"]');
              if (input) {
                input.focus();
                input.select();
              }
            }, 150);
          }
          setSaveStatus('SAVED');
        } else if (res.item) {
          const cost = Number(res.item.costPriceSnapshot || 0);
          const sale = Number(res.item.salePriceSnapshot || 0);
          const valid = res.item.validQuantity || 1;
          const newItem: EditorItem = {
            id: res.item.id,
            productId: res.item.productId,
            variantId: res.item.variantId,
            productNameSnapshot: res.item.productNameSnapshot,
            barcodeSnapshot: res.item.barcodeSnapshot,
            categorySnapshot: res.item.categorySnapshot,
            variantSnapshot: res.item.variantSnapshot,
            imageUrlSnapshot: res.item.imageUrlSnapshot,
            costPrice: cost,
            salePrice: sale,
            validQuantity: valid,
            expiredQuantity: 0,
            damagedQuantity: 0,
            nearExpiryQuantity: 0,
            expiryDate: null,
            batchDetails: null,
            notes: null,
            totalQuantity: valid,
            totalCost: Number((valid * cost).toFixed(3)),
            validCost: Number((valid * cost).toFixed(3)),
            expiredLoss: 0,
            damagedLoss: 0,
            totalLoss: 0,
            expectedSalesValue: Number((valid * sale).toFixed(3)),
            grossPotentialProfit: Number(((valid * sale) - (valid * cost)).toFixed(3)),
            profitAfterLosses: Number(((valid * sale) - (valid * cost)).toFixed(3)),
            hasCostPrice: cost > 0,
          };

          setItems(prev => [newItem, ...prev]);
          setHighlightedItemId(newItem.id);
          setSaveStatus('SAVED');

          setTimeout(() => {
            const row = document.getElementById(`row-${newItem.id}`);
            if (row) {
              row.scrollIntoView({ behavior: 'smooth', block: 'center' });
              const input = row.querySelector<HTMLInputElement>('input[data-field="validQuantity"]');
              if (input) {
                input.focus();
                input.select();
              }
            }
          }, 150);
        }
      } else {
        setSearchError(res.error || 'فشل إضافة الصنف');
        setSaveStatus('ERROR');
      }
    } catch (err: any) {
      setSearchError(err.message || 'حدث خطأ');
      setSaveStatus('ERROR');
    } finally {
      searchInputRef.current?.focus();
    }
  };

  // Update item field locally and save to server
  const handleUpdateItem = async (
    itemId: string, 
    fields: Partial<EditorItem>, 
    saveToServerNow: boolean = true
  ) => {
    setSaveStatus('SAVING');

    setItems(prev => prev.map(it => {
      if (it.id !== itemId) return it;

      const merged = { ...it, ...fields };
      const valid = Math.max(0, Number(merged.validQuantity || 0));
      const expired = Math.max(0, Number(merged.expiredQuantity || 0));
      const damaged = Math.max(0, Number(merged.damagedQuantity || 0));
      const nearExpiry = Math.max(0, Math.min(valid, Number(merged.nearExpiryQuantity || 0)));
      const cost = Math.max(0, Number(merged.costPrice || 0));
      const sale = Math.max(0, Number(merged.salePrice || 0));

      const totalQty = valid + expired + damaged;
      const totalCost = Number((totalQty * cost).toFixed(3));
      const validCost = Number((valid * cost).toFixed(3));
      const expiredLoss = Number((expired * cost).toFixed(3));
      const damagedLoss = Number((damaged * cost).toFixed(3));
      const totalLoss = Number((expiredLoss + damagedLoss).toFixed(3));
      const expectedSalesValue = Number((valid * sale).toFixed(3));
      const grossPotentialProfit = Number((expectedSalesValue - validCost).toFixed(3));
      const profitAfterLosses = Number((grossPotentialProfit - totalLoss).toFixed(3));

      return {
        ...merged,
        validQuantity: valid,
        expiredQuantity: expired,
        damagedQuantity: damaged,
        nearExpiryQuantity: nearExpiry,
        costPrice: cost,
        salePrice: sale,
        totalQuantity: totalQty,
        totalCost,
        validCost,
        expiredLoss,
        damagedLoss,
        totalLoss,
        expectedSalesValue,
        grossPotentialProfit,
        profitAfterLosses,
        hasCostPrice: cost > 0,
      };
    }));

    if (saveToServerNow) {
      try {
        await updateInventoryCountItemAction(itemId, fields);
        setSaveStatus('SAVED');
      } catch (err) {
        console.error('Save item error:', err);
        setSaveStatus('ERROR');
      }
    }
  };

  // Remove Item
  const handleRemoveItem = async (itemId: string, name: string) => {
    if (!confirm(`هل أنت متأكد من حذف "${name}" من مسودة الجرد؟`)) {
      return;
    }
    setSaveStatus('SAVING');
    try {
      const res = await removeInventoryCountItemAction(itemId);
      if (res.success) {
        setItems(prev => prev.filter(it => it.id !== itemId));
        setSaveStatus('SAVED');
      } else {
        alert(res.error || 'فشل حذف الصنف');
        setSaveStatus('ERROR');
      }
    } catch (err: any) {
      alert(err.message || 'حدث خطأ');
      setSaveStatus('ERROR');
    }
  };

  // Move to IN_REVIEW
  const handleSetInReview = async () => {
    try {
      setSaveStatus('SAVING');
      const res = await setInventoryCountStatusAction(count.id, 'IN_REVIEW');
      if (res.success) {
        setCount((prev: any) => ({ ...prev, status: 'IN_REVIEW' }));
        setSaveStatus('SAVED');
        alert('تم تحويل سجل الجرد إلى قيد المراجعة بنجاح.');
      }
    } catch (err: any) {
      alert(err.message);
      setSaveStatus('ERROR');
    }
  };

  // Move to APPROVED
  const handleApprove = async () => {
    if (summary.missingCostCount > 0) {
      setApprovalError(`يوجد ${summary.missingCostCount} صنف بدون سعر تكلفة. لا يمكن الاعتماد النهائي قبل تحديد سعر التكلفة لتقييم الموجودات بدقة.`);
      return;
    }
    setIsApproving(true);
    setApprovalError('');

    try {
      const res = await approveInventoryCountAction(count.id);
      if (res.success) {
        setIsApproveOpen(false);
        router.push(`/admin/inventory-counts/${count.id}`);
      } else {
        setApprovalError(res.error || 'فشل اعتماد الجرد');
      }
    } catch (err: any) {
      setApprovalError(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsApproving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-[1500px] mx-auto px-4 sm:px-6 py-6 pb-24" dir="rtl">
      {/* Top Header & Breadcrumbs */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-5 rounded-3xl border border-zinc-200/80 shadow-xs">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/inventory-counts"
            className="p-2.5 rounded-2xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition"
            title="الرجوع لسجلات الجرد"
          >
            <ArrowRight className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-xs bg-zinc-100 px-2 py-0.5 rounded text-zinc-800 border border-zinc-200">
                {count.referenceNumber}
              </span>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                <Clock className="w-3 h-3 text-amber-600" />
                <span>مسودة عدّ نشطة</span>
              </span>
              <div className="text-[11px] font-bold text-zinc-400">
                {saveStatus === 'SAVED' && (
                  <span className="text-emerald-600 flex items-center gap-1 font-mono">
                    <Check className="w-3 h-3" /> تم الحفظ تلقائياً
                  </span>
                )}
                {saveStatus === 'SAVING' && (
                  <span className="text-amber-600 flex items-center gap-1 font-mono animate-pulse">
                    <RefreshCw className="w-3 h-3 animate-spin" /> جارٍ الحفظ...
                  </span>
                )}
                {saveStatus === 'ERROR' && (
                  <span className="text-rose-600 flex items-center gap-1 font-mono">
                    <AlertCircle className="w-3 h-3" /> تعذر الحفظ
                  </span>
                )}
              </div>
            </div>
            <h1 className="text-xl sm:text-2xl font-heading font-black text-zinc-900 mt-1">
              {count.title}
            </h1>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center flex-wrap gap-2.5 shrink-0">
          <Link
            href={`/admin/inventory-counts/${count.id}/reports`}
            className="px-4 py-2.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 font-bold text-xs transition flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4 text-zinc-500" />
            <span>معاينة الكشوفات (PDF)</span>
          </Link>

          <button
            onClick={handleSetInReview}
            className="px-4 py-2.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-xs transition cursor-pointer flex items-center gap-1.5"
          >
            <Clock className="w-4 h-4 text-blue-600" />
            <span>تحويل للمراجعة</span>
          </button>

          <button
            onClick={() => {
              setApprovalError('');
              setIsApproveOpen(true);
            }}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-bold text-xs shadow-md shadow-emerald-600/25 active:scale-95 transition cursor-pointer flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>اعتماد وتثبيت الجرد نهائياً</span>
          </button>
        </div>
      </div>

      {/* Live Financial & Quantities Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total Items */}
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-3.5 shadow-xs">
          <span className="text-[11px] font-bold text-zinc-500 block mb-1">المنتجات والقطع</span>
          <div className="font-mono font-black text-xl text-zinc-900">
            {summary.distinctProductsCount} <span className="text-xs font-normal text-zinc-400">صنف</span>
          </div>
          <div className="text-[11px] font-mono text-zinc-600 mt-1">
            إجمالي {summary.totalQuantity} قطعة
          </div>
        </div>

        {/* Valid vs Losses */}
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-3.5 shadow-xs">
          <span className="text-[11px] font-bold text-zinc-500 block mb-1">حالة القطع</span>
          <div className="font-mono font-black text-xl text-emerald-700">
            {summary.totalValidQuantity} <span className="text-xs font-normal text-emerald-500">صالحة</span>
          </div>
          <div className="text-[10px] text-zinc-500 mt-1 flex items-center gap-1.5">
            <span className="text-rose-600 font-bold">{summary.totalExpiredQuantity} منتهية</span>
            <span>•</span>
            <span className="text-amber-600 font-bold">{summary.totalDamagedQuantity} تالفة</span>
          </div>
        </div>

        {/* Total Cost Value */}
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-3.5 shadow-xs bg-zinc-50/40">
          <span className="text-[11px] font-bold text-zinc-500 block mb-1">إجمالي تكلفة الموجودات</span>
          <div className="font-mono font-black text-xl text-zinc-900">
            {summary.totalCostValue.toFixed(3)} <span className="text-xs font-normal text-zinc-500">د.أ</span>
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            صالحة: {summary.validCostValue.toFixed(3)} د.أ
          </div>
        </div>

        {/* Total Estimated Losses */}
        <div className="bg-white border border-rose-200/80 rounded-2xl p-3.5 shadow-xs bg-rose-50/20">
          <span className="text-[11px] font-bold text-rose-800 block mb-1">الخسائر التقديرية</span>
          <div className="font-mono font-black text-xl text-rose-600">
            {summary.totalLossesValue.toFixed(3)} <span className="text-xs font-normal text-rose-400">د.أ</span>
          </div>
          <div className="text-[11px] text-rose-700/80 mt-1">
            خسارة المنتهي والتالف بالتكلفة
          </div>
        </div>

        {/* Potential Sales Value */}
        <div className="bg-white border border-emerald-200/80 rounded-2xl p-3.5 shadow-xs bg-emerald-50/20">
          <span className="text-[11px] font-bold text-emerald-800 block mb-1">القيمة البيعية المتوقعة</span>
          <div className="font-mono font-black text-xl text-emerald-700">
            {summary.expectedSalesValue.toFixed(3)} <span className="text-xs font-normal text-emerald-500">د.أ</span>
          </div>
          <div className="text-[11px] text-emerald-800/80 mt-1">
            ربح إجمالي محتمل: +{summary.grossPotentialProfit.toFixed(3)} د.أ
          </div>
        </div>

        {/* Net Profit After Losses */}
        <div className="bg-white border border-pink-200/80 rounded-2xl p-3.5 shadow-xs bg-pink-50/20">
          <span className="text-[11px] font-bold text-[#E6007E] block mb-1">صافي الربح بعد الخسائر</span>
          <div className="font-mono font-black text-xl text-[#E6007E]">
            {summary.profitAfterLosses.toFixed(3)} <span className="text-xs font-normal text-pink-400">د.أ</span>
          </div>
          <div className="text-[11px] text-zinc-500 mt-1">
            {summary.missingCostCount > 0 ? (
              <span className="text-amber-600 font-bold">⚠️ {summary.missingCostCount} صنف بدون تكلفة</span>
            ) : (
              <span className="text-emerald-600 font-bold">✓ كافة التكاليف مكتملة</span>
            )}
          </div>
        </div>
      </div>

      {/* Barcode & Product Search Input Box */}
      <div className="bg-white border-2 border-zinc-200 focus-within:border-[#E6007E] rounded-3xl p-4 shadow-sm transition-all relative">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex items-center gap-2 text-zinc-700 font-bold text-xs shrink-0">
            <Barcode className="w-5 h-5 text-[#E6007E]" />
            <span>قارئ الباركود أو اسم المنتج:</span>
          </div>

          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="امسح الباركود باستخدام القارئ أو الكاميرا، أو اكتب اسم المنتج والـ SKU ثم اضغط Enter..."
              className="w-full h-12 pr-10 pl-10 text-sm font-bold bg-zinc-50/60 focus:bg-white rounded-2xl border border-zinc-200 focus:border-[#E6007E] focus:outline-none transition shadow-inner"
            />
            {isSearching && (
              <Loader2 className="w-4 h-4 text-[#E6007E] animate-spin absolute left-3.5 top-1/2 -translate-y-1/2" />
            )}
            {searchQuery && !isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Quick Camera Barcode Scan Button */}
          <button
            type="button"
            onClick={() => setIsCameraOpen(true)}
            className="h-12 px-5 rounded-2xl bg-gradient-to-r from-[#E6007E] to-[#C4006B] text-white font-black text-xs flex items-center justify-center gap-2 shadow-md shadow-pink-600/25 hover:shadow-lg hover:brightness-105 active:scale-95 transition cursor-pointer shrink-0"
            title="فتح كاميرا الهاتف أو اللابتوب لقراءة الباركود فورياً"
          >
            <Camera className="w-5 h-5 animate-pulse text-white" />
            <span>مسح بالكاميرا</span>
          </button>
        </div>

        {/* Real-time Scan Toast / Notification */}
        {scanToast && (
          <div className={`mt-3 p-3 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 shadow-xs transition-all ${
            scanToast.type === 'success' ? 'bg-emerald-50 text-emerald-950 border border-emerald-300' :
            scanToast.type === 'warning' ? 'bg-amber-50 text-amber-950 border border-amber-300' :
            'bg-rose-50 text-rose-950 border border-rose-300'
          }`}>
            <div className="flex items-center gap-2">
              {scanToast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
              {scanToast.type === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />}
              {scanToast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />}
              <span>{scanToast.message}</span>
            </div>
            <button 
              type="button"
              onClick={() => setScanToast(null)} 
              className="p-1 hover:bg-black/5 rounded-lg text-zinc-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {searchError && (
          <div className="mt-2 text-xs font-bold text-rose-600 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4" />
            <span>{searchError}</span>
          </div>
        )}

        {/* Live Search Results Dropdown */}
        {searchResults.length > 0 && (
          <div className="absolute z-30 right-4 left-4 top-full mt-2 bg-white rounded-2xl shadow-2xl border border-zinc-200 max-h-80 overflow-y-auto divide-y divide-zinc-100">
            <div className="p-2.5 bg-zinc-50 text-[11px] font-bold text-zinc-500 flex items-center justify-between">
              <span>نتائج البحث ({searchResults.length} صنف متطابق) - انقر لاختيار الصنف وإضافته للجرد:</span>
              <span className="text-[#E6007E]">أو اضغط Enter لاختيار أول نتيجة</span>
            </div>
            {searchResults.map((prod, idx) => {
              const alreadyInList = items.some(it => 
                (it.variantId && it.variantId === prod.variantId) ||
                (it.barcodeSnapshot && it.barcodeSnapshot === prod.barcode)
              );

              return (
                <div
                  key={`${prod.productId}-${prod.variantId || idx}`}
                  onClick={() => handleAddProduct(prod)}
                  className={`p-3 hover:bg-pink-50/50 flex items-center justify-between gap-3 cursor-pointer transition ${
                    alreadyInList ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-zinc-100 border border-zinc-200 overflow-hidden shrink-0 flex items-center justify-center">
                      {prod.imageUrl ? (
                        <img src={prod.imageUrl} alt={prod.nameAr} className="w-full h-full object-cover" />
                      ) : (
                        <Boxes className="w-5 h-5 text-zinc-400" />
                      )}
                    </div>
                    <div>
                      <div className="font-bold text-xs text-zinc-900 flex items-center gap-2">
                        <span>{prod.nameAr}</span>
                        {prod.variantName && prod.variantName !== 'قياسي' && (
                          <span className="text-[10px] bg-zinc-100 text-zinc-700 px-1.5 py-0.5 rounded font-sans border border-zinc-200">
                            {prod.variantName}
                          </span>
                        )}
                        {alreadyInList && (
                          <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded font-bold">
                            مضاف مسبقاً بالجرد
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 flex items-center gap-2 mt-0.5 font-mono">
                        <span>الباركود: {prod.barcode || 'لا يوجد'}</span>
                        <span>•</span>
                        <span className="font-sans text-zinc-400">التصنيف: {prod.category}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 font-mono text-xs">
                    <div className="text-left">
                      <div className="text-zinc-500 text-[10px]">التكلفة</div>
                      <div className={`font-black ${prod.costPriceJod <= 0 ? 'text-rose-600' : 'text-zinc-900'}`}>
                        {prod.costPriceJod.toFixed(3)} د.أ
                      </div>
                    </div>
                    <div className="text-left">
                      <div className="text-zinc-500 text-[10px]">البيع</div>
                      <div className="font-black text-emerald-700">
                        {prod.salePriceJod.toFixed(3)} د.أ
                      </div>
                    </div>
                    <button
                      type="button"
                      className="px-3 py-1.5 rounded-xl bg-[#E6007E] text-white font-bold text-xs hover:bg-[#c2006a] transition shadow-xs"
                    >
                      {alreadyInList ? 'انتقال للصنف' : '+ إضافة للعدّ'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Items Table Section */}
      <div className="bg-white border border-zinc-200/80 rounded-3xl p-5 shadow-xs space-y-4">
        {/* Table Filter Tabs and Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
          <div className="flex items-center gap-1.5 p-1 bg-zinc-100/80 rounded-xl overflow-x-auto text-xs">
            <button
              onClick={() => setTableFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg font-bold transition shrink-0 cursor-pointer ${
                tableFilter === 'ALL' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-600'
              }`}
            >
              جميع الأصناف ({items.length})
            </button>
            <button
              onClick={() => setTableFilter('EXPIRED')}
              className={`px-3 py-1.5 rounded-lg font-bold transition shrink-0 cursor-pointer ${
                tableFilter === 'EXPIRED' ? 'bg-rose-100 text-rose-900 shadow-xs' : 'text-zinc-600'
              }`}
            >
              المنتهية ({items.filter(x => x.expiredQuantity > 0).length})
            </button>
            <button
              onClick={() => setTableFilter('DAMAGED')}
              className={`px-3 py-1.5 rounded-lg font-bold transition shrink-0 cursor-pointer ${
                tableFilter === 'DAMAGED' ? 'bg-amber-100 text-amber-900 shadow-xs' : 'text-zinc-600'
              }`}
            >
              التالفة ({items.filter(x => x.damagedQuantity > 0).length})
            </button>
            <button
              onClick={() => setTableFilter('NEAR_EXPIRY')}
              className={`px-3 py-1.5 rounded-lg font-bold transition shrink-0 cursor-pointer ${
                tableFilter === 'NEAR_EXPIRY' ? 'bg-purple-100 text-purple-900 shadow-xs' : 'text-zinc-600'
              }`}
            >
              القريبة من الانتهاء ({items.filter(x => x.nearExpiryQuantity > 0).length})
            </button>
            <button
              onClick={() => setTableFilter('NO_COST')}
              className={`px-3 py-1.5 rounded-lg font-bold transition shrink-0 cursor-pointer ${
                tableFilter === 'NO_COST' ? 'bg-rose-100 text-rose-900 shadow-xs' : 'text-zinc-600'
              }`}
            >
              بدون تكلفة ({summary.missingCostCount})
            </button>
          </div>

          <div className="relative min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tableSearch}
              onChange={e => setTableSearch(e.target.value)}
              placeholder="تصفية الأصناف بالجدول..."
              className="w-full h-9 pr-8 pl-3 text-xs font-bold rounded-xl border border-zinc-200 bg-zinc-50 focus:bg-white focus:outline-none focus:border-[#E6007E]"
            />
          </div>
        </div>

        {/* Empty state */}
        {filteredItems.length === 0 ? (
          <div className="text-center py-12 px-4 border-2 border-dashed border-zinc-200 rounded-2xl bg-zinc-50/50">
            <Boxes className="w-12 h-12 text-zinc-300 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-zinc-800 mb-1">
              {items.length === 0 ? 'قائمة الجرد فارغة حالياً' : 'لا توجد نتائج تطابق الفلتر المحدد'}
            </h3>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto">
              {items.length === 0 
                ? 'امسح باركود المنتج بواسطة قارئ الباركود، أو ابحث باسم المنتج أعلاه للبدء بالعدّ.'
                : 'قم بتغيير خيارات التصفية أو البحث لعرض باقي المنتجات.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-5 sm:mx-0">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500 font-bold bg-zinc-50/80">
                  <th className="py-3 px-3">المنتج والدرجة</th>
                  <th className="py-3 px-3">الباركود</th>
                  <th className="py-3 px-2 text-center w-24">سعر التكلفة</th>
                  <th className="py-3 px-2 text-center w-24">سعر البيع</th>
                  <th className="py-3 px-2 text-center w-20">صالحة</th>
                  <th className="py-3 px-2 text-center w-20">منتهية</th>
                  <th className="py-3 px-2 text-center w-20">تالفة</th>
                  <th className="py-3 px-2 text-center w-20">قريبة الانتهاء</th>
                  <th className="py-3 px-2 text-center w-28">تاريخ الانتهاء</th>
                  <th className="py-3 px-2 text-center">إجمالي القطع</th>
                  <th className="py-3 px-2 text-center">إجمالي التكلفة</th>
                  <th className="py-3 px-2 text-center">القيمة البيعية</th>
                  <th className="py-3 px-2 text-center">الخسارة</th>
                  <th className="py-3 px-2 text-center w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredItems.map((it) => {
                  const isHighlighted = highlightedItemId === it.id;

                  return (
                    <tr
                      id={`row-${it.id}`}
                      key={it.id}
                      className={`hover:bg-zinc-50/90 transition-colors ${
                        isHighlighted ? 'bg-pink-100/40 ring-2 ring-[#E6007E] rounded-xl' : ''
                      }`}
                    >
                      {/* Product Name & Image */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-lg bg-zinc-100 border border-zinc-200 overflow-hidden shrink-0 flex items-center justify-center">
                            {it.imageUrlSnapshot ? (
                              <img src={it.imageUrlSnapshot} alt={it.productNameSnapshot} className="w-full h-full object-cover" />
                            ) : (
                              <Boxes className="w-4 h-4 text-zinc-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-zinc-900 line-clamp-1">{it.productNameSnapshot}</div>
                            <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 mt-0.5">
                              {it.variantSnapshot && it.variantSnapshot !== 'قياسي' && (
                                <span className="bg-zinc-100 text-zinc-700 px-1.5 py-0.2 rounded font-sans border border-zinc-200">
                                  {it.variantSnapshot}
                                </span>
                              )}
                              <span>{it.categorySnapshot || 'عام'}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Barcode */}
                      <td className="py-3 px-3 font-mono text-[11px] text-zinc-600 whitespace-nowrap">
                        {it.barcodeSnapshot || '—'}
                      </td>

                      {/* Cost Price */}
                      <td className="py-2 px-2 text-center">
                        <EditableNumberCell
                          value={it.costPrice}
                          isDecimal={true}
                          min={0}
                          step={0.05}
                          placeholder="0.000"
                          dataField="costPrice"
                          dataRowId={it.id}
                          className={`w-20 h-8 px-1.5 rounded-lg border text-xs ${
                            it.costPrice <= 0
                              ? 'border-rose-400 bg-rose-50 text-rose-900 focus:border-rose-600'
                              : 'border-zinc-200 bg-white text-zinc-900 focus:border-[#E6007E]'
                          }`}
                          onCommit={(val) => handleUpdateItem(it.id, { costPrice: val }, true)}
                          onLiveChange={(val) => handleUpdateItem(it.id, { costPrice: val }, false)}
                        />
                      </td>

                      {/* Sale Price */}
                      <td className="py-2 px-2 text-center">
                        <EditableNumberCell
                          value={it.salePrice}
                          isDecimal={true}
                          min={0}
                          step={0.25}
                          placeholder="0.000"
                          dataField="salePrice"
                          dataRowId={it.id}
                          className="w-20 h-8 px-1.5 rounded-lg border border-zinc-200 bg-white text-emerald-900 focus:border-emerald-600 text-xs"
                          onCommit={(val) => handleUpdateItem(it.id, { salePrice: val }, true)}
                          onLiveChange={(val) => handleUpdateItem(it.id, { salePrice: val }, false)}
                        />
                      </td>

                      {/* Valid Quantity */}
                      <td className="py-2 px-2 text-center">
                        <EditableNumberCell
                          value={it.validQuantity}
                          isDecimal={false}
                          min={0}
                          step={1}
                          placeholder="0"
                          dataField="validQuantity"
                          dataRowId={it.id}
                          className="w-16 h-8 px-1 rounded-lg border-2 border-emerald-400 bg-emerald-50/50 text-emerald-950 focus:border-emerald-600 text-xs"
                          onCommit={(val) => handleUpdateItem(it.id, { validQuantity: val }, true)}
                          onLiveChange={(val) => handleUpdateItem(it.id, { validQuantity: val }, false)}
                        />
                      </td>

                      {/* Expired Quantity */}
                      <td className="py-2 px-2 text-center">
                        <EditableNumberCell
                          value={it.expiredQuantity}
                          isDecimal={false}
                          min={0}
                          step={1}
                          placeholder="0"
                          dataField="expiredQuantity"
                          dataRowId={it.id}
                          className={`w-16 h-8 px-1 rounded-lg border text-xs ${
                            it.expiredQuantity > 0
                              ? 'border-2 border-rose-400 bg-rose-50 text-rose-900 focus:border-rose-600'
                              : 'border-zinc-200 bg-white text-zinc-600 focus:border-zinc-400'
                          }`}
                          onCommit={(val) => handleUpdateItem(it.id, { expiredQuantity: val }, true)}
                          onLiveChange={(val) => handleUpdateItem(it.id, { expiredQuantity: val }, false)}
                        />
                      </td>

                      {/* Damaged Quantity */}
                      <td className="py-2 px-2 text-center">
                        <EditableNumberCell
                          value={it.damagedQuantity}
                          isDecimal={false}
                          min={0}
                          step={1}
                          placeholder="0"
                          dataField="damagedQuantity"
                          dataRowId={it.id}
                          className={`w-16 h-8 px-1 rounded-lg border text-xs ${
                            it.damagedQuantity > 0
                              ? 'border-2 border-amber-400 bg-amber-50 text-amber-900 focus:border-amber-600'
                              : 'border-zinc-200 bg-white text-zinc-600 focus:border-zinc-400'
                          }`}
                          onCommit={(val) => handleUpdateItem(it.id, { damagedQuantity: val }, true)}
                          onLiveChange={(val) => handleUpdateItem(it.id, { damagedQuantity: val }, false)}
                        />
                      </td>

                      {/* Near Expiry Quantity (sub-quantity of valid) */}
                      <td className="py-2 px-2 text-center">
                        <EditableNumberCell
                          value={it.nearExpiryQuantity}
                          isDecimal={false}
                          min={0}
                          max={it.validQuantity}
                          step={1}
                          placeholder="0"
                          title="جزء من الكمية الصالحة (لا يُجمع مرتين)"
                          dataField="nearExpiryQuantity"
                          dataRowId={it.id}
                          className="w-16 h-8 px-1 rounded-lg border border-purple-300 bg-purple-50/40 text-purple-900 focus:border-purple-600 text-xs"
                          onCommit={(val) => handleUpdateItem(it.id, { nearExpiryQuantity: val }, true)}
                          onLiveChange={(val) => handleUpdateItem(it.id, { nearExpiryQuantity: val }, false)}
                        />
                      </td>

                      {/* Expiry Date */}
                      <td className="py-2 px-2 text-center whitespace-nowrap">
                        <input
                          type="date"
                          value={it.expiryDate ? it.expiryDate.slice(0, 10) : ''}
                          onChange={e => handleUpdateItem(it.id, { expiryDate: e.target.value || null }, true)}
                          className="h-8 px-2 text-[11px] font-mono rounded-lg border border-zinc-200 bg-white text-zinc-700 outline-none focus:border-[#E6007E]"
                        />
                      </td>

                      {/* Total Pieces */}
                      <td className="py-3 px-2 text-center font-mono font-black text-zinc-900">
                        {it.totalQuantity}
                      </td>

                      {/* Total Cost */}
                      <td className="py-3 px-2 text-center font-mono font-bold text-zinc-900 whitespace-nowrap">
                        {it.totalCost.toFixed(3)}
                      </td>

                      {/* Sale Value */}
                      <td className="py-3 px-2 text-center font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {it.expectedSalesValue.toFixed(3)}
                      </td>

                      {/* Losses */}
                      <td className="py-3 px-2 text-center font-mono whitespace-nowrap">
                        {it.totalLoss > 0 ? (
                          <span className="text-rose-600 font-bold bg-rose-50 px-1.5 py-0.5 rounded text-[11px]">
                            -{it.totalLoss.toFixed(3)}
                          </span>
                        ) : (
                          <span className="text-zinc-400">0.000</span>
                        )}
                      </td>

                      {/* Delete Action */}
                      <td className="py-3 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(it.id, it.productNameSnapshot)}
                          className="p-1 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          title="حذف هذا الصنف من المسودة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Floating Bottom Status Bar */}
      <div className="fixed bottom-0 inset-x-0 z-40 bg-zinc-950/95 backdrop-blur-md border-t border-zinc-800 p-3 sm:p-4 text-white shadow-2xl">
        <div className="max-w-[1500px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 px-2">
          <div className="flex items-center gap-4 text-xs font-mono">
            <div>
              <span className="text-zinc-400 font-sans">الأصناف: </span>
              <span className="text-white font-bold">{summary.distinctProductsCount}</span>
            </div>
            <div>
              <span className="text-zinc-400 font-sans">إجمالي القطع: </span>
              <span className="text-white font-bold">{summary.totalQuantity}</span>
            </div>
            <div>
              <span className="text-zinc-400 font-sans">قيمة التكلفة: </span>
              <span className="text-amber-400 font-bold">{summary.totalCostValue.toFixed(3)} د.أ</span>
            </div>
            <div>
              <span className="text-zinc-400 font-sans">الخسارة: </span>
              <span className="text-rose-400 font-bold">{summary.totalLossesValue.toFixed(3)} د.أ</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/admin/inventory-counts"
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition"
            >
              حفظ وخروج
            </Link>

            <button
              onClick={() => {
                setApprovalError('');
                setIsApproveOpen(true);
              }}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/30 active:scale-95 transition flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>اعتماد وتثبيت الجرد نهائياً</span>
            </button>
          </div>
        </div>
      </div>

      {/* APPROVAL CONFIRMATION MODAL */}
      {isApproveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-zinc-100 space-y-5 animate-in fade-in zoom-in-95 duration-150 text-right" dir="rtl">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-900">اعتماد وتثبيت كشف الجرد الفعلي</h3>
                  <p className="text-xs text-zinc-500 font-mono">{count.referenceNumber}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsApproveOpen(false)}
                className="p-1.5 rounded-full hover:bg-zinc-100 text-zinc-400 hover:text-zinc-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {approvalError ? (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="leading-relaxed">{approvalError}</div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-zinc-600 leading-relaxed font-medium">
                  عند اعتماد كشف الجرد، سيتم **تثبيت جميع الكميات والأسعار المسجلة نهائياً** ومنع أي تعديل أو حذف عليها لضمان الموثوقية المحاسبية.
                </p>

                <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-3.5 space-y-2 text-xs font-mono">
                  <div className="flex justify-between">
                    <span className="text-zinc-500 font-sans">عدد الأصناف المحصورة:</span>
                    <span className="font-bold text-zinc-900">{summary.distinctProductsCount} صنف</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500 font-sans">إجمالي القطع الموجودة:</span>
                    <span className="font-bold text-zinc-900">{summary.totalQuantity} قطعة</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500 font-sans">إجمالي تكلفة الموجودات:</span>
                    <span className="font-black text-zinc-900">{summary.totalCostValue.toFixed(3)} د.أ</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500 font-sans">إجمالي الخسائر التقديرية:</span>
                    <span className="font-black text-rose-600">-{summary.totalLossesValue.toFixed(3)} د.أ</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-zinc-200">
                    <span className="text-zinc-500 font-sans">صافي الربح المتوقع:</span>
                    <span className="font-black text-emerald-700">+{summary.profitAfterLosses.toFixed(3)} د.أ</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                  💡 ملاحظة: إذا تبيّن وجود أي خطأ بعد الاعتماد، يمكنك بسهولة إنشاء «نسخة تصحيحية» مرتبطة بهذا الجرد مع الاحتفاظ بالسجل التاريخي.
                </div>
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsApproveOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-zinc-300 text-zinc-700 font-bold text-xs hover:bg-zinc-50 transition cursor-pointer"
              >
                متابعة التدقيق
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={isApproving || summary.missingCostCount > 0}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/20 active:scale-95 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {isApproving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>نعم، اعتمد الجرد رسمياً</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner Modal */}
      <CameraBarcodeScannerModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onScan={handleCameraScan}
        allowContinuous={true}
        title="مسح وقراءة باركود المنتج بالكاميرا للجرد الفعلي"
      />
    </div>
  );
}
