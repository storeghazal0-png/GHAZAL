'use client';

import React, { useMemo } from 'react';
import {
  GOOGLE_FONTS_STYLESHEET_URL,
  PrintingSettingsRecord,
  ReceiptElementKey,
} from '@/lib/printing-settings';
import {
  ReceiptRenderData,
  renderReceiptHtmlDocument,
} from '@/lib/receipt-renderer';

interface UnifiedReceiptPreviewProps {
  settings: PrintingSettingsRecord;
  data: ReceiptRenderData;
  previewZoom?: number;
  showPaperGuide?: boolean;
  interactive?: boolean;
  selectedElement?: ReceiptElementKey | null;
  onSelectElement?: (el: ReceiptElementKey) => void;
  className?: string;
}

export function UnifiedReceiptPreview({
  settings,
  data,
  previewZoom = 0.72,
  showPaperGuide = true,
  interactive = false,
  selectedElement = null,
  onSelectElement,
  className = '',
}: UnifiedReceiptPreviewProps) {
  const rendered = useMemo(
    () =>
      renderReceiptHtmlDocument(settings, data, {
        showRulerBorder: showPaperGuide,
      }),
    [settings, data, showPaperGuide]
  );

  // Convert mm to logical CSS preview width (approx 3.7795 px/mm)
  const paperPixelWidth = Math.round(settings.receiptWidthMm * 3.7795);

  const interactiveCss = interactive
    ? `
      .ghazal-preview-interactive [data-el] {
        cursor: pointer;
        border-radius: 4px;
        transition: outline 0.12s ease, background-color 0.12s ease;
      }
      .ghazal-preview-interactive [data-el]:hover {
        outline: 1.5px dashed rgba(230, 0, 126, 0.55);
        background-color: rgba(230, 0, 126, 0.04);
      }
      ${
        selectedElement
          ? `.ghazal-preview-interactive [data-el="${selectedElement}"] {
              outline: 2.5px solid #E6007E !important;
              background-color: rgba(230, 0, 126, 0.07) !important;
            }`
          : ''
      }
    `
    : '';

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive || !onSelectElement) return;
    const target = e.target as HTMLElement | null;
    const elNode = target?.closest?.('[data-el]') as HTMLElement | null;
    const elKey = elNode?.getAttribute('data-el') as ReceiptElementKey | null;
    if (elKey) {
      onSelectElement(elKey);
    }
  };

  return (
    <div className={`flex flex-col items-center w-full ${className}`}>
      {/* Ensure selected Arabic web fonts are loaded when a web font is chosen */}
      {rendered.diagnostics.usesWebFont && (
        <link rel="stylesheet" href={GOOGLE_FONTS_STYLESHEET_URL} />
      )}

      {showPaperGuide && (
        <div className="mb-2 flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-zinc-600">
          <span className="bg-zinc-100 border border-zinc-200 px-2.5 py-0.5 rounded-full">
            ورق حراري {settings.receiptWidthMm}mm
          </span>
          <span className="bg-zinc-100 border border-zinc-200 px-2.5 py-0.5 rounded-full">
            الكتابة: {settings.receiptFontSize}px ({settings.fontFamily})
          </span>
        </div>
      )}

      {rendered.diagnostics.overflowWarningAr && (
        <div className="mb-2 w-full max-w-md bg-amber-50 border border-amber-300 text-amber-800 px-3 py-2 rounded-xl text-xs font-bold">
          {rendered.diagnostics.overflowWarningAr}
        </div>
      )}

      <div
        dir="ltr"
        onClick={handlePreviewClick}
        className={`w-full overflow-x-auto bg-zinc-200/70 p-2.5 sm:p-3 rounded-2xl border border-zinc-300 shadow-inner flex justify-center ${
          interactive ? 'ghazal-preview-interactive' : ''
        }`}
      >
        <div
          style={{
            maxWidth: '100%',
            overflow: 'hidden',
            background: '#FFFFFF',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            borderRadius: '6px',
          }}
        >
          <div
            style={{
              width: `${paperPixelWidth}px`,
              zoom: previewZoom,
            }}
          >
            <style
              dangerouslySetInnerHTML={{
                __html: `${rendered.scopedCss}\n${interactiveCss}`,
              }}
            />
            <div dangerouslySetInnerHTML={{ __html: rendered.bodyHtml }} />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Prints any rendered receipt HTML document via a hidden iframe after waiting
 * for web fonts and images to load completely.
 */
export async function printReceiptHtmlDocument(documentHtml: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const existing = document.getElementById('ghazal-unified-print-iframe');
      if (existing) existing.remove();

      const iframe = document.createElement('iframe');
      iframe.id = 'ghazal-unified-print-iframe';
      iframe.style.position = 'fixed';
      iframe.style.left = '-9999px';
      iframe.style.top = '0';
      iframe.style.width = '320px';
      iframe.style.height = '600px';
      iframe.style.visibility = 'hidden';
      iframe.style.pointerEvents = 'none';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        iframe.remove();
        resolve(false);
        return;
      }

      doc.open();
      doc.write(documentHtml);
      doc.close();

      const waitAndPrint = async () => {
        try {
          const win = iframe.contentWindow;
          const d = win?.document;
          if (!win || !d) {
            resolve(false);
            return;
          }

          const imgs = Array.from(d.querySelectorAll('img'));
          await Promise.all(
            imgs.map(
              (img) =>
                new Promise<void>((resImg) => {
                  if (img.complete) {
                    resImg();
                    return;
                  }
                  const timer = setTimeout(resImg, 3500);
                  img.addEventListener('load', () => { clearTimeout(timer); resImg(); }, { once: true });
                  img.addEventListener('error', () => { clearTimeout(timer); resImg(); }, { once: true });
                })
            )
          );

          if ((d as any).fonts?.ready) {
            await Promise.race([
              (d as any).fonts.ready,
              new Promise((r) => setTimeout(r, 3500)),
            ]);
          }

          await new Promise((r) => setTimeout(r, 120));
          win.focus();
          win.print();

          setTimeout(() => {
            try { iframe.remove(); } catch {}
          }, 2500);

          resolve(true);
        } catch {
          try { iframe.remove(); } catch {}
          resolve(false);
        }
      };

      setTimeout(waitAndPrint, 120);
    } catch {
      resolve(false);
    }
  });
}
