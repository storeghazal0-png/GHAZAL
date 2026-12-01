// Code 128 (Subset B) Standard Barcode Generator
// Produces 100% standard, laser-scannable Code 128 barcodes with preserved quiet zones

const PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
];

export interface BarcodeBar {
  x: number;
  width: number;
}

export function encodeCode128B(
  rawText: string,
  quietZoneModules: number = 10
): { bars: BarcodeBar[]; totalWidth: number; validText: string; quietZone: number } {
  const quietZone = Math.max(10, Math.min(24, Math.round(quietZoneModules || 10)));
  // Filter ASCII 32 to 126 deterministically (never random)
  const sanitized = String(rawText || '').trim().replace(/[^\x20-\x7E]/g, '');
  const validText = sanitized || '0';
  const codes: number[] = [104]; // Start Code B
  let checksum = 104;

  for (let i = 0; i < validText.length; i++) {
    const code = validText.charCodeAt(i) - 32;
    codes.push(code);
    checksum += code * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(106); // Stop Code

  const patterns = codes.map(c => PATTERNS[c] || PATTERNS[0]).join('');

  const bars: BarcodeBar[] = [];
  let currentX = quietZone;
  let isBar = true;

  for (let i = 0; i < patterns.length; i++) {
    const width = parseInt(patterns[i], 10);
    if (isBar) {
      bars.push({ x: currentX, width });
    }
    currentX += width;
    isBar = !isBar;
  }

  const totalWidth = currentX + quietZone;
  return { bars, totalWidth, validText, quietZone };
}

export interface Code128SvgMarkupOptions {
  value: string;
  barHeightPx?: number;
  widthPercent?: number;
  quietZoneModules?: number;
}

export function generateCode128BarsSvgMarkup({
  value,
  barHeightPx = 48,
  widthPercent = 92,
  quietZoneModules = 12,
}: Code128SvgMarkupOptions): { svgMarkup: string; validText: string; totalWidth: number } {
  const { bars, totalWidth, validText } = encodeCode128B(value, quietZoneModules);
  const safeHeight = Math.max(20, Math.min(140, Math.round(barHeightPx)));
  const safeWidthPct = Math.max(40, Math.min(100, Math.round(widthPercent)));

  const rects = bars
    .map(
      (b) =>
        `<rect x="${b.x}" y="0" width="${b.width}" height="${safeHeight}" fill="#000000" />`
    )
    .join('');

  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${safeHeight}" width="${safeWidthPct}%" height="${safeHeight}px" preserveAspectRatio="none" shape-rendering="crispEdges" style="display:block;margin:0 auto;background:#FFFFFF;">` +
    `<rect width="${totalWidth}" height="${safeHeight}" fill="#FFFFFF" />` +
    rects +
    `</svg>`;

  return { svgMarkup, validText, totalWidth };
}
