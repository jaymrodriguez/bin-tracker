import qrcode from 'qrcode-generator';

// Sticker sheet layout, in inches. Avery 5163 / 8163: US Letter, 4 x 2 in labels,
// 2 across and 5 down. To support another sheet, change only this object.
export const SHEET = {
  name: 'Avery 5163 / 8163 (4 × 2 in, 10 per sheet)',
  pageWidth: 8.5,
  pageHeight: 11,
  labelWidth: 4,
  labelHeight: 2,
  columns: 2,
  rows: 5,
  marginTop: 0.5,
  marginLeft: 0.15625,
  columnGap: 0.1875,
  rowGap: 0,
};

export const LABELS_PER_SHEET = SHEET.columns * SHEET.rows;

export type LabelBin = {
  id: string;
  bin_number: number;
  name: string | null;
  locationPath: string;
};

// What the QR code contains. Scanning it with the iPhone Camera app opens the bin in BinTrack.
export function binLink(binId: string) {
  return `bintrack://bin/${binId}`;
}

// The QR code as an SVG, drawn locally (no network, nothing sent to outside services).
export function qrSvg(text: string) {
  const qr = qrcode(0, 'M'); // version chosen automatically, ~15% error correction
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const quiet = 2; // white border, in modules
  let path = '';
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row, col)) path += `M${col + quiet},${row + quiet}h1v1h-1z`;
    }
  }
  const box = size + quiet * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}" shape-rendering="crispEdges"><rect width="${box}" height="${box}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function labelHtml(bin: LabelBin) {
  return `
    <div class="qr">${qrSvg(binLink(bin.id))}</div>
    <div class="text">
      <div class="kicker">BIN</div>
      <div class="num">${bin.bin_number}</div>
      ${bin.name ? `<div class="name">${escapeHtml(bin.name)}</div>` : ''}
      <div class="loc">${escapeHtml(bin.locationPath)}</div>
    </div>`;
}

// One HTML document, one page per sheet. `startPosition` (1-based) skips stickers
// already used on the first sheet. `outlines` draws label borders for a plain-paper test print.
export function labelSheetsHtml(bins: LabelBin[], startPosition = 1, outlines = false) {
  const slots: (LabelBin | null)[] = [...Array(Math.max(0, startPosition - 1)).fill(null), ...bins];
  const pages: (LabelBin | null)[][] = [];
  for (let i = 0; i < slots.length; i += LABELS_PER_SHEET) pages.push(slots.slice(i, i + LABELS_PER_SHEET));

  const s = SHEET;
  const sheets = pages
    .map((page) => {
      const labels = page
        .map((bin, i) => {
          if (!bin) return '';
          const col = i % s.columns;
          const row = Math.floor(i / s.columns);
          const left = s.marginLeft + col * (s.labelWidth + s.columnGap);
          const top = s.marginTop + row * (s.labelHeight + s.rowGap);
          return `<div class="label" style="left:${left}in;top:${top}in">${labelHtml(bin)}</div>`;
        })
        .join('');
      return `<div class="sheet">${labels}</div>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
  @page { size: ${s.pageWidth}in ${s.pageHeight}in; margin: 0; }
  html, body { margin: 0; padding: 0; }
  .sheet { position: relative; width: ${s.pageWidth}in; height: ${s.pageHeight}in; overflow: hidden; page-break-after: always; }
  .sheet:last-child { page-break-after: auto; }
  .label {
    position: absolute; width: ${s.labelWidth}in; height: ${s.labelHeight}in; box-sizing: border-box;
    padding: 0.18in; display: flex; align-items: center; gap: 0.16in; overflow: hidden;
    font-family: -apple-system, Helvetica, Arial, sans-serif; color: #000;
    ${outlines ? 'outline: 1px dashed #999; outline-offset: -1px;' : ''}
  }
  .qr { width: 1.6in; height: 1.6in; flex: none; }
  .qr svg { width: 100%; height: 100%; display: block; }
  .text { flex: 1; min-width: 0; }
  .kicker { font-size: 10pt; font-weight: 700; letter-spacing: 0.12em; color: #444; }
  .num { font-size: 56pt; font-weight: 800; line-height: 1; }
  .name { font-size: 12pt; font-weight: 600; line-height: 1.15; margin-top: 0.06in; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .loc { font-size: 9pt; color: #444; margin-top: 0.03in; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style></head><body>${sheets}</body></html>`;
}
