import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { Color, SRGBColorSpace, type Curve, type Vector2 } from 'three';
import opentype, { type Font } from 'opentype.js';
import { pathNode, bounds, type Anchor, type NeonNode, type NeonPath } from './model';
export const FONT_OPTIONS = [
  { id: 'barlow', name: 'Barlow Condensed', file: 'barlow.woff' },
  { id: 'space', name: 'Space Grotesk', file: 'space.woff' },
  { id: 'dm', name: 'DM Sans', file: 'dm.woff' },
];
const fonts = new Map<string, Font>();
export async function loadFonts(base = import.meta.env.BASE_URL + 'fonts/') {
  await Promise.all(
    FONT_OPTIONS.map(async (f) => {
      if (fonts.has(f.id)) return;
      const res = await fetch(base + f.file);
      if (!res.ok) throw Error(`Could not load ${f.name}. Try reloading.`);
      fonts.set(f.id, opentype.parse(await res.arrayBuffer()));
    }),
  );
}
// Include spaces and empty lines: contour bounds alone cannot size a text input.
export function textInputSize(n: NeonNode) {
  const text = n.text!;
  const font = fonts.get(text.font);
  const widths = text.value.split('\n').map((line) => {
    if (!font) return line.length * text.size * 0.6;
    const glyphs = font.stringToGlyphs(line);
    return glyphs.reduce(
      (width, glyph, i) =>
        width +
        ((glyph.advanceWidth ?? font.unitsPerEm) * text.size) / font.unitsPerEm +
        (i < glyphs.length - 1
          ? (font.getKerningValue(glyph, glyphs[i + 1]) * text.size) / font.unitsPerEm +
            text.spacing
          : 0),
      0,
    );
  });
  return {
    width: Math.max(text.size * 2, ...widths) + Math.max(0, text.spacing) + text.size * 0.15,
    height: Math.max(1, widths.length) * text.size * 1.25 + text.size * 0.1,
  };
}
export function regenerateText(n: NeonNode): NeonNode {
  if (!n.text || n.kind !== 'text') return n;
  const font = fonts.get(n.text.font);
  if (!font) return n;
  const text = n.text,
    paths: NeonPath[] = [];
  text.value.split('\n').forEach((line, index) => {
    let x = 0;
    const glyphs = font.stringToGlyphs(line);
    const advances = glyphs.map(
      (g, i) =>
        ((g.advanceWidth ?? font.unitsPerEm) * text.size) / font.unitsPerEm +
        (i < glyphs.length - 1
          ? (font.getKerningValue(g, glyphs[i + 1]) * text.size) / font.unitsPerEm + text.spacing
          : 0),
    );
    const width = advances.reduce((a, b) => a + b, 0);
    x = text.align === 'center' ? -width / 2 : text.align === 'right' ? -width : 0;
    glyphs.forEach((glyph, i) => {
      const commands = glyph.getPath(x, index * text.size * 1.25, text.size).commands;
      let path: NeonPath | undefined;
      for (const c of commands) {
        if (c.type === 'M') {
          path = { anchors: [{ x: c.x, y: c.y }], closed: false };
          paths.push(path);
        } else if (c.type === 'Z') {
          if (path) {
            path.closed = true;
            const first = path.anchors[0],
              last = path.anchors.at(-1)!;
            if (Math.hypot(first.x - last.x, first.y - last.y) < 0.001 && path.anchors.length > 1) {
              first.in = last.in;
              path.anchors.pop();
            }
          }
        } else if (path) {
          const prev = path.anchors.at(-1)!;
          if (c.type === 'C') {
            prev.out = { x: c.x1, y: c.y1 };
            path.anchors.push({ x: c.x, y: c.y, in: { x: c.x2, y: c.y2 } });
          } else if (c.type === 'Q') {
            prev.out = {
              x: prev.x + ((c.x1 - prev.x) * 2) / 3,
              y: prev.y + ((c.y1 - prev.y) * 2) / 3,
            };
            path.anchors.push({
              x: c.x,
              y: c.y,
              in: { x: c.x + ((c.x1 - c.x) * 2) / 3, y: c.y + ((c.y1 - c.y) * 2) / 3 },
            });
          } else path.anchors.push({ x: c.x, y: c.y });
        }
      }
      x += advances[i];
    });
  });
  return { ...n, paths };
}
export function curvePath(curves: Curve<Vector2>[], closed: boolean): NeonPath {
  const anchors: Anchor[] = [];
  for (const curve of curves) {
    // SVGLoader has already applied nested transforms and normalized primitives.
    const c = curve as unknown as {
      type: string;
      v0: Vector2;
      v1: Vector2;
      v2: Vector2;
      v3: Vector2;
    };
    const start = curve.getPoint(0),
      end = curve.getPoint(1);
    if (!anchors.length) anchors.push({ x: start.x, y: start.y });
    const last = anchors.at(-1)!;
    if (c.type === 'CubicBezierCurve') {
      last.out = { x: c.v1.x, y: c.v1.y };
      anchors.push({ x: end.x, y: end.y, in: { x: c.v2.x, y: c.v2.y } });
    } else if (c.type === 'QuadraticBezierCurve') {
      last.out = {
        x: start.x + ((c.v1.x - start.x) * 2) / 3,
        y: start.y + ((c.v1.y - start.y) * 2) / 3,
      };
      anchors.push({
        x: end.x,
        y: end.y,
        in: { x: end.x + ((c.v1.x - end.x) * 2) / 3, y: end.y + ((c.v1.y - end.y) * 2) / 3 },
      });
    } else if (c.type === 'LineCurve') anchors.push({ x: end.x, y: end.y });
    else {
      const count = Math.max(8, Math.min(96, Math.ceil(curve.getLength() / 6)));
      for (let i = 1; i <= count; i++) {
        const p = curve.getPoint(i / count);
        anchors.push({ x: p.x, y: p.y });
      }
    }
  }
  if (
    anchors.length > 1 &&
    Math.hypot(anchors[0].x - anchors.at(-1)!.x, anchors[0].y - anchors.at(-1)!.y) < 0.01
  ) {
    anchors[0].in = anchors.at(-1)!.in;
    anchors.pop();
    closed = true;
  }
  return { anchors, closed };
}
export function importSVG(source: string, fit = true): { nodes: NeonNode[]; warnings: string[] } {
  if (source.length > 5e6) throw Error('SVG is too large. Please use a file smaller than 5 MB.');
  const xml = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (xml.querySelector('parsererror') || xml.documentElement.localName !== 'svg')
    throw Error('This file is not a valid SVG.');
  const warnings: string[] = [];
  for (const name of [
    'text',
    'image',
    'filter',
    'mask',
    'clipPath',
    'foreignObject',
    'use',
    'linearGradient',
    'radialGradient',
  ])
    if (xml.getElementsByTagName(name).length)
      warnings.push(`${name} is not supported; convert it to plain paths before importing.`);
  xml
    .querySelectorAll(
      'script,foreignObject,image,use,text,filter,mask,clipPath,linearGradient,radialGradient,style',
    )
    .forEach((e) => e.remove());
  for (const e of xml.querySelectorAll('*'))
    for (const a of [...e.attributes])
      if (/^on/i.test(a.name) || /href/i.test(a.name) || /url\s*\(/i.test(a.value))
        e.removeAttribute(a.name);
  const parsed = new SVGLoader().parse(new XMLSerializer().serializeToString(xml));
  const nodes: NeonNode[] = [];
  let count = 0;
  for (const shape of parsed.paths) {
    const style = shape.userData?.style as
      | {
          visibility?: string;
          display?: string;
          opacity?: number;
          stroke?: string;
          strokeWidth?: number;
        }
      | undefined;
    if (style?.visibility === 'hidden' || style?.display === 'none' || style?.opacity === 0)
      continue;
    const paths = shape.subPaths
      .map((p) => curvePath(p.curves, p.autoClose))
      .filter((p) => p.anchors.length > 1);
    count += paths.reduce((v, p) => v + p.anchors.length, 0);
    if (count > 12000)
      throw Error('This SVG has too many points. Simplify it to fewer than 12,000 anchors.');
    if (!paths.length) continue;
    const hex =
      style?.stroke && style.stroke !== 'none'
        ? new Color(style.stroke).getHexString(SRGBColorSpace)
        : shape.color.getHexString(SRGBColorSpace);
    const n = pathNode(
      (shape.userData?.node as Element | undefined)?.getAttribute('id') ||
        `Vector ${nodes.length + 1}`,
      paths,
      `#${hex}`,
    );
    if (style?.strokeWidth) n.style.diameter = Math.max(2, Math.min(20, style.strokeWidth));
    nodes.push(n);
  }
  if (!nodes.length)
    throw Error('No usable paths were found. Convert text or embedded images to paths first.');
  if (nodes.length > 400)
    throw Error('This SVG has too many separate objects. Simplify it before importing.');
  if (fit) {
    const all = nodes.map(bounds),
      x = Math.min(...all.map((b) => b.x)),
      y = Math.min(...all.map((b) => b.y));
    const w = Math.max(...all.map((b) => b.x + b.width)) - x,
      h = Math.max(...all.map((b) => b.y + b.height)) - y;
    const scale = Math.min(720 / Math.max(w, 1), 460 / Math.max(h, 1));
    for (const n of nodes)
      n.transform = {
        x: (1000 - w * scale) / 2 - x * scale,
        y: (700 - h * scale) / 2 - y * scale,
        scaleX: scale,
        scaleY: scale,
        rotation: 0,
      };
  }
  return { nodes, warnings: [...new Set(warnings)] };
}
export async function readImage(file: File): Promise<NeonNode> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    throw Error('Choose a PNG, JPEG, or WebP image.');
  if (file.size > 20e6) throw Error('Please choose an image smaller than 20 MB.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const n = pathNode(file.name, []);
  n.kind = 'reference';
  n.image = {
    data: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    opacity: 0.5,
  };
  const fit = Math.min(700 / canvas.width, 450 / canvas.height);
  n.transform = {
    x: (1000 - canvas.width * fit) / 2,
    y: (700 - canvas.height * fit) / 2,
    scaleX: fit,
    scaleY: fit,
    rotation: 0,
  };
  return n;
}
