import defaultScene from './defaultScene';
export type Point = { x: number; y: number };
export type Anchor = Point & { in?: Point; out?: Point };
export type NeonPath = { anchors: Anchor[]; closed: boolean };
export type TubeStyle = {
  color: string;
  brightness: number;
  diameter: number;
  depth: number;
  effect: 'steady' | 'pulse' | 'flicker';
};
export type Transform = { x: number; y: number; scaleX: number; scaleY: number; rotation: number };
export type TextSource = {
  value: string;
  font: string;
  size: number;
  spacing: number;
  align: 'left' | 'center' | 'right';
};
export type NeonNode = {
  id: string;
  name: string;
  kind: 'path' | 'text' | 'reference';
  paths: NeonPath[];
  transform: Transform;
  style: TubeStyle;
  visible: boolean;
  locked: boolean;
  groupId?: string;
  text?: TextSource;
  image?: { data: string; width: number; height: number; opacity: number };
};
export type NeonDocument = {
  version: 1;
  id: string;
  name: string;
  width: number;
  height: number;
  nodes: NeonNode[];
  scene: {
    wall: 'brick' | 'plaster' | 'solid';
    background: string;
    glow: number;
    ambient: number;
    wallDistance: number;
    backing: boolean;
    clips: boolean;
  };
  camera: { position: [number, number, number]; target: [number, number, number] };
};
export const uid = () => crypto.randomUUID();
export const identity = (): Transform => ({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 });
export const tube = (): TubeStyle => ({
  color: '#ff365c',
  brightness: 2.4,
  diameter: 6,
  depth: 0,
  effect: 'steady',
});
export function pathNode(name: string, paths: NeonPath[], color = '#ff365c'): NeonNode {
  return {
    id: uid(),
    name,
    kind: 'path',
    paths,
    transform: identity(),
    style: { ...tube(), color },
    visible: true,
    locked: false,
  };
}
export function textNode(value = 'OPEN'): NeonNode {
  return {
    ...pathNode(value, []),
    kind: 'text',
    text: { value, font: 'barlow', size: 260, spacing: 5, align: 'left' },
    transform: { ...identity(), x: 210, y: 420 },
  };
}
export function instantiateDocument(source: NeonDocument): NeonDocument {
  const copy = structuredClone(source);
  copy.id = uid();
  const groups = new Map<string, string>();
  copy.nodes = copy.nodes.map((node) => {
    if (node.groupId && !groups.has(node.groupId)) groups.set(node.groupId, uid());
    return { ...node, id: uid(), ...(node.groupId ? { groupId: groups.get(node.groupId) } : {}) };
  });
  return copy;
}
export function startingDocument(): NeonDocument {
  return instantiateDocument(defaultScene);
}
export function pointTransform(p: Point, t: Transform): Point {
  const r = (t.rotation * Math.PI) / 180,
    x = p.x * t.scaleX,
    y = p.y * t.scaleY;
  return { x: x * Math.cos(r) - y * Math.sin(r) + t.x, y: x * Math.sin(r) + y * Math.cos(r) + t.y };
}
export function pointInverse(p: Point, t: Transform): Point {
  const r = (-t.rotation * Math.PI) / 180,
    x = p.x - t.x,
    y = p.y - t.y;
  return {
    x: (x * Math.cos(r) - y * Math.sin(r)) / t.scaleX,
    y: (x * Math.sin(r) + y * Math.cos(r)) / t.scaleY,
  };
}
export function transformPath(path: NeonPath, t: Transform): NeonPath {
  return {
    ...path,
    anchors: path.anchors.map((a) => ({
      ...pointTransform(a, t),
      in: a.in && pointTransform(a.in, t),
      out: a.out && pointTransform(a.out, t),
    })),
  };
}
export function pathD(path: NeonPath): string {
  const a = path.anchors;
  if (!a.length) return '';
  let d = `M ${a[0].x} ${a[0].y}`;
  for (let i = 1; i < a.length + (path.closed ? 1 : 0); i++) {
    const p = a[(i - 1) % a.length],
      q = a[i % a.length];
    d +=
      p.out || q.in
        ? ` C ${(p.out ?? p).x} ${(p.out ?? p).y} ${(q.in ?? q).x} ${(q.in ?? q).y} ${q.x} ${q.y}`
        : ` L ${q.x} ${q.y}`;
  }
  return d + (path.closed ? ' Z' : '');
}
export function bounds(node: NeonNode) {
  // Control handles can extend far beyond the visible tube. Solve the curve's
  // extrema so selection corners hug the actual artwork rather than its handles.
  const pathPoints = (path: NeonPath): Point[] => {
    const anchors = transformPath(path, node.transform).anchors;
    const points: Point[] = anchors.map(({ x, y }) => ({ x, y }));
    for (let i = 1; i < anchors.length + (path.closed ? 1 : 0); i++) {
      const start = anchors[(i - 1) % anchors.length],
        end = anchors[i % anchors.length];
      if (!start || !end || (!start.out && !end.in)) continue;
      const controls = [start, start.out ?? start, end.in ?? end, end];
      for (const axis of ['x', 'y'] as const) {
        const [p0, p1, p2, p3] = controls.map((p) => p[axis]);
        const a = -p0 + 3 * p1 - 3 * p2 + p3;
        const b = 2 * (p0 - 2 * p1 + p2);
        const c = p1 - p0;
        const discriminant = b * b - 4 * a * c;
        const roots =
          Math.abs(a) < 1e-10
            ? Math.abs(b) < 1e-10
              ? []
              : [-c / b]
            : discriminant < 0
              ? []
              : [
                  (-b + Math.sqrt(discriminant)) / (2 * a),
                  (-b - Math.sqrt(discriminant)) / (2 * a),
                ];
        for (const t of roots) {
          if (t <= 0 || t >= 1) continue;
          const u = 1 - t;
          const at = (key: 'x' | 'y') =>
            u ** 3 * controls[0][key] +
            3 * u ** 2 * t * controls[1][key] +
            3 * u * t ** 2 * controls[2][key] +
            t ** 3 * controls[3][key];
          points.push({ x: at('x'), y: at('y') });
        }
      }
    }
    return points;
  };
  const points =
    node.kind === 'reference' && node.image
      ? [
          { x: 0, y: 0 },
          { x: node.image.width, y: 0 },
          { x: 0, y: node.image.height },
          { x: node.image.width, y: node.image.height },
        ]
      : node.paths.flatMap(pathPoints);
  const world =
    node.kind === 'reference' ? points.map((p) => pointTransform(p, node.transform)) : points;
  if (!world.length) return { x: node.transform.x, y: node.transform.y, width: 0, height: 0 };
  const x = Math.min(...world.map((p) => p.x)),
    y = Math.min(...world.map((p) => p.y));
  return {
    x,
    y,
    width: Math.max(...world.map((p) => p.x)) - x,
    height: Math.max(...world.map((p) => p.y)) - y,
  };
}
export function selectionBounds(nodes: NeonNode[]) {
  const b = nodes.map(bounds);
  if (!b.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...b.map((v) => v.x)),
    y = Math.min(...b.map((v) => v.y));
  return {
    x,
    y,
    width: Math.max(...b.map((v) => v.x + v.width)) - x,
    height: Math.max(...b.map((v) => v.y + v.height)) - y,
  };
}
export function smoothPath(points: Point[], smoothing = 0.16): NeonPath {
  const sampled = points.filter(
    (p, i) =>
      i === 0 ||
      i === points.length - 1 ||
      Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 2,
  );
  return {
    closed: false,
    anchors: sampled.map((p, i) => {
      const prev = sampled[Math.max(0, i - 1)],
        next = sampled[Math.min(sampled.length - 1, i + 1)];
      const dx = (next.x - prev.x) * smoothing,
        dy = (next.y - prev.y) * smoothing;
      return {
        ...p,
        ...(i > 0 ? { in: { x: p.x - dx, y: p.y - dy } } : {}),
        ...(i < sampled.length - 1 ? { out: { x: p.x + dx, y: p.y + dy } } : {}),
      };
    }),
  };
}
export function shapePath(kind: 'line' | 'rectangle' | 'ellipse', a: Point, b: Point): NeonPath {
  if (kind === 'line') return { closed: false, anchors: [a, b] };
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y),
    w = Math.abs(b.x - a.x),
    h = Math.abs(b.y - a.y);
  if (kind === 'rectangle')
    return {
      closed: true,
      anchors: [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ],
    };
  const k = 0.55228475,
    rx = w / 2,
    ry = h / 2,
    cx = x + rx,
    cy = y + ry;
  return {
    closed: true,
    anchors: [
      { x: cx, y, in: { x: cx - k * rx, y }, out: { x: cx + k * rx, y } },
      { x: x + w, y: cy, in: { x: x + w, y: cy - k * ry }, out: { x: x + w, y: cy + k * ry } },
      { x: cx, y: y + h, in: { x: cx + k * rx, y: y + h }, out: { x: cx - k * rx, y: y + h } },
      { x, y: cy, in: { x, y: cy + k * ry }, out: { x, y: cy - k * ry } },
    ],
  };
}
export function validateDocument(value: unknown): NeonDocument {
  const d = value as NeonDocument;
  const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e7;
  const pt = (p: Point) => p && finite(p.x) && finite(p.y);
  if (
    !d ||
    d.version !== 1 ||
    typeof d.name !== 'string' ||
    typeof d.id !== 'string' ||
    !finite(d.width) ||
    !finite(d.height) ||
    d.width <= 0 ||
    d.height <= 0 ||
    !Array.isArray(d.nodes) ||
    d.nodes.length > 500
  )
    throw Error('This is not a supported Neon Sign project.');
  let anchors = 0;
  const ids = new Set<string>();
  for (const n of d.nodes) {
    if (
      !n ||
      typeof n.id !== 'string' ||
      ids.has(n.id) ||
      typeof n.name !== 'string' ||
      !['text', 'path', 'reference'].includes(n.kind) ||
      !Array.isArray(n.paths) ||
      !n.transform ||
      !Object.values(n.transform).every(finite) ||
      Math.abs(n.transform.scaleX) < 0.001 ||
      Math.abs(n.transform.scaleY) < 0.001 ||
      !n.style ||
      !/^#[0-9a-f]{6}$/i.test(n.style.color) ||
      ![n.style.diameter, n.style.depth, n.style.brightness].every(finite) ||
      n.style.diameter <= 0 ||
      n.style.diameter > 100 ||
      n.style.brightness < 0 ||
      n.style.brightness > 20 ||
      !['steady', 'pulse', 'flicker'].includes(n.style.effect)
    )
      throw Error('The project contains an invalid object.');
    ids.add(n.id);
    for (const p of n.paths) {
      anchors += p.anchors?.length ?? 0;
      if (
        !Array.isArray(p.anchors) ||
        p.anchors.some((a) => !pt(a) || (a.in && !pt(a.in)) || (a.out && !pt(a.out)))
      )
        throw Error('The project contains invalid paths.');
    }
    if (
      n.kind === 'text' &&
      (!n.text ||
        typeof n.text.value !== 'string' ||
        n.text.value.length > 2000 ||
        !['barlow', 'space', 'dm'].includes(n.text.font) ||
        !finite(n.text.size) ||
        n.text.size < 1 ||
        !finite(n.text.spacing) ||
        !['left', 'center', 'right'].includes(n.text.align))
    )
      throw Error('The project contains invalid text.');
    if (
      n.kind === 'reference' &&
      (!n.image ||
        !/^data:image\/(png|jpeg|webp);base64,/.test(n.image.data) ||
        ![n.image.width, n.image.height, n.image.opacity].every(finite) ||
        n.image.width <= 0 ||
        n.image.height <= 0)
    )
      throw Error('The project contains an invalid reference image.');
  }
  if (anchors > 60000)
    throw Error('This project is too detailed. Simplify the paths before importing.');
  if (
    !d.scene ||
    !['brick', 'plaster', 'solid'].includes(d.scene.wall) ||
    !/^#[0-9a-f]{6}$/i.test(d.scene.background) ||
    ![d.scene.glow, d.scene.ambient, d.scene.wallDistance].every(finite) ||
    !d.camera ||
    ![...d.camera.position, ...d.camera.target].every(finite) ||
    d.camera.position.length !== 3 ||
    d.camera.target.length !== 3
  )
    throw Error('The project contains invalid scene settings.');
  return structuredClone(d);
}
