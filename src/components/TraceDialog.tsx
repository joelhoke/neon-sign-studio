import { useEffect, useState } from 'react';
import { X, ScanLine, LoaderCircle } from 'lucide-react';
import { traceImage } from '../core/trace';
import { pathD, transformPath, type NeonNode } from '../core/model';
export default function TraceDialog({
  node,
  onClose,
  onApply,
}: {
  node: NeonNode;
  onClose: () => void;
  onApply: (nodes: NeonNode[]) => void;
}) {
  const [threshold, setThreshold] = useState(128),
    [invert, setInvert] = useState(false),
    [detail, setDetail] = useState(2),
    [nodes, setNodes] = useState<NeonNode[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true);
  useEffect(() => {
    setBusy(true);
    setError('');
    setNodes([]);
    const controller = new AbortController();
    const timer = setTimeout(
      () =>
        traceImage(node, threshold, invert, detail, controller.signal)
          .then((n) => {
            setNodes(n);
            setBusy(false);
          })
          .catch((e) => {
            if (e.name !== 'AbortError') {
              setError(e.message);
              setBusy(false);
            }
          }),
      250,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [node, threshold, invert, detail]);
  return (
    <div className="modal-shade" onClick={onClose}>
      <section
        className="modal trace-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Trace image"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">IMAGE TO NEON</span>
            <h2>Find the outlines.</h2>
          </div>
          <button className="icon-button" aria-label="Close tracing" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <p className="muted">
          Best with logos, icons, and high-contrast artwork. Your original stays as a reference.
        </p>
        <div className="trace-preview">
          <svg viewBox="0 0 1000 700">
            {nodes.map((n) => (
              <g key={n.id}>
                {n.paths.map((p, i) => (
                  <path
                    key={i}
                    d={pathD(transformPath(p, n.transform))}
                    stroke={n.style.color}
                    strokeWidth="4"
                    fill="none"
                  />
                ))}
              </g>
            ))}
          </svg>
          {busy && (
            <span>
              <LoaderCircle className="spin" />
              Tracing contours…
            </span>
          )}
          {error && <span role="alert">{error}</span>}
        </div>
        <label className="range-label">
          Threshold <output>{threshold}</output>
          <input
            type="range"
            min="1"
            max="254"
            value={threshold}
            onChange={(e) => setThreshold(+e.target.value)}
          />
        </label>
        <label className="range-label">
          Simplification <output>{detail}</output>
          <input
            type="range"
            min=".5"
            max="8"
            step=".5"
            value={detail}
            onChange={(e) => setDetail(+e.target.value)}
          />
        </label>
        <label className="check-label">
          <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} />
          Invert light and dark
        </label>
        <footer className="modal-actions">
          <span className="muted">{nodes.reduce((v, n) => v + n.paths.length, 0)} contours</span>
          <button
            className="primary"
            disabled={busy || !nodes.length}
            onClick={() => onApply(nodes)}
          >
            <ScanLine size={16} />
            Add neon paths
          </button>
        </footer>
      </section>
    </div>
  );
}
