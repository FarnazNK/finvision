import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export async function readPdf(file: File) {
  const task = getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: false });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 20) throw new Error('Use a PDF of up to 20 pages.');
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.map(item => 'str' in item ? item.str : '').join(' ').trim();
      if (!text) throw new Error('A page has no selectable text. Enter the invoice manually.');
      pages.push(text);
    }
    return pages.join('\n');
  } finally {
    await task.destroy();
  }
}
