import { contextBridge, ipcRenderer } from 'electron';

export interface PrintReceiptPayload {
  invoiceNumber: string;
  reference: string;
  cashierName: string;
  date: string;
  items: {
    name: string;
    shade?: string | null;
    quantity: number;
    unitPriceFils: number;
    totalFils: number;
  }[];
  subtotalFils: number;
  taxFils: number;
  discountFils: number;
  grossTotalFils: number;
  paymentMethod: string;
  amountTenderedFils?: number;
  changeDueFils?: number;
  renderedHtml?: string;
  settingsVersion?: number;
  settings?: {
    printEngine?: 'web-print' | 'windows' | 'windows-normal' | 'windows-silent' | 'escpos';
    receiptPaperWidth?: '80mm' | '58mm' | 'custom';
    receiptWidthMm?: number;
    receiptContentWidthMm?: number;
    receiptOffsetXmm?: number;
    receiptOffsetYmm?: number;
    receiptFontSize?: number;
    receiptScale?: number;
    printerName?: string;
    printerDriverName?: string;
    printerPortName?: string;
    printerDpi?: number;
    printableWidthDots?: number;
    feedLines?: number;
    autoCutter?: boolean;
    showShopLogo?: boolean;
    receiptHeader?: string;
    shopSubtitle?: string;
    shopAddress?: string;
    shopPhone?: string;
    thankYouMessage?: string;
    receiptFooter?: string;
    showBarcodeOnReceipt?: boolean;
  };
}

export interface DeviceConfig {
  terminalId: string;
  serverUrl: string;
  printerName?: string;
  autoKickDrawer: boolean;
  printEngine?: 'windows' | 'windows-normal' | 'windows-silent' | 'escpos';
  printerDpi?: number;
  printableWidthDots?: number;
  feedLines?: number;
  autoCutter?: boolean;
}

contextBridge.exposeInMainWorld('electronAPI', {
  // Device Configuration
  getConfig: (): Promise<DeviceConfig> => ipcRenderer.invoke('get-device-config'),
  saveConfig: (cfg: DeviceConfig): Promise<boolean> => ipcRenderer.invoke('save-device-config', cfg),

  // Hardware APIs
  printReceipt: (payload: PrintReceiptPayload): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('print-receipt', payload),
  printerTest: (kind: string, printerName?: string, settings?: PrintReceiptPayload['settings']): Promise<any> =>
    ipcRenderer.invoke('printer-test', { kind, printerName, settings }),
  exportReceiptPdf: (payload: PrintReceiptPayload): Promise<{ success: boolean; path?: string; error?: string }> =>
    ipcRenderer.invoke('export-receipt-pdf', payload),

  openCashDrawer: (): Promise<boolean> => ipcRenderer.invoke('open-cash-drawer'),

  // Printer List
  getPrinters: (): Promise<any[]> => ipcRenderer.invoke('get-system-printers'),
  getPrinterDiagnostics: (printerName?: string): Promise<any> => ipcRenderer.invoke('printer-diagnostics', printerName),

  // App Controls
  toggleFullscreen: (): Promise<void> => ipcRenderer.invoke('toggle-fullscreen'),
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('get-app-version'),
  isDesktop: true
});
