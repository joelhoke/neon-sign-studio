import { useEffect, useRef, useState } from 'react';
import { Maximize, RotateCcw, Pause, Play, Orbit, Zap, Power } from 'lucide-react';
import { createNeonRenderer, type NeonRenderer } from '../core/renderer';
import type { NeonDocument } from '../core/model';
export default function Preview({
  doc,
  onReady,
  onExpand,
  expanded,
  sceneRevision,
  ready,
}: {
  doc: NeonDocument;
  onReady: (r: NeonRenderer | null) => void;
  onExpand: () => void;
  expanded: boolean;
  sceneRevision: number;
  ready: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    engine = useRef<NeonRenderer | null>(null),
    latest = useRef(doc);
  latest.current = doc;
  const [error, setError] = useState(''),
    [powered, setPowered] = useState(true),
    [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches),
    running = useRef(playing);
  running.current = playing;
  function relight() {
    setPowered(true);
    engine.current?.powerOn(
      running.current && !matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    engine.current?.render(0, running.current);
  }
  useEffect(() => {
    if (!canvas.current) return;
    let frame = 0,
      last = 0,
      visible = true;
    try {
      engine.current = createNeonRenderer(canvas.current, latest.current, setError);
      onReady(engine.current);
      const tick = (now: number) => {
        if (visible && !document.hidden) {
          engine.current?.render(last ? Math.min((now - last) / 1000, 0.05) : 0, running.current);
          last = now;
        } else last = 0;
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    } catch (e) {
      setError(
        `3D preview is unavailable. You can still edit and save your design. ${e instanceof Error ? e.message : ''}`,
      );
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    observer.observe(canvas.current);
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const reduce = () => {
      if (media.matches) setPlaying(false);
    };
    media.addEventListener('change', reduce);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      media.removeEventListener('change', reduce);
      engine.current?.dispose();
      engine.current = null;
      onReady(null);
    };
  }, []);
  useEffect(() => {
    try {
      engine.current?.update(doc);
      engine.current?.render(0, running.current);
    } catch (e) {
      setError(String(e));
    }
  }, [doc]);
  useEffect(() => {
    if (!ready) return;
    engine.current?.setCamera(doc.camera);
    relight();
  }, [ready, sceneRevision]);
  return (
    <section className="canvas-pane preview-pane" aria-label="3D neon preview">
      <div className="pane-header">
        <span>
          <span className="live-dot" /> LIVE PREVIEW <small>3D</small>
        </span>
        <button
          className="icon-button"
          aria-label="Expand preview"
          title={expanded ? 'Split view' : 'Expand preview'}
          onClick={onExpand}
        >
          <Maximize size={15} />
        </button>
      </div>
      <div className="preview-surface">
        <canvas ref={canvas} aria-label="Orbitable neon sign preview" />
        {error && (
          <div className="preview-error" role="alert">
            {error}
          </div>
        )}
        <div className="preview-badge">
          {doc.scene.wall} wall <span>•</span> real-time
        </div>
        <div className="canvas-tools">
          <button
            aria-label={playing ? 'Pause animation' : 'Play animation'}
            onClick={() => setPlaying((v) => !v)}
          >
            {playing ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button onClick={() => engine.current?.home()}>
            <RotateCcw size={14} />
            Reset view
          </button>
          <button
            aria-label={powered ? 'Turn light off' : 'Turn light on'}
            aria-pressed={powered}
            onClick={() => {
              if (!powered) relight();
              else {
                setPowered(false);
                engine.current?.powerOff();
                engine.current?.render(0, running.current);
              }
            }}
          >
            <Power size={14} />
            {powered ? 'Light on' : 'Light off'}
          </button>
          <button aria-label="Relight sign" title="Try a new flicker rhythm" onClick={relight}>
            <Zap size={14} />
            Relight
          </button>
        </div>
      </div>
      <div className="pane-footer">
        <Orbit size={14} />
        <span>Drag to orbit · scroll to zoom · right-drag to pan</span>
      </div>
    </section>
  );
}
