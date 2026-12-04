import { describe, it, expect, beforeAll, vi } from 'vitest';
import fs from 'node:fs';
import 'fake-indexeddb/auto';
import {
  startingDocument,
  pathNode,
  shapePath,
  pointTransform,
  pointInverse,
  transformPath,
  pathD,
  validateDocument,
  textNode,
  uid,
  bounds,
} from '../src/core/model';
import { DocumentHistory } from '../src/core/history';
import { importSVG, loadFonts, regenerateText, textInputSize } from '../src/core/importers';
import { toSVG } from '../src/core/exports';
import {
  saveProject,
  loadProject,
  createHandoff,
  consumeHandoff,
  listProjects,
} from '../src/core/storage';
beforeAll(async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const data = fs.readFileSync('public/fonts/' + url.split('/').at(-1));
    return {
      ok: true,
      arrayBuffer: async () =>
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    };
  });
  await loadFonts('/fonts/');
});
describe('editable geometry', () => {
  it('sizes canvas text inputs for spaces and empty lines without relying on contours', () => {
    for (const font of ['barlow', 'space', 'dm']) {
      const node = textNode('OPEN');
      node.text!.font = font;
      const initial = textInputSize(node);
      node.text!.value = 'OPEN     ';
      expect(textInputSize(node).width).toBeGreaterThan(initial.width);
      node.text!.value = 'OPEN\n\n';
      expect(textInputSize(node).height).toBeCloseTo(initial.height + node.text!.size * 2.5);
      node.text!.value = '';
      expect(textInputSize(node).width).toBeGreaterThan(0);
      expect(textInputSize(node).height).toBeGreaterThan(0);
    }
  });
  it('bounds the visible Bézier curve rather than its off-curve handles', () => {
    const node = pathNode('Arch', [
      {
        closed: false,
        anchors: [
          { x: 0, y: 0, out: { x: 0, y: 200 } },
          { x: 100, y: 0, in: { x: 100, y: 200 } },
        ],
      },
    ]);
    expect(bounds(node)).toEqual({ x: 0, y: 0, width: 100, height: 150 });
    node.transform = { x: 20, y: 30, scaleX: 2, scaleY: 2, rotation: 90 };
    const rotated = bounds(node);
    expect(rotated.x).toBeCloseTo(-280);
    expect(rotated.y).toBeCloseTo(30);
    expect(rotated.width).toBeCloseTo(300);
    expect(rotated.height).toBeCloseTo(200);
  });
  it('round trips a rotated, nonuniform transform', () => {
    const p = { x: 72, y: -16 },
      t = { x: 100, y: 200, scaleX: 2, scaleY: 0.7, rotation: 37 };
    const result = pointInverse(pointTransform(p, t), t);
    expect(result.x).toBeCloseTo(p.x);
    expect(result.y).toBeCloseTo(p.y);
  });
  it('keeps curve handles and closure through transforms', () => {
    const p = shapePath('ellipse', { x: 10, y: 20 }, { x: 110, y: 80 });
    const result = transformPath(p, { x: 20, y: 30, scaleX: 2, scaleY: 2, rotation: 0 });
    expect(result.closed).toBe(true);
    expect(result.anchors[0].out).toBeDefined();
    expect(pathD(result)).toContain(' C ');
    expect(pathD(result)).toMatch(/Z$/);
  });
  it('regenerates text contours and preserves editable text source', () => {
    const n = regenerateText(textNode('OPEN'));
    expect(n.paths.length).toBeGreaterThan(4);
    expect(n.text?.value).toBe('OPEN');
    expect(n.paths.every((p) => p.closed)).toBe(true);
    const next = regenerateText({ ...n, text: { ...n.text!, value: 'OO' } });
    expect(next.paths).toHaveLength(4);
  });
  it('supports multiple lines and font choices', () => {
    const a = regenerateText({
      ...textNode('A\nB'),
      text: { value: 'A\nB', font: 'space', size: 100, spacing: 2, align: 'center' },
    });
    expect(a.paths.some((p) => p.anchors.some((a) => a.y > 100))).toBe(true);
    const b = regenerateText({ ...a, text: { ...a.text!, font: 'dm' } });
    expect(b.paths).not.toEqual(a.paths);
  });
});
describe('SVG pipeline', () => {
  it('preserves nested transforms, separate hole contours, and stroke color', () => {
    const { nodes } = importSVG(
      '<svg xmlns="http://www.w3.org/2000/svg"><g transform="translate(10,20) scale(2)"><path stroke="#00ff00" fill="none" d="M0 0L40 0L40 40L0 40Z M10 10L10 30L30 30L30 10Z"/></g></svg>',
      false,
    );
    expect(nodes[0].paths).toHaveLength(2);
    expect(nodes[0].paths[0].anchors[0]).toEqual({ x: 10, y: 20, in: undefined });
    expect(nodes[0].style.color).toBe('#00ff00');
  });
  it('imports primitives and warns about unsupported elements', () => {
    const result = importSVG(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="20" height="30"/><text>hello</text><image href="https://example.test/a.png"/></svg>',
    );
    expect(result.nodes.length).toBe(1);
    expect(result.warnings).toHaveLength(2);
  });
  it('rejects malformed and empty files', () => {
    expect(() => importSVG('<svg><path')).toThrow();
    expect(() => importSVG('<svg xmlns="http://www.w3.org/2000/svg"/>')).toThrow('No usable paths');
  });
  it('exports transformed paths that reimport in the same document coordinates', () => {
    const doc = startingDocument();
    doc.nodes = [
      pathNode('curve', [shapePath('ellipse', { x: 50, y: 60 }, { x: 250, y: 180 })], '#65e6ff'),
    ];
    doc.nodes[0].transform = { x: 30, y: 40, scaleX: 1.4, scaleY: 0.8, rotation: 30 };
    const imported = importSVG(toSVG(doc), false);
    expect(imported.nodes[0].style.color).toBe('#65e6ff');
    expect(imported.nodes[0].paths[0].anchors[0].x).toBeCloseTo(
      transformPath(doc.nodes[0].paths[0], doc.nodes[0].transform).anchors[0].x,
    );
  });
});
describe('history and portability', () => {
  it('groups a drag into one undo entry and clears redo after a new edit', () => {
    const h = new DocumentHistory(),
      doc = startingDocument();
    h.begin(doc);
    const dragged = { ...doc, name: 'drag 1' };
    h.begin(dragged);
    const final = { ...doc, name: 'drag 2' };
    h.commit(final);
    expect(h.past).toHaveLength(1);
    expect(h.undo(final).name).toBe(doc.name);
    expect(h.redo(doc).name).toBe('drag 2');
    h.undo(final);
    h.begin(doc);
    h.commit({ ...doc, name: 'new edit' });
    expect(h.future).toHaveLength(0);
  });
  it('validates project round trips and rejects unsupported versions and unsafe images', () => {
    const d = startingDocument();
    expect(validateDocument(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(() => validateDocument({ ...d, version: 2 })).toThrow();
    d.nodes[0].kind = 'reference';
    d.nodes[0].image = { data: 'https://example.test/a.png', width: 200, height: 100, opacity: 1 };
    expect(() => validateDocument(d)).toThrow('invalid reference');
  });
  it('rejects nonfinite geometry and duplicate ids', () => {
    const d = startingDocument();
    d.nodes[1].id = d.nodes[0].id;
    expect(() => validateDocument(d)).toThrow('invalid object');
    d.nodes[1].id = uid();
    d.nodes[0].paths[0].anchors[0].x = NaN;
    expect(() => validateDocument(d)).toThrow('invalid paths');
  });
  it('autosaves and opens reusable handoffs as separate projects', async () => {
    const original = startingDocument();
    await saveProject(original);
    const modified = { ...original, name: 'Gallery edit' };
    const key = await createHandoff(modified);
    const imported = await consumeHandoff(key);
    expect(imported?.id).not.toBe(original.id);
    expect((await loadProject(original.id))?.name).toBe(original.name);
    expect(imported?.name).toContain('Gallery edit');
    const second = await consumeHandoff(key);
    expect(second?.id).not.toBe(imported?.id);
    expect(second?.name).toBe(imported?.name);
    expect((await listProjects()).length).toBeGreaterThanOrEqual(2);
  });
});
