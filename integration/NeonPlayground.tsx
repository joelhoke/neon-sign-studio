'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PlaygroundShell from '../playground/PlaygroundShell';
import {
  ActionButton,
  PaletteControl,
  PlaybackControls,
  RangeControl,
  SelectControl,
  UndoButton,
} from '../playground/Controls';
import { Preview } from '../playground/Preview';
import { usePlayground, type EngineFactory } from '../playground/usePlayground';
import { useUndoHistory } from '../playground/useUndoHistory';
import { useLightTheme } from '../playground/useLightTheme';
import { startingDocument, textNode, type NeonDocument } from './model';
import styles from '../playground/playground.module.css';

type Settings = {
  document: NeonDocument;
  tool: 'draw' | 'move' | 'orbit';
  selected: string;
  color: string;
  diameter: number;
};
type Runtime = {
  createGalleryEngine: (
    canvas: HTMLCanvasElement,
    settings: Settings,
    onChange: (doc: NeonDocument, selected: string, previous?: NeonDocument) => void,
    fail: (message: string) => void,
  ) => Promise<{ update(s: Settings): void; render(d: number, r: boolean): void; dispose(): void }>;
  handoff: (d: NeonDocument, id?: string) => Promise<string>;
};
let runtimePromise: Promise<Runtime> | undefined;
function runtime(): Promise<Runtime> {
  const url = '/assets/gallery/neon-sign-studio/neon-engine.js';
  return (runtimePromise ??= import(/* webpackIgnore: true */ url));
}
function initial(): Settings {
  const document = startingDocument();
  document.id = 'gallery-neon-sign';
  document.nodes.forEach((n, i) => {
    n.id = `starter-${i}`;
  });
  return { document, tool: 'draw', selected: '', color: '#ff365c', diameter: 6 };
}
export default function NeonPlayground() {
  const light = useLightTheme(),
    { record, undo, canUndo, clear } = useUndoHistory();
  const [settings, setSettings] = useState(initial),
    [customBackground, setCustomBackground] = useState<string | null>(null),
    [message, setMessage] = useState(''),
    [studioHref, setStudioHref] = useState('/assets/gallery/neon-sign-studio/'),
    [prepared, setPrepared] = useState(false);
  const handoffId = useRef<string | undefined>(undefined);
  const docRef = useRef(settings.document);
  docRef.current = settings.document;
  const background = customBackground ?? (light ? '#6b626b' : '#19151f');
  const rendered = useMemo(
    () => ({
      ...settings,
      document: { ...settings.document, scene: { ...settings.document.scene, background } },
    }),
    [settings, background],
  );
  const remember = useCallback(
    (doc: NeonDocument, selected: string) =>
      record(() => setSettings((s) => ({ ...s, document: doc, selected }))),
    [record],
  );
  const create = useCallback<EngineFactory<Settings>>(
    async (canvas, value, fail) => {
      const r = await runtime();
      return r.createGalleryEngine(
        canvas,
        value,
        (document, selected, previous) => {
          if (previous) remember(previous, selected);
          setSettings((s) => ({ ...s, document, selected }));
        },
        fail,
      );
    },
    [remember],
  );
  const play = usePlayground(rendered, create);
  const selected = settings.document.nodes.find((n) => n.id === settings.selected);
  useEffect(() => {
    let canceled = false;
    setPrepared(false);
    const timer = setTimeout(() => {
      runtime()
        .then((r) => r.handoff(rendered.document, handoffId.current))
        .then((id) => {
          handoffId.current = id;
          if (!canceled) {
            setStudioHref(`/assets/gallery/neon-sign-studio/?handoff=${id}`);
            setPrepared(true);
          }
        })
        .catch(() => {
          if (!canceled)
            setMessage(
              'Could not prepare the studio transfer. Browser storage may be unavailable.',
            );
        });
    }, 250);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [rendered.document]);
  function updateTube(key: 'color' | 'diameter', value: string | number) {
    const previous = settings;
    record(() => setSettings(previous), `${settings.selected || 'brush'}/${key}`);
    setSettings((s) => ({
      ...s,
      [key]: value,
      document:
        s.tool === 'move' && s.selected
          ? {
              ...s.document,
              nodes: s.document.nodes.map((n) =>
                n.id === s.selected ? { ...n, style: { ...n.style, [key]: value } } : n,
              ),
            }
          : s.document,
    }));
  }
  function updateText(value: string) {
    const previous = settings.document;
    record(() => setSettings((s) => ({ ...s, document: previous })), 'text');
    setSettings((s) => ({
      ...s,
      document: {
        ...s.document,
        nodes: s.document.nodes.map((n) =>
          n.kind === 'text'
            ? { ...n, name: value || 'Text', text: { ...n.text!, value: value.slice(0, 80) } }
            : n,
        ),
      },
    }));
  }
  function addText() {
    const previous = settings.document;
    remember(previous, settings.selected);
    const n = textNode('NEON');
    setSettings((s) => ({
      ...s,
      tool: 'move',
      selected: n.id,
      document: { ...s.document, nodes: [...s.document.nodes, n] },
    }));
  }
  function reset() {
    clear();
    setSettings(initial());
    setCustomBackground(null);
    play.reset();
  }
  return (
    <PlaygroundShell
      title="Neon Sign"
      description="Draw a line, add a few words, and make a little light. Create your own neon sign."
      onMenuOpenChange={play.setMenuOpen}
      controls={
        <>
          <div className={styles.settings}>
            <SelectControl
              label="Canvas tool"
              icon={{ draw: 'draw', move: 'move', orbit: 'orbit' }}
              value={settings.tool}
              onChange={(tool) => setSettings((s) => ({ ...s, tool: tool as Settings['tool'] }))}
            >
              <option value="draw">Draw a tube</option>
              <option value="move">Select & move</option>
              <option value="orbit">Orbit preview</option>
            </SelectControl>
            <UndoButton onUndo={undo} canUndo={canUndo} />
          </div>
          <PaletteControl
            label={settings.tool === 'move' ? 'Tube color' : 'Drawing color'}
            colors={[settings.tool === 'move' && selected ? selected.style.color : settings.color]}
            onChange={(c) => updateTube('color', c[0])}
          />
          <RangeControl
            label="Tube thickness"
            value={
              settings.tool === 'move' && selected ? selected.style.diameter : settings.diameter
            }
            min={2}
            max={20}
            step={1}
            onChange={(v) => updateTube('diameter', v)}
          />
          <SelectControl
            label="Selected tube"
            value={settings.selected}
            onChange={(selected) => setSettings((s) => ({ ...s, selected, tool: 'move' }))}
          >
            <option value="">Choose a tube</option>
            {settings.document.nodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </SelectControl>
          <label className={styles.settings}>
            Your text
            <input
              type="text"
              aria-label="Your text"
              value={settings.document.nodes.find((n) => n.kind === 'text')?.text?.value ?? ''}
              onChange={(e) => updateText(e.target.value)}
            />
          </label>
          <ActionButton icon="text" onClick={addText}>
            Add text
          </ActionButton>
          {selected && (
            <ActionButton
              icon="remove"
              onClick={() => {
                remember(settings.document, settings.selected);
                setSettings((s) => ({
                  ...s,
                  selected: '',
                  document: {
                    ...s.document,
                    nodes: s.document.nodes.filter((n) => n.id !== s.selected),
                  },
                }));
              }}
            >
              Remove selected tube
            </ActionButton>
          )}
          <PlaybackControls
            running={play.running}
            onToggle={play.toggle}
            onReset={reset}
            disabled={!play.ready || !!play.error}
          />
          <details className={styles.details}>
            <summary>Fine-tune the glow</summary>
            <fieldset className={styles.settings}>
              <RangeControl
                label="Glow"
                value={settings.document.scene.glow}
                max={2.5}
                onChange={(glow) => {
                  const old = settings.document.scene.glow;
                  record(
                    () =>
                      setSettings((s) => ({
                        ...s,
                        document: { ...s.document, scene: { ...s.document.scene, glow: old } },
                      })),
                    'glow',
                  );
                  setSettings((s) => ({
                    ...s,
                    document: { ...s.document, scene: { ...s.document.scene, glow } },
                  }));
                }}
              />
              <SelectControl
                label="Starting point"
                value=""
                onChange={(value) => {
                  remember(settings.document, settings.selected);
                  const document = startingDocument();
                  if (value === 'blank') document.nodes = [];
                  setSettings((s) => ({ ...s, document, selected: '' }));
                }}
              >
                <option value="" disabled>
                  Choose a preset
                </option>
                <option value="open">After hours</option>
                <option value="blank">Blank canvas</option>
              </SelectControl>
              <PaletteControl
                label="Background"
                colors={[background]}
                onChange={(c) => {
                  const previous = customBackground;
                  record(() => setCustomBackground(previous), 'background');
                  setCustomBackground(c[0]);
                }}
              />
              {customBackground && (
                <ActionButton icon="theme" onClick={() => setCustomBackground(null)}>
                  Use theme background
                </ActionButton>
              )}
            </fieldset>
          </details>
          {message && (
            <p role="status" className={styles.hint}>
              {message}
            </p>
          )}
        </>
      }
    >
      <Preview
        {...play}
        viewport={play.ref}
        label="Interactive neon sign"
        hint={
          settings.tool === 'draw'
            ? 'Draw with your mouse or finger. Lift to light the tube.'
            : settings.tool === 'move'
              ? 'Click a tube to select it, then drag to move it.'
              : 'Drag to orbit. Scroll to zoom.'
        }
        studioHref={prepared ? studioHref : undefined}
      />
      {!prepared && (
        <p className={styles.hint} role="status">
          Preparing your design for the full studio…
        </p>
      )}
    </PlaygroundShell>
  );
}
