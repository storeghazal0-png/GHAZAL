import { app, BrowserWindow, ipcMain, globalShortcut, dialog } from 'electron';
import path from 'path';
import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { ThermalPrinterService } from './printer-service';
import { EscPosPrinterService } from './escpos-printer-service';
import { DeviceConfig, PrintReceiptPayload } from './preload';
const execFileAsync = promisify(execFile);

// Hardware Acceleration & High-Performance Flags for Maximum Speed
app.commandLine.appendSwitch('ignore-certificate-errors', 'true');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-fast-unload');
app.commandLine.appendSwitch('enable-accelerated-2d-canvas');
app.commandLine.appendSwitch('disk-cache-size', '524288000');
app.commandLine.appendSwitch('media-cache-size', '104857600');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('renderer-process-limit', '8');
app.commandLine.appendSwitch('high-dpi-support', '1');

const CONFIG_PATH = path.join(app.getPath('userData'), 'ghazal-pos-config.json');
const PRINT_LOG_PATH = path.join(app.getPath('userData'), 'ghazal-print-diagnostics.jsonl');
function logPrintEvent(event: Record<string, unknown>) {
  try { fs.appendFileSync(PRINT_LOG_PATH, JSON.stringify({ timestamp: new Date().toISOString(), ...event }) + '\n', 'utf8'); } catch (error) { console.warn('Unable to write print diagnostics:', error); }
}

const DEFAULT_CONFIG: DeviceConfig = {
  terminalId: 'POS-TERMINAL-01',
  serverUrl: 'https://www.ghazal-mackup.com/pos/cashier',
  printerName: 'XP-80C',
  autoKickDrawer: true,
  printEngine: 'windows-normal',
  printerDpi: 203,
  printableWidthDots: 576,
  feedLines: 4,
  autoCutter: true,
};

function loadConfig(): DeviceConfig {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const data = fs.readFileSync(CONFIG_PATH, 'utf-8');
      const parsed = JSON.parse(data);
      // Migrate older domains to live production domain https://www.ghazal-mackup.com/pos/cashier
      if (
        !parsed.serverUrl ||
        parsed.serverUrl.includes('netlify') ||
        parsed.serverUrl.includes('ghazal-store-jo') ||
        parsed.serverUrl.includes('localhost') ||
        parsed.serverUrl.includes('vercel.app') ||
        parsed.serverUrl.includes('ghazal-cosmetics') ||
        !parsed.serverUrl.includes('ghazal-mackup.com')
      ) {
        parsed.serverUrl = 'https://www.ghazal-mackup.com/pos/cashier';
        try {
          fs.writeFileSync(CONFIG_PATH, JSON.stringify({ ...DEFAULT_CONFIG, ...parsed, serverUrl: 'https://www.ghazal-mackup.com/pos/cashier' }, null, 2), 'utf-8');
        } catch (e) {}
      }
      const migrated = { ...DEFAULT_CONFIG, ...parsed, serverUrl: 'https://www.ghazal-mackup.com/pos/cashier' };
      if (!migrated.printerName || migrated.printerName === 'PrinterPOS-80C' || migrated.printerName === 'printer-80') migrated.printerName = 'XP-80C';
      if (!migrated.printEngine || migrated.printEngine === 'windows') migrated.printEngine = 'windows-normal';
      return migrated;
    }
  } catch (err) {
    console.error('Error reading config file:', err);
  }
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf-8');
  } catch (e) {}
  return DEFAULT_CONFIG;
}

function saveConfig(cfg: DeviceConfig): boolean {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('Error writing config file:', err);
    return false;
  }
}

let mainWindow: BrowserWindow | null = null;

const CLOUD_POS_URL = 'https://www.ghazal-mackup.com/pos/cashier';
const LOCAL_POS_URL = 'http://127.0.0.1:3000/pos/cashier';

/**
 * Prefer the local node (the full project running on this PC, started by the
 * GHAZAL POS local package) and fall back to the cloud site when it is not up.
 */
async function resolveStartUrl(): Promise<string> {
  const candidates = [process.env.GHAZAL_POS_URL, LOCAL_POS_URL].filter(Boolean) as string[];
  for (const url of candidates) {
    try {
      const probe = new URL('/pos/login', url).toString();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(probe, { signal: controller.signal, redirect: 'manual' }).finally(() => clearTimeout(timer));
      if (res.status > 0 && res.status < 500) return url;
    } catch { /* not reachable, try next */ }
  }
  return CLOUD_POS_URL;
}

let activePosUrl = CLOUD_POS_URL;

async function createWindow() {
  activePosUrl = await resolveStartUrl();
  console.log(`[POS] start URL: ${activePosUrl}`);
  const config = loadConfig();

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 850,
    minWidth: 1024,
    minHeight: 700,
    title: 'GHAZAL POS - كاشير غزل لمستحضرات التجميل',
    backgroundColor: '#1A1A1A',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
      v8CacheOptions: 'bypassHeatCheck',
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  const loadTarget = (url: string) => {
    if (!mainWindow) return;
    mainWindow.loadURL(url).catch((err) => {
      console.warn('Failed to load URL:', url, err);
      // Local node down: keep selling through the website instead of a dead screen.
      if (url.startsWith('http://127.0.0.1') && url !== CLOUD_POS_URL) {
        activePosUrl = CLOUD_POS_URL;
        loadTarget(CLOUD_POS_URL);
        return;
      }
      showFallbackScreen(url);
    });
  };

  const showFallbackScreen = (attemptedUrl: string) => {
    if (!mainWindow) return;
    const currentCfg = loadConfig();
    mainWindow.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8">
        <title>GHAZAL POS - شاشة الإعداد والاتصال</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Cairo", Tahoma, sans-serif;
            background: #121212;
            color: #f4f4f5;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            padding: 24px;
          }
          .card {
            background: #1c1c1f;
            border: 1px solid #2e2e33;
            border-radius: 20px;
            max-width: 620px;
            width: 100%;
            padding: 36px;
            text-align: center;
            box-shadow: 0 20px 40px rgba(0,0,0,0.5);
          }
          .badge {
            display: inline-block;
            background: rgba(230, 0, 126, 0.15);
            color: #ff3399;
            padding: 6px 16px;
            border-radius: 999px;
            font-size: 13px;
            font-weight: bold;
            margin-bottom: 16px;
            border: 1px solid rgba(230, 0, 126, 0.3);
          }
          h1 { font-size: 24px; font-weight: 800; margin-bottom: 8px; color: #ffffff; }
          p { color: #a1a1aa; font-size: 14px; line-height: 1.6; margin-bottom: 24px; }
          .url-box {
            background: #27272a;
            border-radius: 10px;
            padding: 10px 14px;
            font-family: monospace;
            font-size: 13px;
            color: #fbbf24;
            margin-bottom: 24px;
            direction: ltr;
            word-break: break-all;
          }
          .btn-group { display: flex; flex-direction: column; gap: 12px; margin-bottom: 24px; }
          button {
            padding: 14px 20px;
            border-radius: 12px;
            border: none;
            font-size: 14px;
            font-weight: bold;
            cursor: pointer;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
          }
          .btn-primary { background: #E6007E; color: #ffffff; }
          .btn-primary:hover { background: #c2006a; transform: translateY(-1px); }
          .btn-secondary { background: #27272a; color: #f4f4f5; border: 1px solid #3f3f46; }
          .btn-secondary:hover { background: #3f3f46; }
          .custom-url-section {
            border-top: 1px solid #2e2e33;
            padding-top: 20px;
            text-align: right;
          }
          .custom-url-section label { display: block; font-size: 12px; color: #a1a1aa; margin-bottom: 8px; font-weight: bold; }
          .input-row { display: flex; gap: 8px; direction: ltr; }
          input[type="text"] {
            flex: 1;
            padding: 10px 14px;
            border-radius: 10px;
            border: 1px solid #3f3f46;
            background: #27272a;
            color: #fff;
            font-family: monospace;
            font-size: 13px;
            outline: none;
          }
          input[type="text"]:focus { border-color: #E6007E; }
          .btn-save { padding: 10px 18px; background: #27272a; color: #fff; border: 1px solid #3f3f46; border-radius: 10px; font-weight: bold; cursor: pointer; }
          .btn-save:hover { background: #E6007E; border-color: #E6007E; }
          .offline-note {
            margin-top: 18px;
            font-size: 12px;
            color: #71717a;
            background: #18181b;
            padding: 10px;
            border-radius: 8px;
            border: 1px dashed #2e2e33;
          }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="badge">نظام كاشير غزل • وضع الإعداد والاتصال</div>
          <h1>الاتصال بشاشة الكاشير (GHAZAL POS)</h1>
          <p>تعذر الوصول إلى العنوان المبرمج حالياً أو لا يوجد اتصال بالإنترنت في هذه اللحظة:</p>
          <div class="url-box">${attemptedUrl}</div>

          <div class="btn-group">
            <button class="btn-primary" onclick="setAndLoad('https://www.ghazal-mackup.com/pos/cashier')">
              ⚡ الاتصال بالسيرفر السحابي المباشر (Cloud POS)
            </button>
            <button class="btn-secondary" onclick="setAndLoad('http://localhost:3000/pos/cashier')">
              💻 الاتصال بالسيرفر المحلي (Localhost: 3000)
            </button>
            <button class="btn-secondary" onclick="location.reload()">
              🔄 إعادة المحاولة الآن
            </button>
          </div>

          <div class="custom-url-section">
            <label>أو إدخال عنوان خادم مخصص / IP الكاشير بالشبكة الداخلية:</label>
            <div class="input-row">
              <input type="text" id="customUrl" value="${attemptedUrl}" placeholder="https://..." />
              <button class="btn-save" onclick="saveCustom()">حفظ وتشغيل</button>
            </div>
          </div>

          <div class="offline-note">
            💡 ملاحظة: عند تشغيل الكاشير لأول مرة وهو متصل بالإنترنت، يقوم بتخزين كافة المنتجات محلياً (IndexedDB)، وعند انقطاع النت يعمل الكاشير أوفلاين ويخزن المبيعات تلقائياً.
          </div>
        </div>

        <script>
          function setAndLoad(newUrl) {
            window.location.href = newUrl;
          }
          function saveCustom() {
            var val = document.getElementById('customUrl').value.trim();
            if (val) {
              window.location.href = val;
            }
          }
        </script>
      </body>
      </html>
    `)}`
    );
  };

  // Intercept navigation away from dead Netlify domains
  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const destination = new URL(navigationUrl);
      if (destination.pathname.startsWith('/admin')) {
        event.preventDefault();
        loadTarget(activePosUrl);
        return;
      }
    } catch {}
    if (navigationUrl.includes('netlify.app') || navigationUrl.includes('ghazal-store-jo')) {
      event.preventDefault();
      loadTarget(activePosUrl);
    }
  });

  // Auto-heal if page loads Netlify 404
  mainWindow.webContents.on('did-finish-load', () => {
    try {
      const currentUrl = mainWindow?.webContents.getURL() || '';
      const pageTitle = mainWindow?.getTitle() || '';
      if (
        currentUrl.includes('netlify.app') ||
        currentUrl.includes('ghazal-store-jo') ||
        pageTitle.toLowerCase().includes('site not found') ||
        pageTitle.toLowerCase().includes('page not found')
      ) {
        console.log('[POS Redirection]: Netlify 404 detected, auto-redirecting to production Vercel POS server...');
        saveConfig({ ...loadConfig(), serverUrl: 'https://www.ghazal-mackup.com/pos/cashier' });
        loadTarget('https://www.ghazal-mackup.com/pos/cashier');
      }
    } catch (e) {}
  });

  mainWindow.webContents.on('did-fail-load', (_event, _errorCode, _errorDescription, validatedURL) => {
    if (validatedURL.includes('netlify') || validatedURL.includes('ghazal-store-jo')) {
      loadTarget('https://www.ghazal-mackup.com/pos/cashier');
    }
  });

  // Fast load of server URL
  loadTarget(activePosUrl);

  // Shortcut registrations for Cashier Speed
  globalShortcut.register('F2', () => {
    mainWindow?.webContents.send('pos-shortcut', 'FOCUS_SEARCH');
  });

  globalShortcut.register('F4', () => {
    mainWindow?.webContents.send('pos-shortcut', 'TRIGGER_PAYMENT');
  });

  globalShortcut.register('F6', () => {
    mainWindow?.webContents.send('pos-shortcut', 'HOLD_SALE');
  });

  globalShortcut.register('F11', () => {
    if (mainWindow) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// -------------------------------------------------------------
// IPC Handlers
// -------------------------------------------------------------

ipcMain.handle('get-device-config', async () => {
  return loadConfig();
});

ipcMain.handle('save-device-config', async (_event, cfg: DeviceConfig) => {
  return saveConfig(cfg);
});

ipcMain.handle('get-system-printers', async () => {
  if (!mainWindow) return [];
  const electronPrinters = await mainWindow.webContents.getPrintersAsync();
  let windowsPrinters: any[] = [];
  try {
    const result = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$items=Get-Printer | ForEach-Object { $p=$_; $c=Get-PrintConfiguration -PrinterName $p.Name -ErrorAction SilentlyContinue; [pscustomobject]@{Name=$p.Name;DriverName=$p.DriverName;PortName=$p.PortName;PrinterStatus=$p.PrinterStatus;Type=$p.Type;Shared=$p.Shared;WorkOffline=$p.WorkOffline;PaperSize=$c.PaperSize;PaperWidth=$c.PaperWidth;PaperLength=$c.PaperLength;Color=$c.Color;DuplexingMode=$c.DuplexingMode} }; $items | ConvertTo-Json -Compress'], { windowsHide: true });
    const parsed = JSON.parse(result.stdout || '[]');
    windowsPrinters = Array.isArray(parsed) ? parsed : [parsed];
  } catch (error) { console.warn('Windows printer metadata unavailable:', error); }
  return electronPrinters.map((printer: any) => ({ ...printer, windows: windowsPrinters.find((p: any) => p.Name === printer.name) || null }));
});

ipcMain.handle('printer-diagnostics', async (_event, requestedName?: string) => {
  const config = loadConfig();
  const selectedName = requestedName || config.printerName || '';
  const printers = mainWindow ? await mainWindow.webContents.getPrintersAsync() : [];
  let windows: any[] = [];
  try {
    const result = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$items=Get-Printer | ForEach-Object { $p=$_; $c=Get-PrintConfiguration -PrinterName $p.Name -ErrorAction SilentlyContinue; [pscustomobject]@{Name=$p.Name;DriverName=$p.DriverName;PortName=$p.PortName;PrinterStatus=$p.PrinterStatus;Type=$p.Type;Shared=$p.Shared;WorkOffline=$p.WorkOffline;PaperSize=$c.PaperSize;PaperWidth=$c.PaperWidth;PaperLength=$c.PaperLength;Color=$c.Color;DuplexingMode=$c.DuplexingMode} }; $items | ConvertTo-Json -Compress'], { windowsHide: true });
    const parsed = JSON.parse(result.stdout || '[]'); windows = Array.isArray(parsed) ? parsed : [parsed];
  } catch (error) { windows = [{ error: error instanceof Error ? error.message : String(error) }]; }
  const electron = printers.find((p: any) => p.name === selectedName) || printers[0] || null;
  const win = windows.find((p: any) => p.Name === selectedName) || windows.find((p: any) => electron && p.Name === electron.name) || null;
  const result = { selectedName, engine: config.printEngine || 'windows-normal', electronVersion: process.versions.electron, chromeVersion: process.versions.chrome, nodeVersion: process.versions.node, appVersion: app.getVersion(), electron, windows: win, allWindowsPrinters: windows, pageSizeUnits: 'driver-default (custom pageSize disabled)', expected: { queueName: 'XP-80C', driver: 'XP-80C / XPrinter V7.77', port: 'USB001', paperForm: '80(72.1) x 297 mm', contentWidthMm: 70, forcePageSize: false, silentForInitialTest: false, dpi: config.printerDpi || 203, printableWidthDots: config.printableWidthDots || 576 } };
  logPrintEvent({ type: 'diagnostics', ...result });
  return result;
});

ipcMain.handle('printer-test', async (_event, request: { kind: string; printerName?: string; settings?: PrintReceiptPayload['settings'] }) => {
  const config = loadConfig();
  const printerName = request?.printerName || config.printerName;
  const settings = { ...config, ...(request?.settings || {}) } as PrintReceiptPayload['settings'];
  if (!printerName) return { success: false, error: 'يجب اختيار اسم الطابعة أولاً' };
  const started = Date.now();
  logPrintEvent({ type: 'test-start', kind: request.kind, printerName, engine: settings?.printEngine || config.printEngine, settings });
  try {
    const engine = settings?.printEngine || config.printEngine || 'windows-normal';
    let result;
    if (engine === 'escpos') {
      result = await EscPosPrinterService.test(request.kind, printerName, settings);
    } else {
      const isFull = request.kind === 'full';
      const payload: PrintReceiptPayload = {
        invoiceNumber: isFull ? 'TEST-FULL-XP80C' : 'TEST-SIMPLE-XP80C', reference: isFull ? 'TEST-FULL-XP80C' : 'TEST-SIMPLE-XP80C', cashierName: 'Printer Diagnostic', date: new Date().toISOString(),
        items: isFull ? Array.from({ length: 5 }, (_, i) => ({ name: `منتج غزل التجريبي ${i + 1}`, quantity: i + 1, unitPriceFils: 1250, totalFils: (i + 1) * 1250 })) : [{ name: 'اختبار بسيط XP-80C', quantity: 1, unitPriceFils: 1000, totalFils: 1000 }],
        subtotalFils: isFull ? 18750 : 1000, taxFils: 0, discountFils: 0, grossTotalFils: isFull ? 18750 : 1000, paymentMethod: 'CASH',
        settings: { ...settings, printerName, receiptPaperWidth: '80mm', receiptContentWidthMm: 70, receiptOffsetXmm: 0, receiptOffsetYmm: 0, receiptScale: 1 }
      };
      result = isFull
        ? await ThermalPrinterService.printThermalReceipt(payload, printerName, engine === 'windows-silent', false)
        : await ThermalPrinterService.printSimpleDiagnostic(printerName, engine === 'windows-silent');
    }
    logPrintEvent({ type: 'test-result', kind: request.kind, printerName, elapsedMs: Date.now() - started, result });
    return result;
  } catch (error) {
    const failure = { success: false, error: error instanceof Error ? error.message : String(error) };
    logPrintEvent({ type: 'test-error', kind: request.kind, printerName, elapsedMs: Date.now() - started, error: failure.error });
    return failure;
  }
});

ipcMain.handle('export-receipt-pdf', async (_event, payload: PrintReceiptPayload) => {
  const settings = payload.settings || {};
  const rows = payload.items.map(item => `<tr><td>${String(item.name).replace(/[&<>]/g, '')}</td><td>${item.quantity}</td><td>${(item.totalFils / 1000).toFixed(3)}</td></tr>`).join('');
  const html = payload.renderedHtml || `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{margin:0}body{font-family:Arial,Tahoma,sans-serif;width:72mm;margin:0;padding:5mm;color:#000}h1{text-align:center;font-size:20px}table{width:100%;border-collapse:collapse}td{padding:4px 0;border-bottom:1px dotted #777}td:last-child{direction:ltr;text-align:left}</style><h1>GHAZAL</h1><div>${settings.receiptHeader || 'محل غزل للمكياج والعناية'}</div><div>رقم: ${payload.invoiceNumber || payload.reference}</div><hr><table><tbody>${rows}</tbody></table><hr><b>الإجمالي: ${(payload.grossTotalFils / 1000).toFixed(3)} د.أ</b><p>${settings.receiptFooter || 'شكراً لتسوقكم من محل غزل ❤️'}</p></html>`;
  const win = new BrowserWindow({ show: false, width: 340, height: 700, webPreferences: { nodeIntegration: false, contextIsolation: true } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => Promise.all(Array.from(document.images).map(i => i.decode().catch(() => {}))))');
    const pdf = await win.webContents.printToPDF({ printBackground: true, margins: { marginType: 'none' } });
    const out = path.join(app.getPath('downloads'), `GHAZAL-${payload.invoiceNumber || payload.reference || Date.now()}.pdf`);
    fs.writeFileSync(out, pdf);
    logPrintEvent({ type: 'pdf-export', path: out, bytes: pdf.length, invoiceNumber: payload.invoiceNumber });
    return { success: true, path: out };
  } catch (error) { return { success: false, error: error instanceof Error ? error.message : String(error) }; }
  finally { if (!win.isDestroyed()) win.close(); }
});

ipcMain.handle('print-receipt', async (_event, payload: PrintReceiptPayload) => {
  const config = loadConfig();
  let targetPrinter = payload.settings?.printerName || config.printerName;
  if (targetPrinter && targetPrinter !== config.printerName) {
    config.printerName = targetPrinter;
    saveConfig(config);
  }

  // Auto-detect thermal/receipt printer automatically if not explicitly pinned
  if (!targetPrinter && mainWindow) {
    try {
      const printers = await mainWindow.webContents.getPrintersAsync();
      const thermalKeywords = [
        'pos', 'thermal', 'receipt', '80mm', '58mm', 'xp-', 'rp-', 'zj-', 
        'epson', 'star', 'bixolon', 'citizen', 'rongta', 'xprinter', 'printer', 
        'طابعة', 'إيصال', 'حرارية'
      ];

      const foundThermal = printers.find(p => (p.name || '').toLowerCase() === 'xp-80c') || printers.find(p => {
        const n = (p.name || '').toLowerCase();
        const d = (p.description || '').toLowerCase();
        return thermalKeywords.some(kw => n.includes(kw) || d.includes(kw));
      });

      if (foundThermal) {
        targetPrinter = foundThermal.name;
        config.printerName = foundThermal.name;
        saveConfig(config);
        console.log(`[Auto-Detected Thermal Printer]: ${targetPrinter}`);
      } else {
        const defaultPrinter = printers.find(p => p.isDefault);
        if (defaultPrinter) {
          targetPrinter = defaultPrinter.name;
          console.log(`[Using Windows Default Printer]: ${targetPrinter}`);
        }
      }
    } catch (detectErr) {
      console.warn('Printer auto-detection error:', detectErr);
    }
  }

  const requestedEngine = payload.settings?.printEngine || config.printEngine || 'windows-normal';
  const engine = requestedEngine === 'windows' ? 'windows-normal' : requestedEngine;
  if (engine === 'escpos') {
    if (!targetPrinter) return { success: false, error: 'يجب اختيار اسم طابعة Windows لاستخدام ESC/POS RAW' };
    const started = Date.now();
    const result = await EscPosPrinterService.print(payload, targetPrinter);
    logPrintEvent({ type: 'receipt', printerName: targetPrinter, engine, elapsedMs: Date.now() - started, result, invoiceNumber: payload.invoiceNumber });
    return result;
  }
  const result = await ThermalPrinterService.printThermalReceipt(payload, targetPrinter, engine !== 'windows-normal');
  logPrintEvent({ type: 'receipt', printerName: targetPrinter || '', engine, result, invoiceNumber: payload.invoiceNumber });
  return result;
});

ipcMain.handle('open-cash-drawer', async () => {
  // ESC/POS Cash Drawer Kick Pin 2 Pulse command: ESC p 0 25 250 (\x1B\x70\x00\x19\xFA)
  // In production, sent via raw driver or serial/USB port
  console.log('Sending Cash Drawer Kick signal...');
  return true;
});

ipcMain.handle('toggle-fullscreen', async () => {
  if (mainWindow) {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
  }
});

ipcMain.handle('get-app-version', async () => {
  return app.getVersion();
});

// App Lifecycle
app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  globalShortcut.unregisterAll();
  if (process.platform !== 'darwin') app.quit();
});
