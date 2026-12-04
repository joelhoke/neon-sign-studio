import { createNeonRenderer } from './core/renderer';
import { loadFonts, regenerateText } from './core/importers';
import { createHandoff } from './core/storage';
import {
  pathD,
  pathNode,
  smoothPath,
  transformPath,
  type NeonDocument,
  type NeonNode,
  type Point,
} from './core/model';
export { startingDocument, textNode } from './core/model';
export { loadFonts };
export const normalizeDocument = (doc: NeonDocument): NeonDocument => ({
  ...doc,
  nodes: doc.nodes.map(regenerateText),
});
export const handoff = async (doc: NeonDocument, id?: string) =>
  createHandoff(normalizeDocument(doc), id);
export type GallerySettings = {
  document: NeonDocument;
  tool: 'draw' | 'move' | 'orbit';
  selected: string;
  color: string;
  diameter: number;
};
export async function createGalleryEngine(
  canvas: HTMLCanvasElement,
  settings: GallerySettings,
  onChange: (doc: NeonDocument, selected: string, previous?: NeonDocument) => void,
  fail: (message: string) => void,
) {
  await loadFonts('/assets/gallery/neon-sign-studio/fonts/');
  let current = { ...settings, document: normalizeDocument(settings.document) };
  const renderer = createNeonRenderer(canvas, current.document, fail);
  renderer.setOrbit(current.tool === 'orbit');
  let gesture:
    | { start: Point; points: Point[]; previous: NeonDocument; id: string; original?: NeonNode }
    | undefined;
  const hitCanvas = document.createElement('canvas'),
    ctx = hitCanvas.getContext('2d')!;
  ctx.lineWidth = 20;
  function down(e: PointerEvent) {
    if (e.button !== 0 || current.tool === 'orbit') return;
    const p = renderer.project(e.clientX, e.clientY);
    canvas.setPointerCapture(e.pointerId);
    if (current.tool === 'draw') {
      gesture = {
        start: p,
        points: [p],
        previous: structuredClone(current.document),
        id: crypto.randomUUID(),
      };
    } else {
      const n = [...current.document.nodes]
        .reverse()
        .find(
          (n) =>
            n.visible &&
            !n.locked &&
            n.paths.some((path) =>
              ctx.isPointInStroke(new Path2D(pathD(transformPath(path, n.transform))), p.x, p.y),
            ),
        );
      if (n) {
        gesture = {
          start: p,
          points: [],
          previous: structuredClone(current.document),
          id: n.id,
          original: structuredClone(n),
        };
        onChange(current.document, n.id);
      }
    }
  }
  function move(e: PointerEvent) {
    if (!gesture) return;
    const g = gesture,
      p = renderer.project(e.clientX, e.clientY);
    let doc: NeonDocument;
    if (current.tool === 'draw') {
      if (Math.hypot(p.x - g.points.at(-1)!.x, p.y - g.points.at(-1)!.y) < 3) return;
      g.points.push(p);
      const n = pathNode('Drawn tube', [smoothPath(g.points)], current.color);
      n.id = g.id;
      n.style.diameter = current.diameter;
      doc = { ...g.previous, nodes: [...g.previous.nodes, n] };
    } else if (g.original) {
      doc = {
        ...g.previous,
        nodes: g.previous.nodes.map((n) =>
          n.id === g.id
            ? {
                ...g.original!,
                transform: {
                  ...g.original!.transform,
                  x: g.original!.transform.x + p.x - g.start.x,
                  y: g.original!.transform.y + p.y - g.start.y,
                },
              }
            : n,
        ),
      };
    } else return;
    current = { ...current, document: doc, selected: g.id };
    renderer.update(doc);
    renderer.render(0, false);
  }
  function up() {
    if (!gesture) return;
    const g = gesture;
    gesture = undefined;
    if (current.tool === 'draw' && g.points.length < 2) return;
    onChange(current.document, g.id, g.previous);
  }
  function cancel() {
    if (!gesture) return;
    current = { ...current, document: gesture.previous };
    gesture = undefined;
    renderer.update(current.document);
    renderer.render(0, false);
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  return {
    update(next: GallerySettings) {
      current = { ...next, document: normalizeDocument(next.document) };
      renderer.update(current.document);
      renderer.setOrbit(next.tool === 'orbit');
    },
    render: renderer.render,
    dispose() {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
      renderer.dispose();
    },
  };
}
