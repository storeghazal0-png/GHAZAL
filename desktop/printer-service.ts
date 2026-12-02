import { BrowserWindow } from 'electron';
import { PrintReceiptPayload } from './preload';

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char] as string));

export class ThermalPrinterService {
  public static async printSimpleDiagnostic(printerName: string, silent: boolean): Promise<{ success: boolean; error?: string }> {
    const html = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>*{box-sizing:border-box}</style><body style="margin:0;padding:4mm;width:70mm;font-family:Arial,Tahoma,sans-serif;color:#000"><h2 style="text-align:center">GHAZAL POS</h2><p>اختبار طباعة بسيط</p><p dir="ltr">Printer: XP-80C</p><p>العرض: 70mm</p><hr><p style="text-align:center">--- END ---</p></body></html>';
    const win = new BrowserWindow({ show: false, width: 320, height: 500, webPreferences: { nodeIntegration: false, contextIsolation: true } });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      await win.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))');
      return await new Promise(resolve => win.webContents.print({ silent, printBackground: true, deviceName: printerName, margins: { marginType: 'none' }, header: '', footer: '' }, (success, failureReason) => resolve(success ? { success: true } : { success: false, error: failureReason || 'فشل اختبار Windows' })));
    } catch (error) { return { success: false, error: error instanceof Error ? error.message : String(error) }; }
    finally { if (!win.isDestroyed()) win.close(); }
  }

  public static async printThermalReceipt(payload: PrintReceiptPayload, printerName?: string, silent = true, forcePageSize = false): Promise<{ success: boolean; error?: string }> {
    const settings = payload.settings || {};
    const paperMm = Number((settings as any).receiptWidthMm) || (settings.receiptPaperWidth === '58mm' ? 58 : 80);
    const defaultContentMm = paperMm <= 60 ? 48 : 72.1;
    const contentMm = Math.max(30, Math.min(paperMm, Number(settings.receiptContentWidthMm) || defaultContentMm));
    const fontSize = Math.max(10, Math.min(60, Number(settings.receiptFontSize) || 30));
    const thankYouMessage = settings.thankYouMessage ?? 'شكراً لتسوقكم من محل غزل ❤️';
    const footerLines = (settings.receiptFooter ?? 'البضاعة المباعة تستبدل خلال 3 أيام مع إبراز أصل الفاتورة بحالتها الأصلية.')
      .split('\n').filter((line) => line.trim() && line.trim() !== thankYouMessage.trim());
    const horizontalOffsetMm = Math.max(-15, Math.min(15, Number(settings.receiptOffsetXmm) || 0));
    const showLogo = settings.showShopLogo !== false;
    const rows = payload.items.map((item) => `
      <tr><td><div class="bold">${escapeHtml(item.name)}</div>${item.shade && item.shade !== 'كاش' && item.shade !== 'Standard' ? `<div class="shade">درجة: ${escapeHtml(item.shade)}</div>` : ''}</td>
      <td class="quantity">${escapeHtml(item.quantity)}</td><td class="amount">${(item.totalFils / 1000).toFixed(3)}</td></tr>`).join('');
    const html = payload.renderedHtml || `<!doctype html><html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>
        @page { size: ${paperMm}mm auto; margin: 0; }
        * { box-sizing: border-box; }
        html, body { width: ${paperMm}mm; min-height: 0; margin: 0; padding: 0; overflow: visible !important; zoom: 1 !important; transform: none !important; }
        body { color: #000; font-family: Arial, Tahoma, sans-serif; font-size: ${fontSize}px; font-weight: 700; line-height: 1.35; }
        #receipt { direction: ltr; width: ${contentMm}mm; margin: 0 auto; padding: 1mm 0 3mm; position: relative; left: ${horizontalOffsetMm}mm; }
        #content { direction: rtl; text-align: right; }
        .center { text-align: center; } .bold { font-weight: 700; } .logo { font-size: 18px; font-weight: 900; letter-spacing: 2px; }
        .small { font-size: 9px; font-weight: 700; } .divider { border-top: 1px dashed #000; margin: 5px 0; } .double { border-top: 2px solid #000; margin: 5px 0; }
        table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10px; }
        th { border-bottom: 1px solid #000; padding: 2.5px 0; text-align: right; } td { padding: 2.5px 0; vertical-align: top; overflow-wrap: anywhere; }
        .quantity { text-align: center; } .amount { text-align: left; direction: ltr; } .totals { display: flex; justify-content: space-between; gap: 2mm; margin-bottom: 2px; }
        .money { direction: ltr; white-space: nowrap; } .grand { font-size: 13px; font-weight: 900; margin: 4px 0; } .shade { font-size: 8px; }
        @media print { html, body { height: auto !important; overflow: visible !important; } }
      </style></head><body><main id="receipt"><div id="content">
        <header class="center">${showLogo ? '<div class="logo">GHAZAL</div>' : ''}
          <div class="bold" style="font-size:12px;margin-top:2px">${escapeHtml(settings.receiptHeader ?? 'غزل للمكياج')}</div>
          <div class="small">${escapeHtml(settings.shopSubtitle ?? 'عين الباشا - شارع القدس')}</div>
          ${settings.shopAddress ? `<div class="small">${escapeHtml(settings.shopAddress)}</div>` : ''}
          <div class="small" dir="ltr">هاتف: ${escapeHtml(settings.shopPhone || '+962776299243')}</div><div class="divider"></div>
          <div class="bold">فاتورة مبيعات نقدية</div><div class="small">رقم: ${escapeHtml(payload.invoiceNumber || payload.reference)}</div>
          <div class="small">المرجع: ${escapeHtml(payload.reference)}</div><div class="small">التاريخ: ${escapeHtml(payload.date)}</div><div class="small">الكاشير: ${escapeHtml(payload.cashierName)}</div>
        </header><div class="divider"></div><table><thead><tr><th style="width:52%">الصنف</th><th style="width:15%;text-align:center">الكمية</th><th style="width:33%;text-align:left">المجموع</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="divider"></div><div class="totals"><span>المجموع الفرعي:</span><span class="money">${(payload.subtotalFils / 1000).toFixed(3)} د.أ</span></div>
        ${payload.discountFils > 0 ? `<div class="totals"><span>الخصم:</span><span class="money">-${(payload.discountFils / 1000).toFixed(3)} د.أ</span></div>` : ''}
        ${payload.taxFils > 0 ? `<div class="totals"><span>ضريبة المبيعات:</span><span class="money">${(payload.taxFils / 1000).toFixed(3)} د.أ</span></div>` : ''}
        <div class="double"></div><div class="totals grand"><span>الإجمالي المستحق:</span><span class="money">${(payload.grossTotalFils / 1000).toFixed(3)} د.أ</span></div>
        <div class="divider"></div><div class="totals small"><span>طريقة الدفع:</span><span>${payload.paymentMethod === 'CARD' ? 'بطاقة (فيزا)' : payload.paymentMethod === 'CREDIT' ? 'بيع آجل (ذمم)' : 'نقدي (كاش)'}</span></div>
        ${payload.amountTenderedFils ? `<div class="totals small"><span>المبلغ المستلم:</span><span class="money">${(payload.amountTenderedFils / 1000).toFixed(3)} د.أ</span></div><div class="totals bold"><span>الباقي للعميل:</span><span class="money">${((payload.changeDueFils || 0) / 1000).toFixed(3)} د.أ</span></div>` : ''}
        <div class="divider"></div><footer class="center small">${thankYouMessage ? `<div>${escapeHtml(thankYouMessage)}</div>` : ''}${footerLines.map((line) => `<div>${escapeHtml(line)}</div>`).join('')}
        ${settings.showBarcodeOnReceipt !== false ? `<div style="margin-top:6px;font-family:monospace">*${escapeHtml(payload.reference)}*</div>` : ''}</footer>
      </div></main></body></html>`;

    return new Promise((resolve) => {
      const printWindow = new BrowserWindow({ show: false, width: Math.ceil(paperMm * 96 / 25.4), height: 100, webPreferences: { nodeIntegration: false, contextIsolation: true } });
      let finished = false;
      const finish = (result: { success: boolean; error?: string }) => {
        if (finished) return;
        finished = true;
        if (!printWindow.isDestroyed()) printWindow.close();
        resolve(result);
      };
      const timeout = setTimeout(() => finish({ success: false, error: 'انتهت مهلة تجهيز الفاتورة للطباعة' }), 30000);
      printWindow.webContents.once('did-fail-load', (_event, code, description) => { clearTimeout(timeout); finish({ success: false, error: `${code}: ${description}` }); });
      printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).then(async () => {
        if (finished) return;
        try {
          await printWindow.webContents.executeJavaScript('document.fonts.ready.then(() => Promise.all(Array.from(document.images).map(i => i.decode().catch(() => {}))))');
          await printWindow.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
          const metrics = await printWindow.webContents.executeJavaScript(`(() => { const r = document.querySelector('.ghazal-thermal-receipt') || document.getElementById('receipt') || document.body; const rect = r.getBoundingClientRect(); return { height: Math.ceil(document.documentElement.scrollHeight), width: Math.ceil(rect.width) }; })()`);
          const heightMicrons = Math.max(50000, Math.ceil(metrics.height * 25400 / 96 + 8000));
          const printOptions: Electron.WebContentsPrintOptions = { silent, printBackground: true, deviceName: printerName || '', margins: { marginType: 'none' }, header: '', footer: '' };
          if (forcePageSize) printOptions.pageSize = { width: Math.round(paperMm * 1000), height: heightMicrons };
          printWindow.webContents.print(printOptions, (success, failureReason) => {
            clearTimeout(timeout);
            finish(success ? { success: true } : { success: false, error: failureReason || 'تعذر إرسال الفاتورة للطابعة' });
          });
        } catch (error) {
          clearTimeout(timeout);
          finish({ success: false, error: error instanceof Error ? error.message : 'تعذر تجهيز الفاتورة للطباعة' });
        }
      }).catch((error) => { clearTimeout(timeout); finish({ success: false, error: String(error) }); });
    });
  }
}
