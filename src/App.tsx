import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  MousePointer2,
  Pencil,
  PenTool,
  Type,
  Upload,
  Image,
  Minus,
  Square,
  Circle,
  Hand,
  Spline,
  Undo2,
  Redo2,
  Copy,
  Trash2,
  Group,
  Ungroup,
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  Eye,
  EyeOff,
  LockKeyhole,
  LockKeyholeOpen,
  ChevronUp,
  ChevronDown,
  Layers,
  SlidersHorizontal,
  Sun,
  Download,
  FolderOpen,
  Plus,
  X,
  Zap,
  ScanLine,
  ExternalLink,
  RotateCcw,
  Save,
  Camera,
  PanelLeftClose,
  Check,
  ArrowUpRight,
} from 'lucide-react';
import Editor, { type Tool } from './components/Editor';
import Preview from './components/Preview';
import TraceDialog from './components/TraceDialog';
import {
  startingDocument,
  instantiateDocument,
  textNode,
  pathNode,
  uid,
  bounds,
  selectionBounds,
  validateDocument,
  type NeonDocument,
  type NeonNode,
  type TubeStyle,
  tube,
} from './core/model';
import { loadFonts, regenerateText, importSVG, readImage, FONT_OPTIONS } from './core/importers';
import { DocumentHistory } from './core/history';
import {
  saveProject,
  listProjects,
  loadProject,
  consumeHandoff,
  removeProject,
} from './core/storage';
import { download, toSVG } from './core/exports';
import {
  listPresets,
  savePreset,
  setDefaultPreset,
  updatePresetCamera,
  removePreset,
  defaultDocument,
  type SavedPreset,
} from './core/presets';
import type { NeonRenderer } from './core/renderer';
const colors = [
  '#ff365c',
  '#ff9c55',
  '#f7e488',
  '#b4eeaa',
  '#65e6ff',
  '#a994ff',
  '#ff8ed3',
  '#ffffff',
];
const toolList: { id: Tool; label: string; icon: typeof Pencil; key: string }[] = [
  { id: 'select', label: 'Select', icon: MousePointer2, key: 'V' },
  { id: 'draw', label: 'Draw', icon: Pencil, key: 'D' },
  { id: 'pen', label: 'Pen', icon: PenTool, key: 'P' },
  { id: 'nodes', label: 'Edit points', icon: Spline, key: 'A' },
  { id: 'line', label: 'Line', icon: Minus, key: 'L' },
  { id: 'rectangle', label: 'Rectangle', icon: Square, key: 'R' },
  { id: 'ellipse', label: 'Ellipse', icon: Circle, key: 'O' },
  { id: 'pan', label: 'Pan', icon: Hand, key: 'H' },
];
function IconButton({
  label,
  children,
  onClick,
  disabled = false,
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className="icon-button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function Range({
  label,
  value,
  min = 0,
  max = 1,
  step = 0.05,
  unit = '',
  onChange,
  onBegin,
  onCommit,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
  onBegin: () => void;
  onCommit: () => void;
}) {
  return (
    <label className="range-label">
      {label}
      <output>
        {Number(value.toFixed(2))}
        {unit}
      </output>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={onBegin}
        onPointerUp={onCommit}
        onFocus={onBegin}
        onBlur={onCommit}
        onKeyDown={onBegin}
        onKeyUp={onCommit}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}
export default function App() {
  const [doc, setDoc] = useState(startingDocument),
    docRef = useRef(doc),
    history = useRef(new DocumentHistory());
  const [brush, setBrush] = useState<TubeStyle>(tube);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const textSession = useRef<{ documentId: string; node: NeonNode } | null>(null);
  const [selected, setSelected] = useState<string[]>([]),
    [tool, setTool] = useState<Tool>('select'),
    [color, setColor] = useState('#ff365c'),
    [ready, setReady] = useState(false),
    [sceneRevision, setSceneRevision] = useState(0),
    [notice, setNotice] = useState(''),
    [saved, setSaved] = useState('Opening studio'),
    [view, setView] = useState<'split' | 'design' | 'preview'>('split'),
    [tab, setTab] = useState<'object' | 'scene'>('object');
  const [modal, setModal] = useState<'export' | 'projects' | 'presets' | 'help' | null>(null),
    [savedPresets, setSavedPresets] = useState<SavedPreset[]>([]),
    [presetName, setPresetName] = useState(''),
    [trace, setTrace] = useState<NeonNode | null>(null),
    [projects, setProjects] = useState<Awaited<ReturnType<typeof listProjects>>>([]),
    [pngWidth, setPngWidth] = useState(2048),
    [transparent, setTransparent] = useState(false),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const engine = useRef<NeonRenderer | null>(null),
    input = useRef<HTMLInputElement>(null),
    imageInput = useRef<HTMLInputElement>(null),
    projectInput = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDivElement>(null),
    initialized = useRef(false);
  const chosen = doc.nodes.filter((n) => selected.includes(n.id)),
    active = chosen.length === 1 ? chosen[0] : undefined,
    editable = chosen.filter((n) => !n.locked),
    styles = active?.style ?? chosen[0]?.style ?? brush;
  const change = useCallback((next: NeonDocument) => {
    docRef.current = next;
    setDoc(next);
    setSaved('Unsaved changes');
  }, []);
  const begin = useCallback(() => history.current.begin(docRef.current), []),
    commit = useCallback(() => {
      history.current.commit(docRef.current);
      setRevision((v) => v + 1);
    }, []);
  function edit(fn: (d: NeonDocument) => NeonDocument) {
    begin();
    change(fn(docRef.current));
    commit();
  }
  function startTextEditing(id: string) {
    const node = docRef.current.nodes.find((n) => n.id === id);
    if (!node?.text || node.kind !== 'text' || node.locked || !node.visible) return;
    if (textSession.current) finishTextEditing();
    begin();
    textSession.current = { documentId: docRef.current.id, node: structuredClone(node) };
    setEditingTextId(id);
    setSelected([id]);
    setTool('select');
    setTab('object');
  }
  function changeText(value: string) {
    const session = textSession.current;
    if (!session || session.documentId !== docRef.current.id) return;
    change({
      ...docRef.current,
      nodes: docRef.current.nodes.map((n) =>
        n.id === session.node.id
          ? regenerateText({
              ...n,
              name: value.split('\n')[0] || 'Text',
              text: { ...n.text!, value: value.slice(0, 300) },
            })
          : n,
      ),
    });
  }
  function finishTextEditing(cancel = false) {
    const session = textSession.current;
    textSession.current = null;
    if (session?.documentId === docRef.current.id) {
      if (cancel)
        change({
          ...docRef.current,
          nodes: docRef.current.nodes.map((n) => (n.id === session.node.id ? session.node : n)),
        });
      commit();
    }
    setEditingTextId(null);
  }
  useEffect(() => {
    textSession.current = null;
    setEditingTextId(null);
  }, [doc.id]);
  function undo() {
    const next = history.current.undo(docRef.current);
    if (JSON.stringify(next.camera) !== JSON.stringify(docRef.current.camera))
      engine.current?.setCamera(next.camera);
    change(next);
    setRevision((v) => v + 1);
  }
  function redo() {
    const next = history.current.redo(docRef.current);
    if (JSON.stringify(next.camera) !== JSON.stringify(docRef.current.camera))
      engine.current?.setCamera(next.camera);
    change(next);
    setRevision((v) => v + 1);
  }
  function patchNodes(patch: (n: NeonNode) => NeonNode, continuous = false) {
    const apply = (d: NeonDocument) => ({
      ...d,
      nodes: d.nodes.map((n) => (selected.includes(n.id) && !n.locked ? patch(n) : n)),
    });
    if (continuous) {
      begin();
      change(apply(docRef.current));
    } else edit(apply);
  }
  function style(patch: Partial<TubeStyle>, continuous = false) {
    if (chosen.length) patchNodes((n) => ({ ...n, style: { ...n.style, ...patch } }), continuous);
    setBrush((v) => ({ ...v, ...patch }));
    if (patch.color) setColor(patch.color);
  }
  function add(nodes: NeonNode[]) {
    if (docRef.current.nodes.length + nodes.length > 500) {
      setNotice('A project can contain up to 500 objects. Remove or simplify some objects first.');
      return;
    }
    edit((d) => ({ ...d, nodes: [...d.nodes, ...nodes] }));
    setSelected(nodes.map((n) => n.id));
    setTab('object');
  }
  function chooseTool(next: Tool) {
    setTool(next);
    if (['draw', 'pen', 'line', 'rectangle', 'ellipse'].includes(next)) setSelected([]);
  }
  function addText() {
    if (docRef.current.nodes.length >= 500) {
      setNotice('A project can contain up to 500 objects. Remove or simplify some objects first.');
      return;
    }
    const n = regenerateText(textNode('Your words'));
    n.text!.size = 150;
    const next = regenerateText(n);
    add([next]);
    setTool('select');
    if (view === 'preview') setView('split');
    startTextEditing(next.id);
  }
  function remove() {
    if (!editable.length) return;
    edit((d) => ({ ...d, nodes: d.nodes.filter((n) => !selected.includes(n.id) || n.locked) }));
    setSelected([]);
  }
  function duplicate() {
    const groups = new Map<string, string>();
    add(
      editable.map((n) => {
        if (n.groupId && !groups.has(n.groupId)) groups.set(n.groupId, uid());
        return {
          ...structuredClone(n),
          id: uid(),
          name: n.name + ' copy',
          groupId: n.groupId ? groups.get(n.groupId) : undefined,
          transform: { ...n.transform, x: n.transform.x + 20, y: n.transform.y + 20 },
        };
      }),
    );
  }
  function group() {
    const id = uid();
    patchNodes((n) => ({ ...n, groupId: id }));
  }
  function align(axis: 'x' | 'y') {
    const b = selectionBounds(editable);
    patchNodes((n) => {
      const own = bounds(n);
      const delta =
        axis === 'x'
          ? b.x + b.width / 2 - own.x - own.width / 2
          : b.y + b.height / 2 - own.y - own.height / 2;
      return { ...n, transform: { ...n.transform, [axis]: n.transform[axis] + delta } };
    });
  }
  function reorder(dir: number) {
    if (!active) return;
    edit((d) => {
      const nodes = [...d.nodes],
        i = nodes.findIndex((n) => n.id === active.id),
        j = Math.max(0, Math.min(nodes.length - 1, i + dir));
      [nodes[i], nodes[j]] = [nodes[j], nodes[i]];
      return { ...d, nodes };
    });
  }
  function updateScene(patch: Partial<NeonDocument['scene']>, continuous = false) {
    if (continuous) {
      begin();
      change({ ...docRef.current, scene: { ...docRef.current.scene, ...patch } });
    } else edit((d) => ({ ...d, scene: { ...d.scene, ...patch } }));
  }
  async function switchProject(next: NeonDocument) {
    try {
      await saveProject(docRef.current);
    } catch (e) {
      setNotice(String(e));
      return false;
    }
    change(next);
    history.current.clear();
    setSceneRevision((v) => v + 1);
    setSelected([]);
    return true;
  }
  async function importFile(file: File) {
    try {
      if (/\.svg$/i.test(file.name) || file.type === 'image/svg+xml') {
        const result = importSVG(await file.text());
        add(result.nodes);
        setNotice(
          result.warnings.length
            ? result.warnings.join(' ')
            : `Imported ${result.nodes.length} vector objects.`,
        );
      } else if (/\.neon\.json$|\.json$/i.test(file.name)) {
        if (file.size > 40e6) throw Error('Please choose a project smaller than 40 MB.');
        const next = validateDocument(JSON.parse(await file.text()));
        next.id = uid();
        if (await switchProject(next)) setNotice('Project imported as a new local copy.');
      } else {
        const n = await readImage(file);
        add([n]);
        setTool('select');
        setNotice('Image added. Choose Trace image to turn its contours into neon.');
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }
  async function openProjects() {
    try {
      setProjects((await listProjects()).sort((a, b) => b.updated - a.updated));
      setSavedPresets(await listPresets());
      setModal('projects');
    } catch (e) {
      setNotice(String(e));
    }
  }
  async function openPresets() {
    setPresetName(docRef.current.name);
    setModal('presets');
    try {
      setSavedPresets(await listPresets());
    } catch (e) {
      setNotice(String(e));
    }
  }
  async function presetAction(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await action();
      setSavedPresets(await listPresets());
      setNotice(message);
    } catch (e) {
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  function saveCurrentPreset(makeDefault: boolean) {
    const snapshot = {
      ...docRef.current,
      camera: engine.current?.getCamera() ?? docRef.current.camera,
    };
    void presetAction(
      () => savePreset(snapshot, presetName, makeDefault),
      makeDefault
        ? 'Preset saved as your default for new projects and resets.'
        : 'Preset saved. Reuse it from Starting point or My presets.',
    );
  }
  function preset(which: string) {
    const savedPreset = savedPresets.find((p) => `saved:${p.id}` === which);
    const next = savedPreset
      ? instantiateDocument(savedPreset.document)
      : which === 'default'
        ? defaultDocument(savedPresets)
        : startingDocument();
    next.id = docRef.current.id;
    if (!savedPreset && which !== 'default')
      next.name =
        which === 'open' ? 'After hours' : which === 'coffee' ? 'Night café' : 'Make your mark';
    if (which === 'coffee') {
      next.nodes = next.nodes.map((n) =>
        n.kind === 'text'
          ? regenerateText({
              ...n,
              text: { ...n.text!, value: 'COFFEE', size: 190 },
              transform: { ...n.transform, x: 175, y: 425, scaleX: 1, scaleY: 1 },
              style: { ...n.style, color: '#ffbc7b' },
            })
          : { ...n, style: { ...n.style, color: '#b4eeaa' } },
      );
    } else if (which === 'blank') next.nodes = [];
    else next.nodes = next.nodes.map(regenerateText);
    history.current.begin({
      ...docRef.current,
      camera: engine.current?.getCamera() ?? docRef.current.camera,
    });
    change(next);
    commit();
    setSceneRevision((v) => v + 1);
    setSelected([]);
  }
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    (async () => {
      try {
        await loadFonts();
        const handoff = new URL(location.href).searchParams.get('handoff');
        let restored: NeonDocument | null = null;
        let availablePresets: SavedPreset[] = [];
        try {
          availablePresets = await listPresets();
          setSavedPresets(availablePresets);
        } catch (e) {
          setNotice(String(e));
        }
        try {
          if (handoff) {
            restored = await consumeHandoff(handoff);
            if (!restored) setNotice('This gallery handoff is unavailable in this browser.');
            window.history.replaceState(null, '', location.pathname);
          } else {
            const last = localStorage.getItem('neon-last-project');
            if (last) restored = await loadProject(last);
          }
        } catch (e) {
          setNotice(String(e));
        }
        const next = restored ?? defaultDocument(availablePresets);
        next.nodes = next.nodes.map(regenerateText);
        change(next);
        setSelected(next.nodes.filter((n) => n.kind === 'text').map((n) => n.id));
      } catch (e) {
        setNotice(String(e));
      } finally {
        setReady(true);
      }
    })();
  }, []);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      saveProject(doc)
        .then(() => setSaved('Saved on this device'))
        .catch((e) => {
          setSaved('Not saved');
          setNotice(e.message);
        });
    }, 700);
    return () => clearTimeout(timer);
  }, [doc, ready]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (saved === 'Unsaved changes' || saved === 'Not saved') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    addEventListener('beforeunload', before);
    return () => removeEventListener('beforeunload', before);
  }, [saved]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input,textarea,select') || target.isContentEditable) return;
      if (e.key === 'Escape') {
        setModal(null);
        setTrace(null);
        return;
      }
      if (modal || trace) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicate();
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        remove();
        return;
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const next = toolList.find((t) => t.key.toLowerCase() === e.key.toLowerCase());
        if (next) chooseTool(next.id);
        if (e.key.toLowerCase() === 't') addText();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [doc, selected, modal, trace]);
  useEffect(() => {
    if (!modal && !trace) return;
    const previous = document.activeElement as HTMLElement;
    const root = dialog.current;
    const focusable = () => [
      ...(root?.querySelectorAll<HTMLElement>(
        'button:not(:disabled),input,select,textarea,[tabindex="0"]',
      ) ?? []),
    ];
    focusable()[0]?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = focusable(),
        first = items[0],
        last = items.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener('keydown', trap);
    return () => {
      window.removeEventListener('keydown', trap);
      previous?.focus();
    };
  }, [modal, trace]);
  async function exportAs(format: 'png' | 'svg' | 'glb' | 'project') {
    setBusy(true);
    try {
      const slug = doc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'neon-sign';
      if (format === 'svg') download(toSVG(doc), slug + '.svg', 'image/svg+xml');
      else if (format === 'project')
        download(
          JSON.stringify({ ...doc, camera: engine.current?.getCamera() ?? doc.camera }, null, 2),
          slug + '.neon.json',
        );
      else if (!engine.current) throw Error('The 3D preview must be available for this export.');
      else if (format === 'png')
        download(await engine.current.exportPNG(pngWidth, transparent), slug + '.png');
      else
        download(
          new Blob([await engine.current.exportGLB()], { type: 'model/gltf-binary' }),
          slug + '.glb',
        );
      setNotice(`${format.toUpperCase()} exported.`);
    } catch (e) {
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="studio"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files[0];
        if (file) void importFile(file);
      }}
    >
      <header className="topbar">
        <a href="#" className="brand" aria-label="Neon Sign studio">
          <span className="brand-mark">
            <Zap size={20} fill="currentColor" />
          </span>
          <span>
            neon<span className="brand-light">sign</span>
            <small>LIGHT, MADE YOURS.</small>
          </span>
        </a>
        <div className="project-title">
          <input
            aria-label="Project name"
            value={doc.name}
            onFocus={begin}
            onBlur={commit}
            onChange={(e) => {
              begin();
              change({ ...docRef.current, name: e.target.value });
            }}
          />
          <span className="saved">
            <Check size={12} />
            {saved}
          </span>
        </div>
        <div className="top-actions">
          <button onClick={openPresets} aria-label="My presets">
            <Save size={16} />
            <span>My presets</span>
          </button>
          <button onClick={openProjects} aria-label="My projects">
            <FolderOpen size={16} />
            <span>My projects</span>
          </button>
          <button className="primary" onClick={() => setModal('export')}>
            <Download size={15} />
            <span>Export sign</span>
          </button>
        </div>
      </header>
      <div className="workspace-heading">
        <div>
          <span className="eyebrow">THE NEON WORKSHOP</span>
          <h1>
            A little light.<span> A lot of possibility.</span>
          </h1>
        </div>
        <div className="workspace-utilities">
          <button onClick={() => setModal('help')}>
            Quick guide <ExternalLink size={13} />
          </button>
          <span className="divider" />
          <IconButton label="Undo (⌘Z)" onClick={undo} disabled={!history.current.past.length}>
            <Undo2 size={17} />
          </IconButton>
          <IconButton label="Redo (⇧⌘Z)" onClick={redo} disabled={!history.current.future.length}>
            <Redo2 size={17} />
          </IconButton>
        </div>
      </div>
      <main className={`workspace view-${view}`}>
        <aside className="left-panel">
          <div className="section-label">CREATE</div>
          <div className="tool-grid">
            {toolList.slice(0, 4).map((t) => (
              <button
                key={t.id}
                className={tool === t.id ? 'tool active' : 'tool'}
                aria-pressed={tool === t.id}
                onClick={() => chooseTool(t.id)}
                title={`${t.label} (${t.key})`}
              >
                <t.icon size={18} />
                <span>{t.label}</span>
                <kbd>{t.key}</kbd>
              </button>
            ))}
          </div>
          <button className="add-text" onClick={addText}>
            <Type size={20} />
            <span>Add text</span>
            <kbd>T</kbd>
          </button>
          <div className="shape-tools">
            {toolList.slice(4).map((t) => (
              <IconButton
                key={t.id}
                label={`${t.label} (${t.key})`}
                onClick={() => chooseTool(t.id)}
              >
                <t.icon size={17} />
              </IconButton>
            ))}
          </div>
          <div className="import-buttons">
            <button onClick={() => input.current?.click()}>
              <Upload size={15} />
              Import SVG
            </button>
            <button onClick={() => imageInput.current?.click()}>
              <Image size={15} />
              Add image
            </button>
          </div>
          <div className="panel-separator" />
          <div className="section-label layer-heading">
            <span>LAYERS</span>
            <span>{doc.nodes.length.toString().padStart(2, '0')}</span>
          </div>
          <div className="layers">
            {[...doc.nodes].reverse().map((n) => (
              <div key={n.id} className={`layer ${selected.includes(n.id) ? 'selected' : ''}`}>
                <button
                  className="layer-select"
                  onClick={(e) => {
                    const group = n.groupId
                      ? doc.nodes.filter((v) => v.groupId === n.groupId).map((v) => v.id)
                      : [n.id];
                    setSelected(
                      e.shiftKey
                        ? selected.includes(n.id)
                          ? selected.filter((id) => !group.includes(id))
                          : [...new Set([...selected, ...group])]
                        : group,
                    );
                    setTab('object');
                    setTool('select');
                  }}
                >
                  <span className="layer-icon" style={{ color: n.style.color }}>
                    {n.kind === 'text' ? (
                      <Type size={16} />
                    ) : n.kind === 'reference' ? (
                      <Image size={16} />
                    ) : n.groupId ? (
                      <Group size={16} />
                    ) : (
                      <Spline size={16} />
                    )}
                  </span>
                  <span>{n.name}</span>
                </button>
                <IconButton
                  label={`${n.visible ? 'Hide' : 'Show'} ${n.name}`}
                  onClick={() =>
                    edit((d) => ({
                      ...d,
                      nodes: d.nodes.map((v) =>
                        v.id === n.id ? { ...v, visible: !v.visible } : v,
                      ),
                    }))
                  }
                >
                  {n.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                </IconButton>
                <IconButton
                  label={`${n.locked ? 'Unlock' : 'Lock'} ${n.name}`}
                  onClick={() =>
                    edit((d) => ({
                      ...d,
                      nodes: d.nodes.map((v) => (v.id === n.id ? { ...v, locked: !v.locked } : v)),
                    }))
                  }
                >
                  {n.locked ? <LockKeyhole size={12} /> : <LockKeyholeOpen size={12} />}
                </IconButton>
              </div>
            ))}
            {!doc.nodes.length && (
              <p className="empty-layers">
                A blank wall, a bright idea.
                <br />
                Draw your first tube.
              </p>
            )}
          </div>
          <div className="layer-actions">
            <IconButton label="Duplicate selected" onClick={duplicate} disabled={!editable.length}>
              <Copy size={15} />
            </IconButton>
            <IconButton
              label="Move layer up"
              onClick={() => reorder(1)}
              disabled={!active || active.locked}
            >
              <ChevronUp size={17} />
            </IconButton>
            <IconButton
              label="Move layer down"
              onClick={() => reorder(-1)}
              disabled={!active || active.locked}
            >
              <ChevronDown size={17} />
            </IconButton>
            <IconButton label="Delete selected" onClick={remove} disabled={!editable.length}>
              <Trash2 size={15} />
            </IconButton>
          </div>
          <div className="starter-card">
            <span className="eyebrow">A PLACE TO START</span>
            <div className="mini-sign">OPEN</div>
            <label>
              Starting point
              <select aria-label="Starting point" value="" onChange={(e) => preset(e.target.value)}>
                <option value="" disabled>
                  Choose a preset
                </option>
                <option value="open">After hours</option>
                <option value="coffee">Night café</option>
                <option value="blank">Blank canvas</option>
                {savedPresets.length > 0 && (
                  <optgroup label="Your presets">
                    {savedPresets.map((p) => (
                      <option key={p.id} value={`saved:${p.id}`}>
                        {p.name}
                        {p.isDefault ? ' · Default' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <button className="subtle-button" onClick={openPresets}>
              <Save size={14} />
              Save / manage presets
            </button>
          </div>
        </aside>
        <div className="canvas-area">
          <div className="view-switch">
            <div className="segmented">
              {(['split', 'design', 'preview'] as const).map((v) => (
                <button
                  key={v}
                  aria-pressed={view === v}
                  className={view === v ? 'active' : ''}
                  onClick={() => setView(v)}
                >
                  {v === 'split' ? 'Split view' : v === 'design' ? 'Design' : 'Preview'}
                </button>
              ))}
            </div>
            <span className="canvas-caption">FROM YOUR FIRST LINE TO YOUR FINAL GLOW</span>
          </div>
          <div className="canvas-panes">
            {view !== 'preview' && (
              <Editor
                doc={doc}
                selected={selected}
                tool={tool}
                color={color}
                onSelect={setSelected}
                onBegin={begin}
                onCommit={commit}
                onChange={change}
                editingTextId={editingTextId}
                onEditText={startTextEditing}
                onTextChange={changeText}
                onTextFinish={finishTextEditing}
                onAdd={(n) => add([{ ...n, style: { ...brush, color } }])}
                expanded={view === 'design'}
                onExpand={() => setView(view === 'design' ? 'split' : 'design')}
              />
            )}
            <div className={view === 'design' ? 'hidden-preview' : 'preview-wrapper'}>
              {ready && (
                <Preview
                  key={doc.id}
                  doc={doc}
                  ready={ready}
                  sceneRevision={sceneRevision}
                  onReady={(r) => {
                    engine.current = r;
                  }}
                  expanded={view === 'preview'}
                  onExpand={() => setView(view === 'preview' ? 'split' : 'preview')}
                />
              )}
            </div>
          </div>
          <div className="under-canvas">
            <span>
              <span className="small-spark">✦</span> Every good night starts with a little neon.
            </span>
            <button
              onClick={() => {
                preset('default');
                history.current.clear();
                setRevision(revision + 1);
              }}
            >
              <RotateCcw size={13} />
              Reset scene
            </button>
          </div>
          <div className="studio-note">
            <span>01 / MAKE YOUR MARK</span>
            <p>Type it. Draw it. Bring it to light.</p>
            <span>TEXT · VECTORS · IMAGES · FREEHAND</span>
          </div>
        </div>
        <aside className="right-panel">
          <div className="inspector-tabs">
            <button className={tab === 'object' ? 'active' : ''} onClick={() => setTab('object')}>
              <SlidersHorizontal size={15} />
              Object
            </button>
            <button className={tab === 'scene' ? 'active' : ''} onClick={() => setTab('scene')}>
              <Sun size={15} />
              Scene
            </button>
          </div>
          {tab === 'object' ? (
            <>
              <div className="inspector-title">
                <span className="section-label">
                  {active?.kind === 'text'
                    ? 'TEXT & TUBE'
                    : active?.kind === 'reference'
                      ? 'REFERENCE IMAGE'
                      : chosen.length
                        ? 'TUBE PROPERTIES'
                        : 'YOUR NEXT LINE'}
                </span>
                <h2>
                  {active?.name ??
                    (chosen.length ? `${chosen.length} objects` : 'Make something glow.')}
                </h2>
              </div>
              {active?.locked && (
                <p className="muted inspector-message">
                  This layer is locked. Unlock it in Layers to edit.
                </p>
              )}
              <fieldset disabled={!!active?.locked} className="inspector-fields">
                {active?.kind === 'text' && active.text && (
                  <>
                    <label className="field-label">
                      Your words
                      <textarea
                        aria-label="Sign text"
                        value={active.text.value}
                        onFocus={begin}
                        onBlur={commit}
                        onChange={(e) =>
                          patchNodes(
                            (n) =>
                              regenerateText({
                                ...n,
                                name: e.target.value.split('\n')[0] || 'Text',
                                text: { ...n.text!, value: e.target.value.slice(0, 300) },
                              }),
                            true,
                          )
                        }
                      />
                    </label>
                    <label className="field-label">
                      Typeface
                      <select
                        aria-label="Typeface"
                        value={active.text.font}
                        onChange={(e) =>
                          patchNodes((n) =>
                            regenerateText({ ...n, text: { ...n.text!, font: e.target.value } }),
                          )
                        }
                      >
                        {FONT_OPTIONS.map((f) => (
                          <option value={f.id} key={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Range
                      label="Text size"
                      value={active.text.size}
                      min={20}
                      max={500}
                      step={1}
                      onChange={(v) =>
                        patchNodes(
                          (n) => regenerateText({ ...n, text: { ...n.text!, size: v } }),
                          true,
                        )
                      }
                      onBegin={begin}
                      onCommit={commit}
                    />
                    <Range
                      label="Letter spacing"
                      value={active.text.spacing}
                      min={-10}
                      max={40}
                      step={1}
                      onChange={(v) =>
                        patchNodes(
                          (n) => regenerateText({ ...n, text: { ...n.text!, spacing: v } }),
                          true,
                        )
                      }
                      onBegin={begin}
                      onCommit={commit}
                    />
                    <label className="field-label">
                      Text alignment
                      <select
                        aria-label="Text alignment"
                        value={active.text.align}
                        onChange={(e) =>
                          patchNodes((n) =>
                            regenerateText({
                              ...n,
                              text: { ...n.text!, align: e.target.value as 'left' },
                            }),
                          )
                        }
                      >
                        <option value="left">Left</option>
                        <option value="center">Center</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                    <button
                      className="subtle-button"
                      onClick={() => {
                        patchNodes((n) => ({ ...n, kind: 'path', text: undefined }));
                        setTool('nodes');
                      }}
                    >
                      <Spline size={14} />
                      Convert to editable paths
                    </button>
                    <div className="panel-separator" />
                  </>
                )}
                {active?.kind === 'reference' ? (
                  <>
                    <Range
                      label="Image opacity"
                      value={active.image!.opacity}
                      min={0.05}
                      onChange={(v) =>
                        patchNodes((n) => ({ ...n, image: { ...n.image!, opacity: v } }), true)
                      }
                      onBegin={begin}
                      onCommit={commit}
                    />
                    <button className="primary full-width" onClick={() => setTrace(active)}>
                      <ScanLine size={16} />
                      Trace image
                    </button>
                    <p className="muted inspector-message">
                      Turn high-contrast outlines into editable neon paths.
                    </p>
                  </>
                ) : (
                  <>
                    <label className="field-label">
                      Tube color
                      <span className="color-value">
                        <input
                          type="color"
                          aria-label="Tube color"
                          value={styles?.color ?? color}
                          onFocus={begin}
                          onBlur={commit}
                          onChange={(e) => {
                            setColor(e.target.value);
                            style({ color: e.target.value }, true);
                          }}
                        />
                        <span>{(styles?.color ?? color).toUpperCase()}</span>
                      </span>
                    </label>
                    <div className="swatches">
                      {colors.map((c) => (
                        <button
                          key={c}
                          style={{ background: c }}
                          className={(styles?.color ?? color) === c ? 'selected' : ''}
                          aria-label={`Set color ${c}`}
                          onClick={() => {
                            setColor(c);
                            style({ color: c });
                          }}
                        />
                      ))}
                    </div>
                    {styles && (
                      <>
                        <Range
                          label="Tube diameter"
                          value={styles.diameter}
                          min={2}
                          max={22}
                          step={0.5}
                          unit=" px"
                          onChange={(v) => style({ diameter: v }, true)}
                          onBegin={begin}
                          onCommit={commit}
                        />
                        <Range
                          label="Brightness"
                          value={styles.brightness}
                          min={0}
                          max={5}
                          step={0.1}
                          onChange={(v) => style({ brightness: v }, true)}
                          onBegin={begin}
                          onCommit={commit}
                        />
                        <Range
                          label="Tube depth"
                          value={styles.depth}
                          min={0}
                          max={100}
                          step={1}
                          unit=" px"
                          onChange={(v) => style({ depth: v }, true)}
                          onBegin={begin}
                          onCommit={commit}
                        />
                        <label className="field-label">
                          Light behavior
                          <select
                            aria-label="Light behavior"
                            value={styles.effect}
                            onChange={(e) =>
                              style({ effect: e.target.value as TubeStyle['effect'] })
                            }
                          >
                            <option value="steady">Steady glow</option>
                            <option value="pulse">Slow pulse</option>
                            <option value="flicker">Vintage flicker</option>
                          </select>
                        </label>
                      </>
                    )}
                  </>
                )}
                {active && (
                  <details className="detail-section">
                    <summary>Position & shape</summary>
                    <div className="number-grid">
                      {(['x', 'y', 'rotation', 'scaleX', 'scaleY'] as const).map((key) => (
                        <label key={key}>
                          {
                            {
                              x: 'X position',
                              y: 'Y position',
                              rotation: 'Rotation',
                              scaleX: 'Scale X',
                              scaleY: 'Scale Y',
                            }[key]
                          }
                          <input
                            aria-label={key}
                            type="number"
                            step={key.startsWith('scale') ? 0.1 : 1}
                            value={Number(active.transform[key].toFixed(2))}
                            onFocus={begin}
                            onBlur={commit}
                            onChange={(e) => {
                              const value = +e.target.value;
                              if (
                                !Number.isFinite(value) ||
                                (key.startsWith('scale') && Math.abs(value) < 0.01)
                              )
                                return;
                              patchNodes(
                                (n) => ({ ...n, transform: { ...n.transform, [key]: value } }),
                                true,
                              );
                            }}
                          />
                        </label>
                      ))}
                    </div>
                    {active.kind === 'path' && (
                      <button
                        className="subtle-button"
                        onClick={() =>
                          patchNodes((n) => ({
                            ...n,
                            paths: n.paths.map((p) => ({ ...p, closed: !p.closed })),
                          }))
                        }
                      >
                        <Spline size={14} />
                        Toggle open / closed paths
                      </button>
                    )}
                  </details>
                )}
                {chosen.length > 1 && (
                  <div className="selection-actions">
                    <button onClick={group}>
                      <Group size={15} />
                      Group
                    </button>
                    <button onClick={() => patchNodes((n) => ({ ...n, groupId: undefined }))}>
                      <Ungroup size={15} />
                      Ungroup
                    </button>
                    <button onClick={() => align('x')}>
                      <AlignHorizontalJustifyCenter size={15} />
                      Align centers X
                    </button>
                    <button onClick={() => align('y')}>
                      <AlignVerticalJustifyCenter size={15} />
                      Align centers Y
                    </button>
                  </div>
                )}
              </fieldset>
            </>
          ) : (
            <div className="scene-fields">
              <div className="inspector-title">
                <span className="section-label">SET THE MOOD</span>
                <h2>The space around it.</h2>
              </div>
              <label className="field-label">
                Wall surface
                <select
                  aria-label="Wall surface"
                  value={doc.scene.wall}
                  onChange={(e) => updateScene({ wall: e.target.value as 'brick' })}
                >
                  <option value="brick">Midnight brick</option>
                  <option value="plaster">Soft plaster</option>
                  <option value="solid">Solid backdrop</option>
                </select>
              </label>
              <label className="field-label">
                Wall color
                <input
                  type="color"
                  aria-label="Wall color"
                  value={doc.scene.background}
                  onFocus={begin}
                  onBlur={commit}
                  onChange={(e) => updateScene({ background: e.target.value }, true)}
                />
              </label>
              <Range
                label="Glow spread"
                value={doc.scene.glow}
                max={2.5}
                onChange={(v) => updateScene({ glow: v }, true)}
                onBegin={begin}
                onCommit={commit}
              />
              <Range
                label="Ambient light"
                value={doc.scene.ambient}
                onChange={(v) => updateScene({ ambient: v }, true)}
                onBegin={begin}
                onCommit={commit}
              />
              <Range
                label="Distance from wall"
                value={doc.scene.wallDistance}
                min={15}
                max={120}
                step={1}
                unit=" px"
                onChange={(v) => updateScene({ wallDistance: v }, true)}
                onBegin={begin}
                onCommit={commit}
              />
              <div className="panel-separator" />
              <span className="section-label">THE FINISHING TOUCHES</span>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={doc.scene.backing}
                  onChange={(e) => updateScene({ backing: e.target.checked })}
                />
                Backing panel
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={doc.scene.clips}
                  onChange={(e) => updateScene({ clips: e.target.checked })}
                />
                Mounting clips
              </label>
              <button
                className="subtle-button"
                onClick={() => {
                  if (engine.current) edit((d) => ({ ...d, camera: engine.current!.getCamera() }));
                }}
              >
                <Save size={14} />
                Save current camera angle
              </button>
            </div>
          )}
          <div className="inspector-bottom">
            <Zap size={14} />
            <span>
              Built to experiment.
              <br />
              Made to glow.
            </span>
          </div>
        </aside>
      </main>
      <footer className="statusbar">
        <span>
          <span className="status-light" />
          All yours. All in your browser.
        </span>
        <span>
          {doc.nodes.filter((n) => n.kind !== 'reference').reduce((v, n) => v + n.paths.length, 0)}{' '}
          paths <span className="dot-separator">·</span> {selected.length} selected{' '}
          <span className="dot-separator">·</span> NEON SIGN / 01
        </span>
      </footer>
      <input
        hidden
        ref={input}
        type="file"
        accept=".svg,image/svg+xml"
        onChange={(e) => {
          if (e.target.files?.[0]) void importFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        hidden
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          if (e.target.files?.[0]) void importFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        hidden
        ref={projectInput}
        type="file"
        accept=".json,.neon.json"
        onChange={(e) => {
          if (e.target.files?.[0]) void importFile(e.target.files[0]);
          e.target.value = '';
          setModal(null);
        }}
      />
      {notice && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setNotice('')}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <div ref={dialog}>
        {trace && (
          <TraceDialog
            node={trace}
            onClose={() => setTrace(null)}
            onApply={(nodes) => {
              add(nodes);
              setTrace(null);
              setTool('select');
            }}
          />
        )}
        {modal && (
          <div className="modal-shade" onClick={() => setModal(null)}>
            <section
              className="modal"
              role="dialog"
              aria-modal="true"
              aria-label={
                modal === 'export'
                  ? 'Export sign'
                  : modal === 'projects'
                    ? 'My projects'
                    : modal === 'presets'
                      ? 'My presets'
                      : 'Quick guide'
              }
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-heading">
                <div>
                  <span className="eyebrow">
                    {modal === 'export'
                      ? 'TAKE YOUR LIGHT WITH YOU'
                      : modal === 'projects'
                        ? 'SAVED ON THIS DEVICE'
                        : modal === 'presets'
                          ? 'YOUR STARTING POINTS'
                          : 'YOUR WORKSHOP'}
                  </span>
                  <h2>
                    {modal === 'export'
                      ? 'Made it. Make it yours.'
                      : modal === 'projects'
                        ? 'Your little collection.'
                        : modal === 'presets'
                          ? 'Keep a little inspiration.'
                          : 'A few bright ideas.'}
                  </h2>
                </div>
                <IconButton label="Close dialog" onClick={() => setModal(null)}>
                  <X size={20} />
                </IconButton>
              </div>
              {modal === 'export' ? (
                <>
                  <p className="muted">
                    Choose a finished image, editable artwork, or the complete project.
                  </p>
                  <label className="field-label">
                    PNG resolution
                    <select
                      aria-label="PNG resolution"
                      value={pngWidth}
                      onChange={(e) => setPngWidth(+e.target.value)}
                    >
                      <option value={1024}>1024 px wide</option>
                      <option value={2048}>2048 px wide</option>
                      <option value={4096}>4096 px wide</option>
                    </select>
                  </label>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={transparent}
                      onChange={(e) => setTransparent(e.target.checked)}
                    />
                    Transparent background
                  </label>
                  <div className="export-grid">
                    {(
                      [
                        ['png', 'Rendered image', 'PNG · includes glow'],
                        ['svg', 'Vector paths', 'SVG · editable outlines'],
                        ['glb', '3D model', 'GLB · tubes & materials'],
                        ['project', 'Complete project', 'JSON · everything editable'],
                      ] as const
                    ).map(([format, title, sub]) => (
                      <button key={format} disabled={busy} onClick={() => void exportAs(format)}>
                        <Download size={20} />
                        <strong>{title}</strong>
                        <small>{sub}</small>
                      </button>
                    ))}
                  </div>
                  <p className="muted fine-print">
                    GLB includes emissive materials and enabled construction details. Bloom and wall
                    spill are specific to this studio.
                  </p>
                </>
              ) : modal === 'presets' ? (
                <>
                  <p className="muted">
                    Save the full design, materials, wall, images, and current camera view as a
                    reusable starting point. Presets stay in this browser.
                  </p>
                  <label className="field-label">
                    Preset name
                    <input
                      aria-label="Preset name"
                      value={presetName}
                      maxLength={100}
                      onChange={(e) => setPresetName(e.target.value)}
                    />
                  </label>
                  <div className="project-actions">
                    <button
                      className="primary"
                      disabled={busy || !presetName.trim()}
                      onClick={() => saveCurrentPreset(false)}
                    >
                      <Save size={16} />
                      Save preset
                    </button>
                    <button
                      disabled={busy || !presetName.trim()}
                      onClick={() => saveCurrentPreset(true)}
                    >
                      Save as default
                    </button>
                  </div>
                  <p className="muted fine-print">
                    Default:{' '}
                    {savedPresets.find((p) => p.isDefault)?.name ?? 'After hours (built-in OPEN)'}.
                    Used for new projects and Reset scene. Your last project still reopens on
                    reload.
                  </p>
                  <div className="project-list preset-list">
                    {savedPresets.map((p) => (
                      <div key={p.id}>
                        <button
                          disabled={busy}
                          aria-label={`Apply preset ${p.name}`}
                          onClick={() => {
                            preset(`saved:${p.id}`);
                            setModal(null);
                          }}
                        >
                          <Zap size={18} />
                          <span>
                            <strong>{p.name}</strong>
                            <small>
                              {p.document.nodes.length} objects{p.isDefault ? ' · Default' : ''}
                            </small>
                          </span>
                        </button>
                        <button
                          disabled={busy || p.isDefault}
                          aria-label={`Use ${p.name} as default`}
                          onClick={() =>
                            void presetAction(
                              () => setDefaultPreset(p.id),
                              'Default preset updated.',
                            )
                          }
                        >
                          {p.isDefault ? <Check size={16} /> : 'Use as default'}
                        </button>
                        <IconButton
                          disabled={busy}
                          label={`Update camera for preset ${p.name}`}
                          onClick={() =>
                            void presetAction(
                              () =>
                                updatePresetCamera(
                                  p.id,
                                  engine.current?.getCamera() ?? docRef.current.camera,
                                ),
                              'Preset camera updated to the current preview view.',
                            )
                          }
                        >
                          <Camera size={16} />
                        </IconButton>
                        <IconButton
                          disabled={busy}
                          label={`Delete preset ${p.name}`}
                          onClick={() =>
                            void presetAction(
                              () => removePreset(p.id),
                              p.isDefault
                                ? 'Preset deleted. New projects use the built-in OPEN scene.'
                                : 'Preset deleted.',
                            )
                          }
                        >
                          <Trash2 size={16} />
                        </IconButton>
                      </div>
                    ))}
                  </div>
                  {savedPresets.some((p) => p.isDefault) && (
                    <button
                      className="subtle-button"
                      disabled={busy}
                      onClick={() =>
                        void presetAction(
                          () => setDefaultPreset(null),
                          'Built-in OPEN restored as your default.',
                        )
                      }
                    >
                      <RotateCcw size={14} />
                      Use built-in OPEN as default
                    </button>
                  )}
                  {savedPresets.length === 0 && (
                    <p className="muted">
                      Your saved presets will appear here and in Starting point.
                    </p>
                  )}
                </>
              ) : modal === 'projects' ? (
                <>
                  <div className="project-actions">
                    <button
                      className="primary"
                      onClick={async () => {
                        const next = defaultDocument(savedPresets);
                        next.nodes = next.nodes.map(regenerateText);
                        if (await switchProject(next)) setModal(null);
                      }}
                    >
                      <Plus size={16} />
                      New project
                    </button>
                    <button onClick={() => projectInput.current?.click()}>
                      <Upload size={16} />
                      Import project
                    </button>
                  </div>
                  <div className="project-list">
                    {projects.map((p) => (
                      <div key={p.id}>
                        <button
                          onClick={async () => {
                            if (await switchProject(validateDocument(p.document))) setModal(null);
                          }}
                        >
                          <Zap size={20} />
                          <span>
                            <strong>{p.name || 'Untitled sign'}</strong>
                            <small>
                              {new Date(p.updated).toLocaleDateString()} · {p.document.nodes.length}{' '}
                              objects
                            </small>
                          </span>
                        </button>
                        <IconButton
                          label={`Delete project ${p.name}`}
                          onClick={async () => {
                            await removeProject(p.id);
                            setProjects(projects.filter((v) => v.id !== p.id));
                            if (doc.id === p.id)
                              setNotice(
                                'Deleted saved copy. The open design will save again when edited.',
                              );
                          }}
                        >
                          <Trash2 size={16} />
                        </IconButton>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="guide">
                  <p>
                    <strong>Start with a line.</strong> Draw freely, use the pen for precise curves,
                    or add a shape. Every path becomes a rounded neon tube.
                  </p>
                  <p>
                    <strong>Give it some words.</strong> Add text to type directly on the canvas, or
                    double-click existing text to edit it. Enter adds a line; ⌘/Ctrl+Enter or
                    clicking away finishes; Escape cancels. The side panel also edits your words,
                    typeface, spacing, and size. Convert to paths to move individual points.
                  </p>
                  <p>
                    <strong>Bring your own artwork.</strong> Drop in SVGs or images. Trace
                    high-contrast artwork, then refine its outlines with Edit points.
                  </p>
                  <p>
                    <strong>Make it glow.</strong> Choose a tube color and brightness. In Scene,
                    adjust the wall, light, and construction details.
                  </p>
                  <p>
                    <strong>Keep your work.</strong> Changes save on this device. Export a complete
                    project to move between browsers or keep a backup.
                  </p>
                  <div className="shortcut-list">
                    {toolList.map((t) => (
                      <span key={t.id}>
                        <kbd>{t.key}</kbd>
                        {t.label}
                      </span>
                    ))}
                    <span>
                      <kbd>⌘ Z</kbd>Undo
                    </span>
                    <span>
                      <kbd>⇧ ⌘ Z</kbd>Redo
                    </span>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
