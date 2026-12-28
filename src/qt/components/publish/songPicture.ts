// The picture that a song has as a video: its cover, whole, over a blurred copy of itself, or a card
// with its title and artist when it has none.
import { t } from '../../lib/i18n.ts';
import { STILL_HEIGHT as H, STILL_WIDTH as W } from '../../lib/song/still.ts';
import { isRtl, linesOf } from '../../lib/song/words.ts';

/** Free space around a cover that does not have the shape of a video. */
const EDGE = 40;
/** A small cover is shown at most this much bigger than it is. */
const GROW = 2;
/** No cover has more dots; such a picture would only fill the memory. */
const DOTS_MAX = 100_000_000;
const FONT =
  "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif";

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error(t('Canvas unavailable'));
  g.imageSmoothingQuality = 'high';
  return g;
}

const unreadable = () =>
  new Error(t('Could not read that image. Try a JPG or PNG.'));

/** Opens a picture. Rejects when it is none. */
export async function openPicture(
  from: Blob | string
): Promise<HTMLImageElement> {
  const url = typeof from === 'string' ? from : URL.createObjectURL(from);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(unreadable());
      img.src = url;
    });
    // Its size is known before it is unpacked.
    const dots = img.naturalWidth * img.naturalHeight;
    if (!dots || dots > DOTS_MAX) throw unreadable();
    await img.decode().catch(() => {
      throw unreadable();
    });
    return img;
  } finally {
    if (typeof from !== 'string') URL.revokeObjectURL(url);
  }
}

/** What to put behind a picture that one can see through: light behind a dark one. Null: one cannot. */
function backing(img: HTMLImageElement): string | null {
  const g = canvas(48, 48);
  g.drawImage(img, 0, 0, 48, 48);
  const { data } = g.getImageData(0, 0, 48, 48);
  let [seen, light, clear] = [0, 0, false];
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    clear ||= a < 0.98;
    seen += a;
    light +=
      (a * (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])) /
      255;
  }
  if (!clear) return null;
  return light / (seen || 1) > 0.55 ? '#1c1f26' : '#f2f3f5';
}

function drawCover(g: CanvasRenderingContext2D, img: HTMLImageElement): void {
  const [w, h] = [img.naturalWidth, img.naturalHeight];
  const behind = backing(img);
  // One that has a video's shape fills it.
  const fills = Math.abs((w * H) / (h * W) - 1) < 0.02;
  const edge = fills ? 0 : EDGE;
  const k = Math.min((W - 2 * edge) / w, (H - 2 * edge) / h, GROW);
  const [cw, ch] = [Math.round(w * k), Math.round(h * k)];
  const [x, y] = [Math.round((W - cw) / 2), Math.round((H - ch) / 2)];

  // Blurred by making it tiny and big again in steps, which every browser can do.
  const cover = Math.max(W / w, H / h);
  const steps = [40, 80, 240, 640];
  let small = canvas(steps[0], (steps[0] * H) / W);
  if (behind) {
    small.fillStyle = behind;
    small.fillRect(0, 0, W, H);
  }
  const f = (steps[0] / W) * cover;
  small.drawImage(
    img,
    (small.canvas.width - w * f) / 2,
    (small.canvas.height - h * f) / 2,
    w * f,
    h * f
  );
  for (const width of steps.slice(1)) {
    const next = canvas(width, (width * H) / W);
    next.drawImage(small.canvas, 0, 0, next.canvas.width, next.canvas.height);
    small = next;
  }
  g.drawImage(small.canvas, 0, 0, W, H);
  g.fillStyle = 'rgba(0, 0, 0, 0.45)';
  g.fillRect(0, 0, W, H);

  g.save();
  g.shadowColor = 'rgba(0, 0, 0, 0.5)';
  g.shadowBlur = 36;
  g.shadowOffsetY = 8;
  g.fillStyle = behind ?? '#000';
  g.fillRect(x, y, cw, ch);
  g.restore();
  // Halved until it is near its size: a big one drawn small at once looks rough.
  let from: CanvasImageSource = img;
  let [fw, fh] = [w, h];
  while (fw > 2 * cw && fh > 2 * ch) {
    const half = canvas(fw / 2, fh / 2);
    half.drawImage(from, 0, 0, half.canvas.width, half.canvas.height);
    [from, fw, fh] = [half.canvas, half.canvas.width, half.canvas.height];
  }
  g.drawImage(from, x, y, cw, ch);
}

/** A colour's angle that stays the same for the same words. */
const hueOf = (text: string) =>
  Array.from(text).reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 3600, 7) /
  10;

function drawCard(
  g: CanvasRenderingContext2D,
  words: { title: string; artist: string }
): void {
  const hue = hueOf(`${words.artist} ${words.title}`);
  const back = g.createLinearGradient(0, 0, W, H);
  back.addColorStop(0, `hsl(${hue} 45% 30%)`);
  back.addColorStop(1, `hsl(${(hue + 40) % 360} 50% 13%)`);
  g.fillStyle = back;
  g.fillRect(0, 0, W, H);

  const width = W - 200;
  const set = (size: number, weight: number) => {
    g.font = `${weight} ${size}px ${FONT}`;
  };
  const measure = (s: string) => g.measureText(s).width;
  const title = words.title.trim();
  let size = 76;
  set(size, 700);
  let lines = title ? linesOf(title, width, 2, measure) : [];
  if (lines[1]?.endsWith('…')) {
    size = 54;
    set(size, 700);
    lines = linesOf(title, width, 3, measure);
  }
  const small = 36;
  set(small, 500);
  const artist = words.artist.trim()
    ? linesOf(words.artist, width, 1, measure)
    : [];

  const note = 170;
  const high =
    note +
    56 +
    lines.length * size * 1.22 +
    (artist.length ? 22 + small * 1.3 : 0);
  let y = (H - high) / 2;

  // Two notes with a beam, on a grid of 24.
  g.save();
  g.translate(W / 2 - note / 2, y);
  g.scale(note / 24, note / 24);
  g.fillStyle = `hsl(${hue} 70% 82%)`;
  g.beginPath();
  g.moveTo(8, 4.6);
  g.lineTo(20.5, 2);
  g.lineTo(20.5, 6.2);
  g.lineTo(8, 8.8);
  g.closePath();
  g.rect(8, 6, 1.9, 12.6);
  g.rect(18.6, 4, 1.9, 12.6);
  g.fill();
  for (const [cx, cy] of [
    [6.6, 18.6],
    [17.2, 16.6],
  ]) {
    g.beginPath();
    g.ellipse(cx, cy, 3.4, 2.6, -0.3, 0, 2 * Math.PI);
    g.fill();
  }
  g.restore();
  y += note + 56;

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  set(size, 700);
  g.direction = isRtl(title) ? 'rtl' : 'ltr';
  for (const line of lines) {
    g.fillText(line, W / 2, y + size * 0.61);
    y += size * 1.22;
  }
  set(small, 500);
  g.fillStyle = 'rgba(255, 255, 255, 0.78)';
  g.direction = isRtl(words.artist) ? 'rtl' : 'ltr';
  for (const line of artist) g.fillText(line, W / 2, y + 22 + small * 0.65);
}

/** The picture of the video: the cover, or without one the title and the artist. */
export async function songPicture(
  cover: Blob | string | null,
  words: { title: string; artist: string }
): Promise<HTMLCanvasElement> {
  const img = cover ? await openPicture(cover) : null;
  const g = canvas(W, H);
  if (img) drawCover(g, img);
  else {
    await document.fonts?.ready;
    drawCard(g, words);
  }
  return g.canvas;
}
