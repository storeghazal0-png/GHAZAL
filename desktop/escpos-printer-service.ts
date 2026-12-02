import { BrowserWindow, nativeImage } from 'electron';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { PrintReceiptPayload } from './preload';

const execFileAsync = promisify(execFile);
const ESC = 0x1b;
const GS = 0x1d;

function escposRaster(bitmap: Buffer, width: number, height: number, threshold = 210): Buffer {
  const bytesPerRow = Math.ceil(width / 8);
  const raster = Buffer.alloc(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const b = bitmap[src], g = bitmap[src + 1], r = bitmap[src + 2], a = bitmap[src + 3];
      const luminance = a < 32 ? 255 : (0.299 * r + 0.587 * g + 0.114 * b);
      if (luminance < threshold) raster[y * bytesPerRow + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return raster;
}

async function sendRawToWindowsPrinter(printerName: string, data: Buffer): Promise<void> {
  const encoded = data.toString('base64');
  const script = `$ErrorActionPreference='Stop'; Add-Type @'
using System; using System.Runtime.InteropServices;
public static class RawSpooler { [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
[DllImport("winspool.drv", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool OpenPrinter(string p, out IntPtr h, IntPtr d);
[DllImport("winspool.drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
[DllImport("winspool.drv", SetLastError=true)] public static extern int StartDocPrinter(IntPtr h, int l, DOCINFO d);
[DllImport("winspool.drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
[DllImport("winspool.drv", SetLastError=true)] public static extern int StartPagePrinter(IntPtr h);
[DllImport("winspool.drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
[DllImport("winspool.drv", SetLastError=true)] public static extern bool WritePrinter(IntPtr h, IntPtr p, int c, out int w);
public static void Send(string printer, byte[] bytes) { IntPtr h; if(!OpenPrinter(printer,out h,IntPtr.Zero)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); try { var d=new DOCINFO{pDocName="GHAZAL POS ESC/POS",pDataType="RAW"}; if(StartDocPrinter(h,1,d)==0) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); try { StartPagePrinter(h); IntPtr p=Marshal.AllocCoTaskMem(bytes.Length); try { Marshal.Copy(bytes,0,p,bytes.Length); int w; if(!WritePrinter(h,p,bytes.Length,out w) || w!=bytes.Length) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); } finally { Marshal.FreeCoTaskMem(p); } EndPagePrinter(h); } finally { EndDocPrinter(h); } } finally { ClosePrinter(h); } }
}
'@; [RawSpooler]::Send('${printerName.replace(/'/g, "''")}',[Convert]::FromBase64String('${encoded}'))`;
  await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, maxBuffer: 1024 * 1024 });
}

export class EscPosPrinterService {
  public static async print(payload: PrintReceiptPayload, printerName: string): Promise<{ success: boolean; error?: string; diagnostics?: Record<string, unknown> }> {
    const settings = payload.settings || {};
    const width = Math.max(384, Math.min(832, Number(settings.printableWidthDots) || (settings.receiptPaperWidth === '58mm' ? 384 : 576)));
    const paperMm = Number((settings as any).receiptWidthMm) || (settings.receiptPaperWidth === '58mm' ? 58 : 80);
    const baseCssPx = paperMm * 96 / 25.4;
    const zoomFactor = Number((width / Math.max(180, baseCssPx)).toFixed(4));
    const html = payload.renderedHtml
      ? payload.renderedHtml.replace(
          '</head>',
          `<style>html{zoom:${zoomFactor}!important}html,body{width:${paperMm}mm!important;margin:0!important;padding:0!important;overflow:visible!important;background:#fff!important}</style></head>`
        )
      : this.buildHtml(payload, width);
    const win = new BrowserWindow({ show: false, width, height: 600, useContentSize: true, webPreferences: { nodeIntegration: false, contextIsolation: true } });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      await win.webContents.executeJavaScript('document.fonts.ready.then(() => Promise.all(Array.from(document.images).map(i => i.decode().catch(() => {}))))');
      await win.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
      const fullHeight = await win.webContents.executeJavaScript('Math.max(120, Math.ceil(document.documentElement.scrollHeight))');
      win.setContentSize(width, Math.min(14000, Number(fullHeight) || 600));
      await win.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
      const image = await win.webContents.capturePage();
      const png = image.toPNG();
      const bitmapImage = nativeImage.createFromBuffer(png);
      const size = bitmapImage.getSize();
      const bitmap = bitmapImage.toBitmap();
      const raster = escposRaster(bitmap, size.width, size.height);
      const bytesPerRow = Math.ceil(size.width / 8);
      const chunks: Buffer[] = [Buffer.from([ESC, 0x40, ESC, 0x61, 0x01])];
      for (let y = 0; y < size.height; y += 256) {
        const rows = Math.min(256, size.height - y);
        chunks.push(Buffer.from([GS, 0x76, 0x30, 0x00, bytesPerRow & 0xff, bytesPerRow >> 8, rows & 0xff, rows >> 8]));
        chunks.push(raster.subarray(y * bytesPerRow, (y + rows) * bytesPerRow));
      }
      chunks.push(Buffer.from([ESC, 0x64, Math.max(0, Math.min(255, Number(settings.feedLines) || 4))]));
      const body = Buffer.concat(chunks);
      const cut = settings.autoCutter === false ? Buffer.alloc(0) : Buffer.from([GS, 0x56, 0x00]);
      await sendRawToWindowsPrinter(printerName, Buffer.concat([body, cut]));
      return { success: true, diagnostics: { engine: 'escpos', widthDots: size.width, heightDots: size.height, bytes: body.length + cut.length } };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    } finally { if (!win.isDestroyed()) win.close(); }
  }

  public static async test(kind: string, printerName: string, settings: PrintReceiptPayload['settings'] = {}) {
    const escpos = (bytes: number[]) => Buffer.from(bytes);
    let data: Buffer;
    if (kind === 'text') data = Buffer.concat([escpos([ESC, 0x40]), Buffer.from('GHAZAL POS TEST\r\nPrinterPOS-80C\r\n1234567890\r\n', 'ascii'), escpos([ESC, 0x64, 0x03])]);
    else if (kind === 'cutter') data = Buffer.concat([escpos([ESC, 0x40, ESC, 0x64, 0x04]), escpos([GS, 0x56, 0x00])]);
    else if (kind === 'barcode') data = Buffer.concat([escpos([ESC, 0x40, GS, 0x68, 0x50, GS, 0x77, 0x02, GS, 0x6b, 0x04, 0x31, 0x32, 0x33, 0x34, 0x00, ESC, 0x64, 0x04]), escpos([GS, 0x56, 0x00])]);
    else {
      const payload: PrintReceiptPayload = { invoiceNumber: `TEST-${kind.toUpperCase()}`, reference: `TEST-${kind.toUpperCase()}`, cashierName: 'Printer Diagnostic', date: new Date().toISOString(), items: [{ name: kind === 'arabic' ? 'اختبار عربي — منتج تجريبي' : 'Raster image test', quantity: 1, unitPriceFils: 1250, totalFils: 1250 }], subtotalFils: 1250, taxFils: 0, discountFils: 0, grossTotalFils: 1250, paymentMethod: 'CASH', settings: { ...settings, printEngine: 'escpos' } };
      return this.print(payload, printerName);
    }
    await sendRawToWindowsPrinter(printerName, data);
    return { success: true, diagnostics: { engine: 'escpos', test: kind, bytes: data.length } };
  }

  private static buildHtml(payload: PrintReceiptPayload, width: number): string {
    const s = payload.settings || {};
    const rows = payload.items.map(i => `<tr><td>${i.name}${i.shade ? `<small>${i.shade}</small>` : ''}</td><td>${i.quantity}</td><td>${(i.totalFils / 1000).toFixed(3)}</td></tr>`).join('');
    const footer = (s.receiptFooter || 'شكراً لتسوقكم من محل غزل ❤️').split('\n').map(x => `<div>${x}</div>`).join('');
    return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;overflow:visible}body{width:${width}px;color:#000;font-family:Arial,Tahoma,sans-serif;font-size:22px;line-height:1.35}main{width:${width}px;padding:16px 12px 24px;text-align:right}header,footer{text-align:center}.logo{font-size:34px;font-weight:900;letter-spacing:3px}.small{font-size:17px}hr{border:0;border-top:2px dashed #000;margin:12px 0}table{width:100%;border-collapse:collapse;font-size:20px;table-layout:fixed}td{padding:7px 0;vertical-align:top;border-bottom:1px dotted #555}td:first-child{width:58%;overflow-wrap:anywhere}td:nth-child(2){width:14%;text-align:center}td:last-child{width:28%;text-align:left;direction:ltr}small{display:block;font-size:15px}</style><main><header>${s.showShopLogo !== false ? '<div class="logo">GHAZAL</div>' : ''}<b>${s.receiptHeader || 'محل غزل للمكياج والعناية'}</b><div class="small">${s.shopAddress || 'عين الباشا - شارع القدس'}</div><div class="small" dir="ltr">${s.shopPhone || '+962776299243'}</div><hr><b>فاتورة مبيعات نقدية</b><div class="small">رقم: ${payload.invoiceNumber || payload.reference}</div><div class="small">التاريخ: ${payload.date}</div></header><hr><table><thead><tr><th>الصنف</th><th>الكمية</th><th>المجموع</th></tr></thead><tbody>${rows}</tbody></table><hr><div style="display:flex;justify-content:space-between"><b>الإجمالي المستحق:</b><b>${(payload.grossTotalFils / 1000).toFixed(3)} د.أ</b></div><hr><footer class="small">${footer}<div style="margin-top:14px;font-family:monospace">*${payload.reference}*</div><div style="margin-top:14px;font-weight:900">--- END OF RECEIPT ---</div></footer></main></html>`;
  }
}
