'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { filsToDisplay } from '@/lib/money';
import { syncStorefrontCartPromosAction } from '@/actions/rewards';

export default function CartPage({ params }: { params: Promise<{ locale: string }> }) {
  const resolvedParams = React.use(params);
  const locale = resolvedParams.locale;
  const isAr = locale === 'ar';

  const [cart, setCart] = useState<any[]>([]);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('ghazal_cart') || localStorage.getItem('dahab_cart');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setCart(parsed);
        if (Array.isArray(parsed) && parsed.length > 0) {
          syncStorefrontCartPromosAction(parsed)
            .then((synced) => {
              if (Array.isArray(synced) && synced.length > 0) {
                setCart(synced);
                try {
                  localStorage.setItem('ghazal_cart', JSON.stringify(synced));
                  localStorage.setItem('dahab_cart', JSON.stringify(synced));
                  window.dispatchEvent(new Event('cart_updated'));
                } catch {}
              }
            })
            .catch(console.error);
        }
      } catch (e) {}
    }
    setMounted(true);
  }, []);

  const updateQuantity = (sku: string, delta: number) => {
    const updated = cart.map(item => {
      if (item.sku === sku) {
        const newQty = Math.max(1, item.quantity + delta);
        return { ...item, quantity: newQty };
      }
      return item;
    });
    setCart(updated);
    localStorage.setItem('ghazal_cart', JSON.stringify(updated));
    localStorage.setItem('dahab_cart', JSON.stringify(updated));
  };

  const removeFromCart = (sku: string) => {
    const updated = cart.filter(item => item.sku !== sku);
    setCart(updated);
    localStorage.setItem('ghazal_cart', JSON.stringify(updated));
    localStorage.setItem('dahab_cart', JSON.stringify(updated));
  };

  const getSubtotal = () => {
    return cart.reduce((acc, item) => acc + (item.price * item.quantity), 0);
  };

  if (!mounted) return null;

  return (
    <div className="container mx-auto px-6 py-16 bg-white min-h-screen" style={{ backgroundColor: '#ffffff', colorScheme: 'only light' }}>
      <div className="text-center mb-16">
        <h1 className="text-4xl font-bold font-heading text-[var(--color-charcoal-900)] mb-4">
          {isAr ? 'سلة التسوق' : 'Shopping Cart'}
        </h1>
        <div className="w-24 h-1 bg-[var(--color-champagne-600)] mx-auto" />
      </div>

      <div className="max-w-4xl mx-auto">
        {cart.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-lg border border-[var(--color-ivory-200)] p-8">
            <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4 text-[var(--color-charcoal-600)]"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg>
            <p className="text-xl text-zinc-500 mb-4">
              {isAr ? 'سلة التسوق فارغة حالياً.' : 'Your cart is currently empty.'}
            </p>
            <Link 
              href={`/${locale}/shop`}
              className="inline-block bg-[var(--color-charcoal-900)] text-white px-6 py-3 rounded font-bold"
            >
              {isAr ? 'تصفح المتجر' : 'Browse Shop'}
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Cart Items List */}
            <div className="lg:col-span-2 space-y-6">
              {cart.map((item) => (
                <div 
                  key={item.sku} 
                  className="bg-white p-6 rounded-lg border border-[var(--color-ivory-200)] shadow-sm flex gap-6"
                >
                  <div className="w-20 h-20 bg-zinc-50 rounded-xl border border-zinc-200 flex-shrink-0 flex items-center justify-center overflow-hidden p-1">
                    {item.image ? (
                      <img 
                        src={item.image.startsWith('local://') ? '/product-placeholder.png' : item.image}
                        alt={item.name}
                        className="w-full h-full object-contain"
                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/logo.png'; }}
                      />
                    ) : (
                      <img src="/logo.png" alt="Ghazal" className="w-10 h-10 object-contain opacity-50" />
                    )}
                  </div>

                  <div className="flex-1">
                    <div className="flex justify-between mb-1.5">
                      <h3 className="font-bold text-base sm:text-lg text-[var(--color-charcoal-900)]">
                        {item.name}
                      </h3>
                      <button 
                        onClick={() => removeFromCart(item.sku)}
                        className="text-red-500 hover:text-red-700 text-xs sm:text-sm font-bold"
                      >
                        {isAr ? 'إزالة' : 'Remove'}
                      </button>
                    </div>

                    <div className="text-xs text-zinc-600 mb-3 space-y-1">
                      {(item.variantLabel || item.colorName || item.scent || item.shade || item.size) && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-pink-50 border border-pink-200 text-[#E6007E] font-bold text-xs">
                          <span>{item.variantLabel || [item.scent ? `رائحة: ${item.scent}` : null, item.shade ? `درجة: ${item.shade}` : null, item.colorName, item.size].filter(Boolean).join(' - ')}</span>
                        </div>
                      )}
                      {item.barcode && (
                        <div className="text-[11px] font-mono text-zinc-400">
                          باركود: {item.barcode}
                        </div>
                      )}
                      {item.stockStatus === 'UNVERIFIED' && (
                        <span className="text-amber-600 font-bold block text-xs mt-1">
                          {isAr ? 'بانتظار تأكيد التوفر' : 'Pending verification'}
                        </span>
                      )}
                    </div>

                    <div className="flex justify-between items-center">
                      <div className="flex items-center border border-zinc-200 rounded">
                        <button 
                          onClick={() => updateQuantity(item.sku, -1)}
                          className="px-3 py-1 bg-zinc-50 hover:bg-zinc-100 font-bold text-lg"
                        >
                          -
                        </button>
                        <span className="px-4 font-bold">{item.quantity}</span>
                        <button 
                          onClick={() => updateQuantity(item.sku, 1)}
                          className="px-3 py-1 bg-zinc-50 hover:bg-zinc-100 font-bold text-lg"
                        >
                          +
                        </button>
                      </div>

                      <div className="flex items-center gap-2 text-[var(--color-champagne-600)] font-bold text-lg">
                        {item.originalPrice && item.originalPrice > item.price && (
                          <>
                            <span className="text-[10px] font-black bg-[#E6007E] text-white px-1.5 py-0.5 rounded-md">
                              -{item.discountPercent || Math.round(((item.originalPrice - item.price) / item.originalPrice) * 100)}%
                            </span>
                            <span className="text-xs text-zinc-400 line-through font-mono">
                              {filsToDisplay(item.originalPrice * item.quantity, isAr ? 'ar' : 'en')}
                            </span>
                          </>
                        )}
                        <span>{filsToDisplay(item.price * item.quantity, isAr ? 'ar' : 'en')}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Cart Summary */}
            <div className="bg-white p-6 rounded-lg border border-[var(--color-ivory-200)] shadow-sm h-fit">
              <h2 className="text-xl font-bold text-[var(--color-charcoal-900)] mb-6 border-b pb-4">
                {isAr ? 'ملخص السلة' : 'Summary'}
              </h2>
              
              <div className="space-y-4 text-zinc-700 mb-6">
                <div className="flex justify-between">
                  <span>{isAr ? 'المجموع الفرعي' : 'Subtotal'}</span>
                  <span className="font-bold">{filsToDisplay(getSubtotal(), isAr ? 'ar' : 'en')}</span>
                </div>
                <div className="flex justify-between text-sm text-zinc-500">
                  <span>{isAr ? 'التوصيل' : 'Shipping'}</span>
                  <span>{isAr ? 'يُحسب عند الدفع' : 'Calculated at checkout'}</span>
                </div>
              </div>
              
              <Link 
                href={`/${locale}/checkout`}
                className="block text-center w-full bg-[var(--color-charcoal-900)] hover:bg-[var(--color-charcoal-800)] text-white py-3 rounded font-bold transition-colors"
              >
                {isAr ? 'إتمام الشراء عبر الواتساب' : 'Proceed to Checkout'}
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
