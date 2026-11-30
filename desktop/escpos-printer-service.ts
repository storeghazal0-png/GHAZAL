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
    const html = this.buildHtml(payload, width);
    const win = new BrowserWindow({ show: false, width, height: 100, webPreferences: { nodeIntegration: false, contextIsolation: true } });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      await win.webContents.executeJavaScript('document.fonts.ready');
      await win.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
      const image = await win.webContents.capturePage();
      const png = image.toPNG();
      const bitmapImage = nativeImage.createFromBuffer(png);
      const size = bitmapImage.getSize();
      const bitmap = bitmapImage.toBitmap();
      const raster = escposRaster(bitmap, size.width, size.height);
      const body = Buffer.concat([Buffer.from([ESC, 0x40, ESC, 0x61, 0x01]), Buffer.from([GS, 0x76, 0x30, 0x00, raster.length / size.height & 0xff, raster.length / size.height >> 8, size.height & 0xff, size.height >> 8]), raster, Buffer.from([ESC, 0x64, Math.max(0, Math.min(255, Number(settings.feedLines) || 4))])]);
      const cut = settings.autoCutter === false ? Buffer.alloc(0) : Buffer.from([GS, 0x56, 0x00]);
      await sendRawToWindowsPrinter(printerName, Buffer.concat([body, cut]));
      return { success: true, diagnostics: { engine: 'escpos', widthDots: size.width, heightDots: size.height, bytes: body.length + cut.length } };
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    } finally { if (!win.isDestroyed()) win.close(); }
  }

  private static buildHtml(payload: PrintReceiptPayload, width: number): string {
    const s = payload.settings || {};
    const rows = payload.items.map(i => `<tr><td>${i.name}${i.shade ? `<small>${i.shade}</small>` : ''}</td><td>${i.quantity}</td><td>${(i.totalFils / 1000).toFixed(3)}</td></tr>`).join('');
    const footer = (s.receiptFooter || 'شكراً لتسوقكم من محل غزل ❤️').split('\n').map(x => `<div>${x}</div>`).join('');
    return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;overflow:visible}body{width:${width}px;color:#000;font-family:Arial,Tahoma,sans-serif;font-size:22px;line-height:1.35}main{width:${width}px;padding:16px 12px 24px;text-align:right}header,footer{text-align:center}.logo{font-size:34px;font-weight:900;letter-spacing:3px}.small{font-size:17px}hr{border:0;border-top:2px dashed #000;margin:12px 0}table{width:100%;border-collapse:collapse;font-size:20px;table-layout:fixed}td{padding:7px 0;vertical-align:top;border-bottom:1px dotted #555}td:first-child{width:58%;overflow-wrap:anywhere}td:nth-child(2){width:14%;text-align:center}td:last-child{width:28%;text-align:left;direction:ltr}small{display:block;font-size:15px}</style><main><header>${s.showShopLogo !== false ? '<div class="logo">GHAZAL</div>' : ''}<b>${s.receiptHeader || 'محل غزل للمكياج والعناية'}</b><div class="small">${s.shopAddress || 'عين الباشا - شارع القدس'}</div><div class="small" dir="ltr">${s.shopPhone || '+962776299243'}</div><hr><b>فاتورة مبيعات نقدية</b><div class="small">رقم: ${payload.invoiceNumber || payload.reference}</div><div class="small">التاريخ: ${payload.date}</div></header><hr><table><thead><tr><th>الصنف</th><th>الكمية</th><th>المجموع</th></tr></thead><tbody>${rows}</tbody></table><hr><div style="display:flex;justify-content:space-between"><b>الإجمالي المستحق:</b><b>${(payload.grossTotalFils / 1000).toFixed(3)} د.أ</b></div><hr><footer class="small">${footer}<div style="margin-top:14px;font-family:monospace">*${payload.reference}*</div><div style="margin-top:14px;font-weight:900">--- END OF RECEIPT ---</div></footer></main></html>`;
  }
}
