/**
 * Reads photos, scans and PDFs in the browser. The file is never uploaded.
 *
 * PDFs with real text are read directly. Anything else goes through PP-OCRv6 small, an open model
 * by the PaddleOCR team (Apache-2.0), which is downloaded only when the first image is added.
 */
import type { PaddleOCR } from '@paddleocr/paddleocr-js';
import type { TextItem } from './invoiceFields';

type Engine = Awaited<ReturnType<typeof PaddleOCR.create>>;
const RUNTIME = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.3/dist/'; // The version the package is built for.
const MODEL_HOST = 'https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/';
const MODELS = [
  { name: 'PP-OCRv6_small_det', size: 9_950_000 },
  { name: 'PP-OCRv6_small_rec', size: 21_500_000 },
];
const MAX_SIDE = 2000;
const MAX_SCANNED_PAGES = 5;

export interface ReadDocument { items: TextItem[]; preview: string; scanned: boolean }
export type Progress = (message: string, share?: number) => void;

let engine: Promise<Engine> | undefined;

async function download(onProgress: Progress): Promise<string[]> {
  const total = MODELS.reduce((sum, model) => sum + model.size, 0);
  let done = 0;
  const urls: string[] = [];
  for (const { name } of MODELS) {
    const response = await fetch(`${MODEL_HOST}${name}_onnx_infer.tar`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok || !response.body) throw new Error('The text reader could not be downloaded. Try again or type the details in.');
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      chunks.push(part.value);
      done += part.value.length;
      onProgress('Downloading the text reader (first time only)', Math.min(0.99, done / total));
    }
    urls.push(URL.createObjectURL(new Blob(chunks)));
  }
  return urls;
}

function loadEngine(onProgress: Progress): Promise<Engine> {
  if (engine) return engine;
  const starting = (async () => {
    onProgress('Downloading the text reader (first time only)', 0);
    const [{ PaddleOCR }, [det, rec]] = await Promise.all([import('@paddleocr/paddleocr-js'), download(onProgress)]);
    onProgress('Starting the text reader');
    try {
      return await PaddleOCR.create({
        textDetectionModelName: MODELS[0].name, textDetectionModelAsset: { url: det },
        textRecognitionModelName: MODELS[1].name, textRecognitionModelAsset: { url: rec },
        worker: true, ortOptions: { backend: 'wasm', wasmPaths: RUNTIME },
      });
    } finally {
      URL.revokeObjectURL(det);
      URL.revokeObjectURL(rec);
    }
  })();
  engine = starting;
  starting.catch(() => { engine = undefined; }); // Allow another try.
  return starting;
}

function canvas(width: number, height: number) {
  const element = document.createElement('canvas');
  element.width = Math.round(width);
  element.height = Math.round(height);
  return element;
}

function turned(source: HTMLCanvasElement, degrees: 90 | 180 | 270) {
  const side = degrees !== 180;
  const out = canvas(side ? source.height : source.width, side ? source.width : source.height);
  const context = out.getContext('2d')!;
  context.translate(out.width / 2, out.height / 2);
  context.rotate(degrees * Math.PI / 180);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}

interface Scan { items: TextItem[]; quality: number; upright: boolean; page: HTMLCanvasElement }

async function scan(reader: Engine, page: HTMLCanvasElement): Promise<Scan> {
  const [result] = await reader.predict(page);
  const items: TextItem[] = [];
  let quality = 0;
  let tall = 0;
  for (const { poly, text, score } of result.items) {
    if (score < 0.5 || !text.trim()) continue;
    const [a, b, c, d] = poly.map(([x, y]) => ({ x, y }));
    const w = Math.hypot(b.x - a.x, b.y - a.y);
    const h = Math.hypot(d.x - a.x, d.y - a.y);
    if (text.trim().length > 3 && Math.max(a.y, b.y, c.y, d.y) - Math.min(a.y, b.y, c.y, d.y) >
        1.5 * (Math.max(a.x, b.x, c.x, d.x) - Math.min(a.x, b.x, c.x, d.x))) tall++;
    items.push({ text, x: (a.x + d.x) / 2, y: (a.y + d.y) / 2, w, h, slope: b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x) });
    quality += score * text.length;
  }
  return { items, quality, upright: items.length >= 4 && tall < items.length / 2, page };
}

/** Tries the other ways up when little text is found or the lines run up the page. */
async function readPage(reader: Engine, page: HTMLCanvasElement, onProgress: Progress): Promise<Scan> {
  let best = await scan(reader, page);
  if (best.upright && best.quality > 40) return best;
  for (const degrees of [90, 270, 180] as const) {
    onProgress('Turning the page to find the text');
    const next = await scan(reader, turned(page, degrees));
    if (next.upright && (!best.upright || next.quality > best.quality)) best = next;
  }
  return best;
}

const picture = (page: HTMLCanvasElement) => page.toDataURL('image/jpeg', 0.8);

async function readPhoto(file: File, onProgress: Progress): Promise<ReadDocument> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This image could not be opened. Use a JPG or PNG.');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const page = canvas(bitmap.width * scale, bitmap.height * scale);
  page.getContext('2d')!.drawImage(bitmap, 0, 0, page.width, page.height);
  bitmap.close();
  const reader = await loadEngine(onProgress);
  onProgress('Reading the image');
  const best = await readPage(reader, page, onProgress);
  return { items: best.items, preview: picture(best.page), scanned: true };
}

async function readPdf(file: File, onProgress: Progress): Promise<ReadDocument> {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
    import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 20) throw new Error('Use a PDF of up to 20 pages.');
    const items: TextItem[] = [];
    let preview = '';
    let offset = 0;
    let scans = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const size = page.getViewport({ scale: 1 });
      const view = page.getViewport({ scale: Math.min(2, MAX_SIDE / Math.max(size.width, size.height)) });
      const sheet = canvas(view.width, view.height);
      const text = (await page.getTextContent()).items.flatMap((piece): TextItem[] => {
        if (!('str' in piece) || !piece.str.trim()) return [];
        const [x, y] = view.convertToViewportPoint(piece.transform[4], piece.transform[5]);
        return [{ text: piece.str, x, y, w: piece.width * view.scale, h: Math.max(8, piece.height * view.scale) }];
      });
      let found = text;
      if (!text.length || !preview) await page.render({ canvas: sheet, canvasContext: sheet.getContext('2d')!, viewport: view }).promise;
      let shown = sheet;
      if (!text.length) {
        if (++scans > MAX_SCANNED_PAGES) throw new Error(`Use a scan of up to ${MAX_SCANNED_PAGES} pages.`);
        const reader = await loadEngine(onProgress);
        onProgress(pdf.numPages > 1 ? `Reading page ${number} of ${pdf.numPages}` : 'Reading the scan');
        const best = await readPage(reader, sheet, onProgress);
        found = best.items;
        shown = best.page;
      }
      preview ||= picture(shown);
      items.push(...found.map(item => ({ ...item, y: item.y + offset })));
      offset += Math.max(shown.height, sheet.height) + 100;
    }
    return { items, preview, scanned: scans > 0 };
  } finally {
    await task.destroy();
  }
}

export function readDocument(file: File, onProgress: Progress): Promise<ReadDocument> {
  if (file.size > 15 * 1024 * 1024) return Promise.reject(new Error('Each file must be at most 15 MB.'));
  return /\.pdf$/i.test(file.name) ? readPdf(file, onProgress) : readPhoto(file, onProgress);
}
