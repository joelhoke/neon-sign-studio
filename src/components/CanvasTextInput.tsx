import { useLayoutEffect, useRef } from 'react';
import { textInputSize } from '../core/importers';
import type { NeonNode } from '../core/model';

/** A native input in the object's coordinate system keeps selection, IME and transforms intact. */
export default function CanvasTextInput({
  node,
  onChange,
  onFinish,
}: {
  node: NeonNode;
  onChange: (value: string) => void;
  onFinish: (cancel?: boolean) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [node.id]);
  const text = node.text!;
  const { width, height } = textInputSize(node);
  const x = text.align === 'center' ? -width / 2 : text.align === 'right' ? -width : 0;
  const t = node.transform;
  return (
    <g transform={`translate(${t.x} ${t.y}) rotate(${t.rotation}) scale(${t.scaleX} ${t.scaleY})`}>
      <foreignObject x={x} y={-text.size} width={width} height={height} overflow="visible">
        <textarea
          ref={input}
          aria-label="Edit text on canvas"
          aria-describedby="canvas-text-hint"
          className="canvas-text-input"
          value={text.value}
          maxLength={300}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          style={{
            fontFamily: `Neon-${text.font}, sans-serif`,
            fontSize: text.size,
            letterSpacing: text.spacing,
            textAlign: text.align,
            color: node.style.color,
          }}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => onFinish()}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
              e.preventDefault();
              onFinish(e.key === 'Escape');
              input.current?.closest('svg')?.focus();
            }
          }}
        />
      </foreignObject>
    </g>
  );
}
