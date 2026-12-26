// Minimal professional document layout on top of pdf-lib (pure JavaScript, no native build, works on Render).
// Handles wrapping, page breaks, headers/footers and page numbers. Standard PDF fonts only, so text is
// restricted to the Latin-1 range; anything else is mapped to a plain equivalent by clean().
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const MAP = { 'π': 'pi', '√': 'sqrt', '≤': '<=', '≥': '>=', '≠': '!=', '∞': 'infinity', 'Δ': 'delta', 'θ': 'theta', '→': '->', '←': '<-', '′': "'", '″': '"', '−': '-', '≈': '~', '∠': 'angle ', '∴': 'therefore', '°': '°', '²': '²', '³': '³' };
const OK_EXTRA = new Set('–—‘’“”•…€™'.split(''));
function clean(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').split('').map(ch => {
    const c = ch.charCodeAt(0);
    if (ch === '\n' || ch === '\t' || (c >= 32 && c < 127) || (c >= 160 && c < 256) || OK_EXTRA.has(ch)) return ch;
    return MAP[ch] !== undefined ? MAP[ch] : '?';
  }).join('').replace(/\t/g, '    ');
}
const hex = h => { const n = parseInt(h.replace('#', ''), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const C = { navy: hex('#1e3a8a'), ink: hex('#1f2937'), muted: hex('#6b7280'), line: hex('#d1d5db'), band: hex('#eef2ff'), amber: hex('#d97706'), green: hex('#047857'), white: hex('#ffffff'), pale: hex('#f9fafb') };

class Doc {
  constructor(pdf, fonts, opts) {
    this.pdf = pdf; this.f = fonts; this.o = opts;
    this.W = 595.28; this.H = 841.89; this.mx = 52; this.top = 74; this.bottom = 62;
    this.page = null; this.y = 0; this.pages = [];
  }
  static async create(opts) {
    const pdf = await PDFDocument.create();
    pdf.setTitle(clean(opts.title)); pdf.setAuthor('ELIMUmaterial'); pdf.setCreator('ELIMUmaterial'); pdf.setProducer('ELIMUmaterial');
    pdf.setSubject(clean(opts.subject || ''));
    const fonts = { r: await pdf.embedFont(StandardFonts.Helvetica), b: await pdf.embedFont(StandardFonts.HelveticaBold), i: await pdf.embedFont(StandardFonts.HelveticaOblique) };
    const d = new Doc(pdf, fonts, opts); d.newPage(); return d;
  }
  get width() { return this.W - this.mx * 2; }
  newPage(noChrome) {
    this.page = this.pdf.addPage([this.W, this.H]); this.pages.push({ page: this.page, chrome: !noChrome });
    this.y = this.H - this.top; return this.page;
  }
  ensure(h) { if (this.y - h < this.bottom) this.newPage(); }
  wrap(text, font, size, maxW) {
    const out = [];
    for (const para of clean(text).split('\n')) {
      const words = para.split(' '); let line = '';
      for (const w of words) {
        const t = line ? line + ' ' + w : w;
        if (font.widthOfTextAtSize(t, size) <= maxW) line = t;
        else { if (line) out.push(line); line = w; while (font.widthOfTextAtSize(line, size) > maxW && line.length > 1) { let k = line.length; while (k > 1 && font.widthOfTextAtSize(line.slice(0, k), size) > maxW) k--; out.push(line.slice(0, k)); line = line.slice(k); } }
      }
      out.push(line);
    }
    return out;
  }
  text(txt, { size = 10.5, bold = false, italic = false, color = C.ink, indent = 0, gap = 3, lh = 1.38, width, keep = 0 } = {}) {
    const font = bold ? this.f.b : italic ? this.f.i : this.f.r, maxW = (width || this.width) - indent;
    const lines = this.wrap(txt, font, size, maxW), lineH = size * lh;
    this.ensure(Math.min(lines.length, Math.max(2, keep || 2)) * lineH);
    for (const ln of lines) {
      this.ensure(lineH);
      this.page.drawText(ln, { x: this.mx + indent, y: this.y - size, size, font, color });
      this.y -= lineH;
    }
    this.y -= gap; return this;
  }
  h1(t) { this.ensure(60); this.y -= 6; this.page.drawRectangle({ x: this.mx, y: this.y - 24, width: this.width, height: 28, color: C.navy }); this.page.drawText(clean(t), { x: this.mx + 10, y: this.y - 16, size: 14, font: this.f.b, color: C.white }); this.y -= 40; return this; }
  h2(t) { this.ensure(50); this.y -= 4; this.text(t, { size: 12, bold: true, color: C.navy, gap: 2 }); this.page.drawLine({ start: { x: this.mx, y: this.y + 2 }, end: { x: this.mx + this.width, y: this.y + 2 }, thickness: 0.8, color: C.line }); this.y -= 6; return this; }
  rule() { this.page.drawLine({ start: { x: this.mx, y: this.y }, end: { x: this.mx + this.width, y: this.y }, thickness: 0.6, color: C.line }); this.y -= 8; return this; }
  space(n) { this.y -= n; return this; }
  // term in bold followed by its explanation, hanging bullet
  point(term, expl, { size = 10.5 } = {}) {
    const lines = this.wrap((term ? term + ': ' : '') + expl, this.f.r, size, this.width - 16), lh = size * 1.38;
    this.ensure(Math.min(lines.length, 2) * lh);
    this.page.drawCircle({ x: this.mx + 4, y: this.y - size / 2 - 0.5, size: 1.8, color: C.navy });
    let first = true;
    for (const ln of lines) {
      this.ensure(lh);
      if (first && term) {
        const tl = clean(term) + ':'; this.page.drawText(tl, { x: this.mx + 14, y: this.y - size, size, font: this.f.b, color: C.navy });
        const w = this.f.b.widthOfTextAtSize(tl + ' ', size);
        this.page.drawText(ln.slice((clean(term) + ': ').length), { x: this.mx + 14 + w, y: this.y - size, size, font: this.f.r, color: C.ink });
      } else this.page.drawText(ln, { x: this.mx + 14, y: this.y - size, size, font: this.f.r, color: C.ink });
      first = false; this.y -= lh;
    }
    this.y -= 3; return this;
  }
  // numbered question: number gutter + wrapped text + right-aligned marks
  question(num, txt, marks, { size = 10.5 } = {}) {
    const lh = size * 1.4, lines = this.wrap(txt, this.f.r, size, this.width - 64);
    this.ensure(Math.min(lines.length, 3) * lh + 4);
    this.page.drawText(clean(String(num)) + '.', { x: this.mx, y: this.y - size, size, font: this.f.b, color: C.navy });
    let first = true;
    for (const ln of lines) {
      this.ensure(lh);
      this.page.drawText(ln, { x: this.mx + 26, y: this.y - size, size, font: this.f.r, color: C.ink });
      if (first && marks != null) { const m = `(${marks} mark${marks === 1 ? '' : 's'})`; this.page.drawText(m, { x: this.mx + this.width - this.f.i.widthOfTextAtSize(m, 9), y: this.y - size, size: 9, font: this.f.i, color: C.muted }); }
      first = false; this.y -= lh;
    }
    this.y -= 2; return this;
  }
  option(letter, txt, size = 10) {
    const lh = size * 1.38, lines = this.wrap(txt, this.f.r, size, this.width - 62); this.ensure(lines.length * lh);
    this.page.drawText(letter + '.', { x: this.mx + 30, y: this.y - size, size, font: this.f.b, color: C.muted });
    for (const ln of lines) { this.ensure(lh); this.page.drawText(ln, { x: this.mx + 46, y: this.y - size, size, font: this.f.r, color: C.ink }); this.y -= lh; }
    return this;
  }
  answerLines(n) { for (let i = 0; i < n; i++) { this.ensure(16); this.page.drawLine({ start: { x: this.mx + 26, y: this.y - 10 }, end: { x: this.mx + this.width, y: this.y - 10 }, thickness: 0.4, color: C.line }); this.y -= 16; } this.y -= 2; return this; }
  box(txt, { fill = C.band, color = C.navy, size = 10 } = {}) {
    const lines = this.wrap(txt, this.f.r, size, this.width - 20), lh = size * 1.4, h = lines.length * lh + 14;
    this.ensure(h + 4); this.page.drawRectangle({ x: this.mx, y: this.y - h, width: this.width, height: h, color: fill });
    let yy = this.y - 8; for (const ln of lines) { this.page.drawText(ln, { x: this.mx + 10, y: yy - size, size, font: this.f.r, color }); yy -= lh; }
    this.y -= h + 6; return this;
  }
  async finish() {
    const total = this.pages.length;
    this.pages.forEach(({ page, chrome }, i) => {
      if (!chrome) return;
      page.drawRectangle({ x: 0, y: this.H - 40, width: this.W, height: 40, color: C.navy });
      page.drawText('ELIMUmaterial', { x: this.mx, y: this.H - 26, size: 12, font: this.f.b, color: C.white });
      const hdr = clean(this.o.header || ''); page.drawText(hdr, { x: this.W - this.mx - this.f.r.widthOfTextAtSize(hdr, 9.5), y: this.H - 25, size: 9.5, font: this.f.r, color: C.white });
      page.drawLine({ start: { x: this.mx, y: 44 }, end: { x: this.W - this.mx, y: 44 }, thickness: 0.5, color: C.line });
      const fl = this.wrap(this.o.footer || '', this.f.i, 7.5, this.W - this.mx * 2 - 90);
      fl.slice(0, 2).forEach((ln, k) => page.drawText(ln, { x: this.mx, y: 32 - k * 9, size: 7.5, font: this.f.i, color: C.muted }));
      const pn = `Page ${i + 1} of ${total}`; page.drawText(pn, { x: this.W - this.mx - this.f.r.widthOfTextAtSize(pn, 8.5), y: 30, size: 8.5, font: this.f.r, color: C.muted });
    });
    return Buffer.from(await this.pdf.save());
  }
}
module.exports = { Doc, C, clean };
