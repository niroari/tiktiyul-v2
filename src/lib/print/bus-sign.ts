// A4-landscape bus sign, designed for black & white printing.
// One SVG is used for both the printed page and the on-screen preview, so they always match.

export type BusSign = { num: string; classes: string };

const SIGN_FONT_URL = "https://fonts.googleapis.com/css2?family=Rubik:wght@700;900&display=swap";

const FONT = "Rubik, Arial, 'Noto Sans Hebrew', sans-serif";
const LINE = 1.16; // line height, in em
const CAP = 0.7;   // digit height, in em

// Areas inside the 1188×840 viewBox (297×210mm × 4)
const CLASS_BOX = { x: 56, y: 60, w: 444, h: 680 };
const NUM_BOX = { x: 700, y: 196, w: 430, h: 580 };
const LOGO = { cx: 616, cy: 698, r: 94 };
const ROAD = "M670 -50L640 0Q520 210 610 420T590 840L560 890";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Loads the sign font into a document. Resolves after 3s at most; without the font, text falls back to Arial. */
export async function loadSignFont(doc: Document): Promise<void> {
  const load = async () => {
    if (!doc.querySelector("link[data-sign-font]")) {
      const link = doc.createElement("link");
      link.rel = "stylesheet";
      link.href = SIGN_FONT_URL;
      link.dataset.signFont = "";
      await new Promise((resolve) => {
        link.onload = link.onerror = resolve;
        doc.head.appendChild(link);
      });
    }
    await Promise.all([doc.fonts.load("900 100px Rubik", "א׳1"), doc.fonts.load("700 100px Rubik", "א׳1")]);
  };
  await Promise.race([load().catch(() => {}), new Promise<void>((resolve) => setTimeout(resolve, 3000))]);
}

let ctx: CanvasRenderingContext2D | null = null;

/** Text width in em. */
function emWidth(text: string): number {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * 0.65;
  ctx.font = `900 100px ${FONT}`;
  return ctx.measureText(text).width / 100;
}

/** "ט׳1, ט׳2 (א׳)" → one entry per class. Without commas, splits before each Hebrew word. */
function splitClasses(classes: string): string[] {
  const separator = /[,;\n]/.test(classes) ? /[,;\n]+/ : /\s+(?=[א-ת])/;
  return classes.split(separator).map((s) => s.trim()).filter(Boolean);
}

function classesSvg(classes: string): string {
  const items = splitClasses(classes);
  if (!items.length) return "";

  const widest = Math.max(...items.map(emWidth));
  const { x, y, w, h } = CLASS_BOX;

  // One or two columns – whichever allows larger text
  const [best] = [1, 2]
    .map((cols) => {
      const rows = Math.ceil(items.length / cols);
      const colW = (w - (cols - 1) * 36) / cols;
      return { cols, rows, colW, size: Math.min(colW / widest, h / (rows * LINE)) };
    })
    .sort((a, b) => b.size - a.size);

  const { cols, rows, colW, size } = best;
  const top = y + h / 2 - (rows * size * LINE) / 2;

  return items
    .map((item, i) => {
      const col = i % cols;
      const isLoneLast = cols === 2 && i === items.length - 1 && col === 0;
      // Columns run right-to-left
      const cx = isLoneLast ? x + w / 2 : x + w - colW / 2 - col * (colW + 36);
      const baseline = top + (Math.floor(i / cols) + 0.5) * size * LINE + (size * CAP) / 2;
      return `<text x="${cx}" y="${baseline}" font-size="${size}" font-weight="900" text-anchor="middle" direction="rtl">${esc(item)}</text>`;
    })
    .join("");
}

function numberSvg(num: string): string {
  const text = num.replace(/^\s*אוטובוס\s*/, "").trim();
  if (!text) return "";
  const { x, y, w, h } = NUM_BOX;
  const size = Math.min(w / emWidth(text), h / CAP);
  return `<text x="${x + w / 2}" y="${y + h / 2 + (size * CAP) / 2}" font-size="${size}" font-weight="900" text-anchor="middle">${esc(text)}</text>`;
}

function logoSvg(logo: string): string {
  if (!logo) return "";
  const { cx, cy, r } = LOGO;
  const side = r * 1.5;
  // Ring is drawn last so a logo with an opaque white background doesn't cut into it
  return `<clipPath id="sign-logo"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/>
    <image href="${esc(logo)}" x="${cx - side / 2}" y="${cy - side / 2}" width="${side}" height="${side}" preserveAspectRatio="xMidYMid meet" clip-path="url(#sign-logo)" onerror="this.remove()"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#000" stroke-width="9"/>`;
}

/** Call `loadSignFont` first: text is sized by measuring it. */
export function buildBusSignSvg(bus: BusSign, logo: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1188 840" style="display:block;width:100%;height:100%" font-family="${FONT}" fill="#000">
    <rect width="1188" height="840" fill="#fff"/>
    <path d="${ROAD}" fill="none" stroke="#000" stroke-width="70"/>
    <path d="${ROAD}" fill="none" stroke="#fff" stroke-width="9" stroke-dasharray="46 32"/>
    <path d="M-10 -10H1198V850H-10ZM56 25H1132A31 31 0 0 1 1163 56V784A31 31 0 0 1 1132 815H56A31 31 0 0 1 25 784V56A31 31 0 0 1 56 25Z" fill="#fff" fill-rule="evenodd"/>
    <rect x="25" y="25" width="1138" height="790" rx="31" fill="none" stroke="#000" stroke-width="7"/>
    <rect x="730" y="62" width="380" height="112" rx="56"/>
    <text x="920" y="143" font-size="74" font-weight="700" fill="#fff" text-anchor="middle" direction="rtl">אוטובוס</text>
    ${numberSvg(bus.num)}
    ${classesSvg(bus.classes)}
    ${logoSvg(logo)}
  </svg>`;
}
