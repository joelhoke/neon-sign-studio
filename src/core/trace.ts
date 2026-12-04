import { importSVG } from './importers';
import type { NeonNode } from './model';
export async function traceImage(
  node: NeonNode,
  threshold: number,
  invert: boolean,
  detail: number,
  signal: AbortSignal,
): Promise<NeonNode[]> {
  if (!node.image) throw Error('Choose a reference image first.');
  const bitmap = await createImageBitmap(await (await fetch(node.image.data)).blob());
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  if (signal.aborted) throw new DOMException('Canceled', 'AbortError');
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/trace.worker.ts', import.meta.url), {
      type: 'module',
    });
    const cleanup = () => {
      worker.terminate();
      signal.removeEventListener('abort', cancel);
      clearTimeout(timeout);
    };
    const cancel = () => {
      cleanup();
      reject(new DOMException('Canceled', 'AbortError'));
    };
    const timeout = setTimeout(() => {
      cleanup();
      reject(Error('Tracing took too long. Try a smaller image or increase simplification.'));
    }, 20000);
    signal.addEventListener('abort', cancel);
    worker.onerror = () => {
      cleanup();
      reject(Error('Tracing failed. Try a simpler image.'));
    };
    worker.onmessage = (e) => {
      cleanup();
      try {
        if (e.data.error) throw Error(e.data.error);
        const xml = new DOMParser().parseFromString(e.data.svg, 'image/svg+xml');
        xml.querySelectorAll('path').forEach((p) => {
          if (p.getAttribute('fill')?.includes('255,255,255')) p.remove();
        });
        const { nodes } = importSVG(new XMLSerializer().serializeToString(xml), false);
        if (!nodes.length) throw Error('No contours found. Adjust the threshold.');
        resolve(
          nodes.map((n) => ({
            ...n,
            name: 'Traced contour',
            style: { ...n.style, color: '#ffb86b', diameter: 5 },
            transform: {
              ...node.transform,
              scaleX: node.transform.scaleX / scale,
              scaleY: node.transform.scaleY / scale,
            },
          })),
        );
      } catch (error) {
        reject(error);
      }
    };
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    worker.postMessage({ id: 1, data, threshold, invert, detail }, [data.data.buffer]);
  });
}
