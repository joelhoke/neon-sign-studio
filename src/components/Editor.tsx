import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, Minus, Plus, Maximize, MousePointer2 } from 'lucide-react';
import CanvasTextInput from './CanvasTextInput';
import {
  pathD,
  pathNode,
  smoothPath,
  shapePath,
  transformPath,
  pointInverse,
  selectionBounds,
  type NeonDocument,
  type NeonNode,
  type NeonPath,
  type Point,
} from '../core/model';
export type Tool = 'select' | 'draw' | 'pen' | 'nodes' | 'line' | 'rectangle' | 'ellipse' | 'pan';
type Props = {
  doc: NeonDocument;
  selected: string[];
  tool: Tool;
  color: string;
  onSelect: (ids: string[]) => void;
  onChange: (doc: NeonDocument) => void;
  onBegin: () => void;
  onCommit: () => void;
  onAdd: (node: NeonNode) => void;
  editingTextId: string | null;
  onEditText: (id: string) => void;
  onTextChange: (value: string) => void;
  onTextFinish: (cancel?: boolean) => void;
  expanded: boolean;
  onExpand: () => void;
};
export default function Editor({
  doc,
  selected,
  tool,
  color,
  onSelect,
  onChange,
  onBegin,
  onCommit,
  onAdd,
  editingTextId,
  onEditText,
  onTextChange,
  onTextFinish,
  expanded,
  onExpand,
}: Props) {
  const svg = useRef<SVGSVGElement>(null),
    [draft, setDraft] = useState<NeonPath | null>(null),
    [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 });
  const [activeAnchor, setActiveAnchor] = useState<{
    id: string;
    path: number;
    index: number;
  } | null>(null);
  const [viewport, setViewport] = useState({ width: 600, height: 450 });
  const editingText = doc.nodes.find(
    (n) => n.id === editingTextId && n.kind === 'text' && n.visible && !n.locked,
  );
  useEffect(() => {
    if (!svg.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(svg.current);
    return () => observer.disconnect();
  }, []);
  const drag = useRef<{
    kind: 'draw' | 'shape' | 'move' | 'anchor' | 'pan' | 'pen' | 'scale' | 'rotate';
    start: Point;
    points: Point[];
    original: NeonDocument;
    ids?: string[];
    anchor?: { id: string; path: number; index: number; handle?: 'in' | 'out' };
    oldPan?: Point;
    corner?: Point;
  } | null>(null);
  const viewW = 1200 / zoom,
    viewH = 900 / zoom,
    viewX = 500 - viewW / 2 + pan.x,
    viewY = 350 - viewH / 2 + pan.y;
  // SVG viewBox units are not CSS pixels. Keep the targets easy to grab at any zoom.
  const unitsPerPixel = Math.max(
    viewW / Math.max(1, viewport.width),
    viewH / Math.max(1, viewport.height),
  );
  const selectionPadding = 8 * unitsPerPixel;
  function point(e: { clientX: number; clientY: number }) {
    const p = new DOMPoint(e.clientX, e.clientY);
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const local = p.matrixTransform(matrix.inverse());
    return { x: local.x, y: local.y };
  }
  function capture(e: ReactPointerEvent) {
    e.preventDefault();
    svg.current?.setPointerCapture(e.pointerId);
    svg.current?.focus();
  }
  function start(e: ReactPointerEvent) {
    if (e.button !== 0) return;
    const p = point(e);
    capture(e);
    if (tool === 'pan') {
      drag.current = { kind: 'pan', start: p, points: [], original: doc, oldPan: { ...pan } };
      return;
    }
    if (tool === 'select' || tool === 'nodes') {
      if (!e.shiftKey) onSelect([]);
      setActiveAnchor(null);
      return;
    }
    if (tool === 'pen') {
      const next = { anchors: [...(draft?.anchors ?? []), { x: p.x, y: p.y }], closed: false };
      setDraft(next);
      drag.current = { kind: 'pen', start: p, points: [], original: doc };
      return;
    }
    const kind = tool === 'draw' ? 'draw' : 'shape';
    drag.current = { kind, start: p, points: [p], original: doc };
    setDraft(
      kind === 'draw'
        ? { anchors: [p], closed: false }
        : shapePath(tool as 'line' | 'rectangle' | 'ellipse', p, p),
    );
  }
  function startNode(e: ReactPointerEvent, n: NeonNode) {
    if (tool !== 'select' && tool !== 'nodes') return;
    e.stopPropagation();
    if (n.locked) return;
    capture(e);
    const group = n.groupId
      ? doc.nodes.filter((v) => v.groupId === n.groupId && !v.locked).map((v) => v.id)
      : [n.id];
    const ids = e.shiftKey
      ? selected.includes(n.id)
        ? selected.filter((id) => !group.includes(id))
        : [...new Set([...selected, ...group])]
      : selected.includes(n.id)
        ? selected
        : group;
    onSelect(ids);
    if (tool === 'nodes') return;
    onBegin();
    drag.current = { kind: 'move', start: point(e), points: [], original: doc, ids };
  }
  function startAnchor(
    e: ReactPointerEvent,
    n: NeonNode,
    path: number,
    index: number,
    handle?: 'in' | 'out',
  ) {
    e.stopPropagation();
    capture(e);
    setActiveAnchor({ id: n.id, path, index });
    onBegin();
    drag.current = {
      kind: 'anchor',
      start: point(e),
      points: [],
      original: doc,
      anchor: { id: n.id, path, index, handle },
    };
  }
  function startTransform(e: ReactPointerEvent, kind: 'scale' | 'rotate', corner?: Point) {
    e.stopPropagation();
    if (e.button !== 0 || chosen.some((n) => n.locked)) return;
    capture(e);
    onBegin();
    drag.current = {
      kind,
      start: point(e),
      points: [],
      original: doc,
      ids: chosen.map((n) => n.id),
      corner,
    };
  }
  function move(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = point(e);
    if (d.kind === 'draw') {
      if (Math.hypot(p.x - d.points.at(-1)!.x, p.y - d.points.at(-1)!.y) > 2) {
        d.points.push(p);
        setDraft(smoothPath(d.points));
      }
    } else if (d.kind === 'shape')
      setDraft(shapePath(tool as 'line' | 'rectangle' | 'ellipse', d.start, p));
    else if (d.kind === 'pen')
      setDraft((prev) => {
        if (!prev) return prev;
        const a = [...prev.anchors];
        const last = { ...a.at(-1)! };
        last.out = { x: p.x, y: p.y };
        last.in = { x: 2 * last.x - p.x, y: 2 * last.y - p.y };
        a[a.length - 1] = last;
        return { ...prev, anchors: a };
      });
    else if (d.kind === 'pan') {
      setPan({ x: pan.x + d.start.x - p.x, y: pan.y + d.start.y - p.y });
    } else if (d.kind === 'scale' || d.kind === 'rotate') {
      const b = selectionBounds(d.original.nodes.filter((n) => d.ids?.includes(n.id)));
      // Resize about the opposite corner; rotation still uses the center.
      const cx = b.x + b.width * (d.corner ? 1 - d.corner.x : 0.5),
        cy = b.y + b.height * (d.corner ? 1 - d.corner.y : 0.5);
      const dx = d.corner ? b.width * (2 * d.corner.x - 1) : 0,
        dy = d.corner ? b.height * (2 * d.corner.y - 1) : 0;
      const factor =
        d.kind === 'scale'
          ? Math.max(
              0.05,
              Math.min(
                20,
                1 +
                  ((p.x - d.start.x) * dx + (p.y - d.start.y) * dy) /
                    Math.max(1, dx * dx + dy * dy),
              ),
            )
          : 1;
      const angle =
        d.kind === 'rotate'
          ? Math.atan2(p.y - cy, p.x - cx) - Math.atan2(d.start.y - cy, d.start.x - cx)
          : 0;
      onChange({
        ...d.original,
        nodes: d.original.nodes.map((n) => {
          if (!d.ids?.includes(n.id)) return n;
          const x = n.transform.x - cx,
            y = n.transform.y - cy;
          return {
            ...n,
            transform: {
              x: cx + factor * (x * Math.cos(angle) - y * Math.sin(angle)),
              y: cy + factor * (x * Math.sin(angle) + y * Math.cos(angle)),
              scaleX: n.transform.scaleX * factor,
              scaleY: n.transform.scaleY * factor,
              rotation: n.transform.rotation + (angle * 180) / Math.PI,
            },
          };
        }),
      });
    } else if (d.kind === 'move')
      onChange({
        ...d.original,
        nodes: d.original.nodes.map((n) =>
          d.ids?.includes(n.id)
            ? {
                ...n,
                transform: {
                  ...n.transform,
                  x: n.transform.x + p.x - d.start.x,
                  y: n.transform.y + p.y - d.start.y,
                },
              }
            : n,
        ),
      });
    else if (d.kind === 'anchor' && d.anchor) {
      const a = d.anchor;
      onChange({
        ...d.original,
        nodes: d.original.nodes.map((n) => {
          if (n.id !== a.id) return n;
          const local = pointInverse(p, n.transform);
          return {
            ...n,
            paths: n.paths.map((path, j) =>
              j !== a.path
                ? path
                : {
                    ...path,
                    anchors: path.anchors.map((anchor, i) => {
                      if (i !== a.index) return anchor;
                      if (a.handle) return { ...anchor, [a.handle]: { x: local.x, y: local.y } };
                      const dx = local.x - anchor.x,
                        dy = local.y - anchor.y;
                      return {
                        ...anchor,
                        x: local.x,
                        y: local.y,
                        in: anchor.in && { x: anchor.in.x + dx, y: anchor.in.y + dy },
                        out: anchor.out && { x: anchor.out.x + dx, y: anchor.out.y + dy },
                      };
                    }),
                  },
            ),
          };
        }),
      });
    }
  }
  function finish() {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === 'draw' || d.kind === 'shape') {
      if (
        draft &&
        draft.anchors.length > 1 &&
        Math.hypot(
          draft.anchors[0].x - draft.anchors.at(-1)!.x,
          draft.anchors[0].y - draft.anchors.at(-1)!.y,
        ) > 2
      )
        onAdd(
          pathNode(
            tool === 'draw' ? 'Hand-drawn tube' : tool[0].toUpperCase() + tool.slice(1),
            [draft],
            color,
          ),
        );
      setDraft(null);
    } else if (
      d.kind === 'move' ||
      d.kind === 'anchor' ||
      d.kind === 'scale' ||
      d.kind === 'rotate'
    )
      onCommit();
  }
  function finishPen() {
    if (draft && draft.anchors.length > 1) onAdd(pathNode('Pen path', [draft], color));
    setDraft(null);
    drag.current = null;
  }
  function cancelGesture() {
    if (drag.current && ['move', 'anchor', 'scale', 'rotate'].includes(drag.current.kind)) {
      onChange(drag.current.original);
      onCommit();
    }
    drag.current = null;
    setDraft(null);
  }
  function addPoint(e: React.MouseEvent, n: NeonNode, index: number) {
    if (tool !== 'nodes') return;
    e.stopPropagation();
    const p = pointInverse(point(e), n.transform);
    const path = n.paths[index];
    let nearest = 0,
      distance = Infinity;
    path.anchors.forEach((a, i) => {
      const b = path.anchors[(i + 1) % path.anchors.length];
      const dist = Math.hypot(p.x - (a.x + b.x) / 2, p.y - (a.y + b.y) / 2);
      if (dist < distance) {
        nearest = i;
        distance = dist;
      }
    });
    onBegin();
    onChange({
      ...doc,
      nodes: doc.nodes.map((v) =>
        v.id !== n.id
          ? v
          : {
              ...v,
              paths: v.paths.map((v, j) =>
                j !== index
                  ? v
                  : {
                      ...v,
                      anchors: [
                        ...v.anchors.slice(0, nearest + 1),
                        { x: p.x, y: p.y },
                        ...v.anchors.slice(nearest + 1),
                      ],
                    },
              ),
            },
      ),
    });
    onCommit();
    setActiveAnchor({ id: n.id, path: index, index: nearest + 1 });
  }
  const chosen = doc.nodes.filter((n) => selected.includes(n.id) && n.visible),
    box = selectionBounds(chosen);
  return (
    <section className="canvas-pane editor-pane" aria-label="2D design editor">
      <div className="pane-header">
        <span>
          <span className="view-dot" /> DESIGN <small>2D</small>
        </span>
        <button
          className="icon-button"
          title={expanded ? 'Split view' : 'Expand design'}
          aria-label="Expand design"
          onClick={onExpand}
        >
          <Maximize size={15} />
        </button>
      </div>
      <div className="editor-surface">
        <svg
          ref={svg}
          viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
          role="application"
          aria-label="Design canvas"
          tabIndex={0}
          className={`design-svg tool-${tool}`}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={cancelGesture}
          onLostPointerCapture={() => {
            if (drag.current) cancelGesture();
          }}
          onDoubleClick={(e) => {
            if (tool === 'pen') finishPen();
            // Drag gestures capture the pointer on the SVG, so the double-click's
            // target can be the canvas. Hit-test the object under the pointer.
            if (tool === 'select' || tool === 'nodes') {
              const target = document
                .elementFromPoint(e.clientX, e.clientY)
                ?.closest('[data-object-id]');
              const node = doc.nodes.find((n) => n.id === target?.getAttribute('data-object-id'));
              if (node?.kind === 'text' && !node.locked) onEditText(node.id);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              cancelGesture();
              setActiveAnchor(null);
            }
            if (e.key === 'Enter' && tool === 'pen') finishPen();
            if (
              e.key === 'Enter' &&
              tool === 'select' &&
              chosen.length === 1 &&
              chosen[0].kind === 'text'
            ) {
              e.preventDefault();
              e.stopPropagation();
              onEditText(chosen[0].id);
            }
            if ((e.key === 'Delete' || e.key === 'Backspace') && tool === 'nodes' && activeAnchor) {
              e.preventDefault();
              e.stopPropagation();
              onBegin();
              onChange({
                ...doc,
                nodes: doc.nodes.map((n) =>
                  n.id !== activeAnchor.id
                    ? n
                    : {
                        ...n,
                        paths: n.paths
                          .map((p, i) =>
                            i !== activeAnchor.path
                              ? p
                              : {
                                  ...p,
                                  anchors: p.anchors.filter((_, j) => j !== activeAnchor.index),
                                },
                          )
                          .filter((p) => p.anchors.length > 1),
                      },
                ),
              });
              onCommit();
              setActiveAnchor(null);
            }
          }}
        >
          <defs>
            <pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse">
              <circle cx="0" cy="0" r=".8" fill="#3b3d44" />
            </pattern>
          </defs>
          <rect x={viewX} y={viewY} width={viewW} height={viewH} fill="#17191d" />
          <rect
            width={doc.width}
            height={doc.height}
            fill="url(#grid)"
            stroke="#32343b"
            strokeWidth="1"
          />
          <text x="0" y="-18" fill="#696d78" fontSize="13" letterSpacing="2">
            {doc.width} × {doc.height}
          </text>
          {doc.nodes
            .filter((n) => n.visible)
            .map((n) => (
              <g
                key={n.id}
                data-object-id={n.id}
                onPointerDown={(e) => startNode(e, n)}
                onDoubleClickCapture={(e) => {
                  if (n.kind !== 'text' || n.locked || !['select', 'nodes'].includes(tool)) return;
                  e.stopPropagation();
                  onEditText(n.id);
                }}
                className={n.locked ? 'locked' : ''}
              >
                {n.kind === 'text' &&
                  n.text &&
                  n.id !== editingTextId &&
                  (() => {
                    const b = selectionBounds([n]);
                    return (
                      <rect
                        data-text-target={n.id}
                        x={n.paths.length ? b.x : n.transform.x}
                        y={n.paths.length ? b.y : n.transform.y - n.text.size * n.transform.scaleY}
                        width={Math.max(b.width, 30 * unitsPerPixel)}
                        height={Math.max(b.height, 24 * unitsPerPixel)}
                        fill="transparent"
                      >
                        <title>Double-click to edit text</title>
                      </rect>
                    );
                  })()}
                {n.kind === 'reference' && n.image ? (
                  <image
                    href={n.image.data}
                    width={n.image.width}
                    height={n.image.height}
                    opacity={n.image.opacity}
                    transform={`translate(${n.transform.x} ${n.transform.y}) rotate(${n.transform.rotation}) scale(${n.transform.scaleX} ${n.transform.scaleY})`}
                  />
                ) : (
                  n.paths.map((path, i) => {
                    const d = pathD(transformPath(path, n.transform));
                    return (
                      <g key={i} onDoubleClick={(e) => addPoint(e, n, i)}>
                        <path
                          d={d}
                          stroke="transparent"
                          strokeWidth={Math.max(n.style.diameter, 20)}
                          fill="none"
                        />
                        <path
                          d={d}
                          stroke={n.style.color}
                          strokeWidth={n.style.diameter}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          fill="none"
                          opacity={n.locked ? 0.45 : 1}
                          visibility={n.id === editingTextId ? 'hidden' : undefined}
                        />
                      </g>
                    );
                  })
                )}
              </g>
            ))}
          {!editingText && chosen.length > 0 && (tool === 'select' || tool === 'nodes') && (
            <g pointerEvents="none">
              <rect
                x={box.x - selectionPadding}
                y={box.y - selectionPadding}
                width={box.width + selectionPadding * 2}
                height={box.height + selectionPadding * 2}
                fill="none"
                stroke="#b8d4b0"
                strokeWidth={unitsPerPixel}
                strokeDasharray={`${4 * unitsPerPixel} ${4 * unitsPerPixel}`}
              />
              {chosen.every((n) => !n.locked) &&
                [
                  { x: 0, y: 0, name: 'top-left' },
                  { x: 1, y: 0, name: 'top-right' },
                  { x: 0, y: 1, name: 'bottom-left' },
                  { x: 1, y: 1, name: 'bottom-right' },
                ].map((corner) => {
                  const x = box.x + box.width * corner.x + selectionPadding * (2 * corner.x - 1);
                  const y = box.y + box.height * corner.y + selectionPadding * (2 * corner.y - 1);
                  return (
                    <g
                      key={corner.name}
                      data-resize-corner={corner.name}
                      className="resize-handle"
                      style={{ cursor: corner.x === corner.y ? 'nwse-resize' : 'nesw-resize' }}
                      onPointerDown={(e) => startTransform(e, 'scale', corner)}
                    >
                      <title>Drag the {corner.name} corner to resize proportionally</title>
                      <rect
                        x={x - 14 * unitsPerPixel}
                        y={y - 14 * unitsPerPixel}
                        width={28 * unitsPerPixel}
                        height={28 * unitsPerPixel}
                        fill="transparent"
                        pointerEvents="all"
                      />
                      <rect
                        className="resize-handle-square"
                        x={x - 5 * unitsPerPixel}
                        y={y - 5 * unitsPerPixel}
                        width={10 * unitsPerPixel}
                        height={10 * unitsPerPixel}
                        rx={2 * unitsPerPixel}
                        fill="#e1efd9"
                        stroke="#253025"
                        strokeWidth={1.5 * unitsPerPixel}
                      />
                    </g>
                  );
                })}
              {chosen.every((n) => !n.locked) && (
                <>
                  <line
                    x1={box.x + box.width / 2}
                    y1={box.y - selectionPadding}
                    x2={box.x + box.width / 2}
                    y2={box.y - selectionPadding - 24 * unitsPerPixel}
                    stroke="#b8d4b0"
                    strokeWidth={unitsPerPixel}
                  />
                  <circle
                    cx={box.x + box.width / 2}
                    cy={box.y - selectionPadding - 24 * unitsPerPixel}
                    r={5 * unitsPerPixel}
                    fill="#17191d"
                    stroke="#b8d4b0"
                    strokeWidth={unitsPerPixel}
                    pointerEvents="all"
                    style={{ cursor: 'grab' }}
                    onPointerDown={(e) => startTransform(e, 'rotate')}
                  />
                </>
              )}
            </g>
          )}
          {editingText && (
            <CanvasTextInput
              key={editingText.id}
              node={editingText}
              onChange={onTextChange}
              onFinish={onTextFinish}
            />
          )}
          {tool === 'nodes' &&
            chosen
              .filter((n) => n.kind === 'path' && !n.locked)
              .map((n) =>
                n.paths.map((p, j) => {
                  const w = transformPath(p, n.transform);
                  return (
                    <g key={`${n.id}-${j}`}>
                      {w.anchors.map((a, i) => (
                        <g key={i}>
                          {(['in', 'out'] as const).map(
                            (h) =>
                              a[h] && (
                                <g key={h}>
                                  <line
                                    x1={a.x}
                                    y1={a.y}
                                    x2={a[h]!.x}
                                    y2={a[h]!.y}
                                    stroke="#b8d4b0"
                                    strokeWidth={1 / zoom}
                                  />
                                  <circle
                                    cx={a[h]!.x}
                                    cy={a[h]!.y}
                                    r={4 / zoom}
                                    fill="#17191d"
                                    stroke="#b8d4b0"
                                    onPointerDown={(e) => startAnchor(e, n, j, i, h)}
                                  />
                                </g>
                              ),
                          )}
                          <circle
                            cx={a.x}
                            cy={a.y}
                            r={5 / zoom}
                            fill={
                              activeAnchor?.id === n.id &&
                              activeAnchor.path === j &&
                              activeAnchor.index === i
                                ? '#fff'
                                : '#b8d4b0'
                            }
                            stroke="#17191d"
                            strokeWidth={2 / zoom}
                            onPointerDown={(e) => startAnchor(e, n, j, i)}
                          />
                        </g>
                      ))}
                    </g>
                  );
                }),
              )}
          {draft && (
            <path
              d={pathD(draft)}
              fill="none"
              stroke={color}
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          )}
          {tool === 'pen' &&
            draft?.anchors.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r="4" fill="#fff" pointerEvents="none" />
            ))}
        </svg>
        <div className="canvas-tools">
          <button aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.4, z - 0.2))}>
            <Minus size={15} />
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(4, z + 0.2))}>
            <Plus size={15} />
          </button>
        </div>
        {tool === 'pen' && draft && (
          <button className="finish-path" onClick={finishPen}>
            <Check size={15} />
            Finish path
          </button>
        )}
      </div>
      <div className="pane-footer">
        <MousePointer2 size={13} />
        <span id="canvas-text-hint">
          {editingText
            ? 'Type your words · Enter for a new line · ⌘/Ctrl+Enter to finish · Esc to cancel.'
            : tool === 'draw'
              ? 'Draw a line. Lift to make it light.'
              : tool === 'pen'
                ? 'Click to place points. Drag for curves. Enter to finish.'
                : tool === 'nodes'
                  ? 'Drag points or handles. Double-click a path to add a point.'
                  : tool === 'select'
                    ? 'Drag to move · corner to resize · double-click text to type · Shift-click to select more.'
                    : tool === 'pan'
                      ? 'Drag to move the canvas.'
                      : 'Drag to create a shape.'}
        </span>
      </div>
    </section>
  );
}
