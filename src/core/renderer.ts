import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { pathD, transformPath, type NeonDocument, type NeonNode, type NeonPath } from './model';
import { createPowerOnSequence, powerOnIntensity } from './powerOn';
export interface NeonRenderer {
  update(doc: NeonDocument): void;
  render(delta: number, running: boolean): void;
  powerOn(animate: boolean): void;
  powerOff(): void;
  dispose(): void;
  resize(width: number, height: number): void;
  home(): void;
  getCamera(): NeonDocument['camera'];
  setCamera(settings: NeonDocument['camera']): void;
  exportPNG(width: number, transparent: boolean): Promise<Blob>;
  exportGLB(): Promise<ArrayBuffer>;
  setOrbit(enabled: boolean): void;
  project(x: number, y: number): { x: number; y: number };
}
function disposeGroup(group: THREE.Object3D) {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
    }
  });
}
function worldCurve(path: NeonPath, width: number, height: number): THREE.CurvePath<THREE.Vector3> {
  const curve = new THREE.CurvePath<THREE.Vector3>(),
    a = path.anchors;
  const v = (p: { x: number; y: number }) =>
    new THREE.Vector3(p.x - width / 2, height / 2 - p.y, 0);
  for (let i = 1; i < a.length + (path.closed ? 1 : 0); i++) {
    const p = a[(i - 1) % a.length],
      q = a[i % a.length];
    if (p.out || q.in)
      curve.add(new THREE.CubicBezierCurve3(v(p), v(p.out ?? p), v(q.in ?? q), v(q)));
    else if (Math.hypot(p.x - q.x, p.y - q.y) > 0.01) curve.add(new THREE.LineCurve3(v(p), v(q)));
  }
  return curve;
}
function wallTexture(kind: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 960;
  const ctx = c.getContext('2d')!;
  const relief = document.createElement('canvas');
  relief.width = relief.height = 960;
  const height = relief.getContext('2d')!;
  let seed = 431;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = kind === 'brick' ? '#555357' : '#999699';
  ctx.fillRect(0, 0, 960, 960);
  height.fillStyle = '#707070';
  height.fillRect(0, 0, 960, 960);
  if (kind === 'brick') {
    for (let row = 0; row < 16; row++)
      for (let col = -1; col < 6; col++) {
        const x = col * 160 + (row % 2 ? 80 : 0),
          y = row * 60;
        const val = Math.floor(125 + random() * 27);
        ctx.fillStyle = `rgb(${val + 4},${val},${val - 2})`;
        ctx.fillRect(x + 3, y + 3, 154, 54);
        height.fillStyle = '#b8b8b8';
        height.fillRect(x + 3, y + 3, 154, 54);
        height.fillStyle = '#929292';
        height.strokeRect(x + 3.5, y + 3.5, 153, 53);
        ctx.fillStyle = 'rgba(255,255,255,.06)';
        ctx.fillRect(x + 4, y + 4, 152, 1);
        ctx.fillStyle = 'rgba(0,0,0,.15)';
        ctx.fillRect(x + 4, y + 55, 152, 1);
      }
  }
  if (kind !== 'solid') {
    const data = ctx.getImageData(0, 0, 960, 960);
    const bumps = height.getImageData(0, 0, 960, 960);
    for (let i = 0; i < data.data.length; i += 4) {
      const n = (random() - 0.5) * (kind === 'brick' ? 22 : 16);
      for (let j = 0; j < 3; j++) data.data[i + j] += n;
      const grain = (random() - 0.5) * (kind === 'brick' ? 18 : 32);
      for (let j = 0; j < 3; j++) bumps.data[i + j] += grain;
    }
    ctx.putImageData(data, 0, 0);
    height.putImageData(bumps, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(relief);
  for (const map of [t, bump]) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(4500 / 960, 3200 / 960);
  }
  return { color: t, bump };
}

// Softbox reflections made locally: no image downloads or full transmission pass.
function studioReflections(renderer: THREE.WebGLRenderer) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#16191f';
  ctx.fillRect(0, 0, 512, 256);
  for (const [x, y, w, h, color] of [
    [60, 35, 52, 145, '#fff0dc'],
    [315, 65, 28, 115, '#b7d7ff'],
    [180, 10, 145, 24, '#dce4ee'],
  ] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  const source = new THREE.CanvasTexture(canvas);
  source.colorSpace = THREE.SRGBColorSpace;
  source.mapping = THREE.EquirectangularReflectionMapping;
  const generator = new THREE.PMREMGenerator(renderer);
  const environment = generator.fromEquirectangular(source);
  source.dispose();
  generator.dispose();
  return environment;
}
export function createNeonRenderer(
  canvas: HTMLCanvasElement,
  initial: NeonDocument,
  onError: (message: string) => void = () => {},
): NeonRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor('#08090d', 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const reflections = studioReflections(renderer);
  const scene = new THREE.Scene(),
    sign = new THREE.Group();
  scene.add(sign);
  const camera = new THREE.PerspectiveCamera(43, 1, 1, 10000);
  camera.position.fromArray(initial.camera.position);
  const controls = new OrbitControls(camera, canvas);
  controls.target.fromArray(initial.camera.target);
  controls.enableDamping = true;
  controls.minDistance = 350;
  controls.maxDistance = 2600;
  controls.maxPolarAngle = Math.PI * 0.85;
  controls.minPolarAngle = Math.PI * 0.15;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(800, 600), 0.85, 0.25, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const ambient = new THREE.HemisphereLight('#d7e3f5', '#29232d', 0.5);
  scene.add(ambient);
  const light = new THREE.DirectionalLight('#ffe4cc', 3);
  light.position.set(-380, 500, 500);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.camera.left = light.shadow.camera.bottom = -850;
  light.shadow.camera.right = light.shadow.camera.top = 850;
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 2200;
  light.shadow.bias = -0.00008;
  light.shadow.normalBias = 0.3;
  light.shadow.intensity = 0.65;
  light.shadow.radius = 3;
  scene.add(light);
  const fill = new THREE.DirectionalLight('#a9caff', 0.6);
  fill.position.set(450, 80, 300);
  scene.add(fill);
  let texture = wallTexture(initial.scene.wall),
    wallKind = initial.scene.wall;
  const wallMat = new THREE.MeshStandardMaterial({
    map: texture.color,
    bumpMap: texture.bump,
    bumpScale: initial.scene.wall === 'solid' ? 0 : 1.1,
    color: initial.scene.background,
    roughness: 0.95,
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(4500, 3200), wallMat);
  wall.position.z = -initial.scene.wallDistance;
  wall.receiveShadow = true;
  scene.add(wall);
  const spillCanvas = document.createElement('canvas');
  spillCanvas.width = 1024;
  spillCanvas.height = 768;
  const spillTexture = new THREE.CanvasTexture(spillCanvas);
  spillTexture.colorSpace = THREE.SRGBColorSpace;
  const spillMaterial = new THREE.MeshBasicMaterial({
    map: spillTexture,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    opacity: 0.22,
  });
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1050), spillMaterial);
  scene.add(spill);
  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(970, 620, 5),
    new THREE.MeshStandardMaterial({
      color: '#23212a',
      transparent: true,
      opacity: 0.6,
      roughness: 0.3,
      metalness: 0.15,
    }),
  );
  sign.add(backing);
  backing.castShadow = backing.receiveShadow = true;
  const groups = new Map<string, { key: string; group: THREE.Group; node: NeonNode }>();
  let doc = initial,
    lastSpill = '',
    time = 0,
    powered = true,
    ignitionSequence = createPowerOnSequence(),
    ignitionTime = ignitionSequence.duration,
    disposed = false,
    width = 800,
    height = 600;
  function rebuild(n: NeonNode) {
    const group = new THREE.Group();
    group.name = n.name;
    group.position.z = n.style.depth;
    const color = new THREE.Color(n.style.color),
      radius = n.style.diameter / 2;
    for (const p of n.paths) {
      if (p.anchors.length < 2) continue;
      const curve = worldCurve(transformPath(p, n.transform), doc.width, doc.height);
      if (curve.curves.length === 0) continue;
      const length = curve.getLength();
      if (length < 0.01) continue;
      const segments = Math.max(8, Math.min(1400, Math.ceil(length / 4)));
      const glass = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#777b83').lerp(color, 0.16),
        emissive: color,
        emissiveIntensity: n.style.brightness * 0.35,
        roughness: 0.25,
        metalness: 0.12,
        clearcoat: 1,
        clearcoatRoughness: 0.14,
        envMap: reflections.texture,
        envMapIntensity: 1.4,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      glass.userData.neonLayer = 'glass';
      const core = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#b9bbc2').lerp(color, 0.12),
        emissive: color.clone().lerp(new THREE.Color('white'), 0.04),
        emissiveIntensity: n.style.brightness * 1.8,
        roughness: 0.3,
      });
      core.userData.neonLayer = 'core';
      const outer = new THREE.Mesh(
        new THREE.TubeGeometry(curve, segments, radius, 16, p.closed),
        glass,
      );
      const inner = new THREE.Mesh(
        new THREE.TubeGeometry(curve, segments, radius * 0.65, 8, p.closed),
        core,
      );
      outer.castShadow = true;
      group.add(outer, inner);
      if (!p.closed)
        for (const t of [0, 1]) {
          const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 10), glass.clone());
          cap.castShadow = true;
          cap.position.copy(curve.getPoint(t));
          group.add(cap);
        }
      if (doc.scene.clips) {
        const count = Math.max(2, Math.ceil(length / 150));
        for (let i = 0; i < count; i++) {
          const t = (i + 0.3) / count;
          const position = curve.getPoint(t);
          const metal = new THREE.MeshStandardMaterial({
            color: '#737780',
            metalness: 0.7,
            roughness: 0.32,
            envMap: reflections.texture,
            envMapIntensity: 0.8,
          });
          const mountZ = (doc.scene.backing ? -9.5 : -doc.scene.wallDistance) - n.style.depth;
          const reach = Math.max(1, -radius - mountZ);
          const foot = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 2, 12), metal);
          foot.rotation.x = Math.PI / 2;
          foot.position.copy(position);
          foot.position.z = mountZ + 1;
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, reach, 8), metal);
          stem.rotation.x = Math.PI / 2;
          stem.position.copy(position);
          stem.position.z = -radius - reach / 2;
          const clip = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.7, 0.8, 6, 16), metal);
          clip.position.copy(position);
          clip.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 0, 1),
            curve.getTangent(t).normalize(),
          );
          for (const part of [foot, stem, clip]) {
            part.castShadow = true;
            group.add(part);
          }
        }
      }
    }
    return group;
  }
  function drawSpill() {
    const ctx = spillCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 1024, 768);
    ctx.save();
    ctx.translate(512, 384);
    ctx.scale(1024 / 1400, 768 / 1050);
    ctx.translate(-doc.width / 2, -doc.height / 2);
    ctx.globalCompositeOperation = 'lighter';
    for (const n of doc.nodes) {
      if (!n.visible || n.kind === 'reference') continue;
      ctx.strokeStyle = n.style.color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const radius of [28, 65, 120]) {
        ctx.filter = `blur(${radius + doc.scene.wallDistance * 0.45}px)`;
        ctx.globalAlpha = 0.045 * Math.min(n.style.brightness, 4);
        ctx.lineWidth = n.style.diameter + radius * 0.75;
        for (const path of n.paths) ctx.stroke(new Path2D(pathD(transformPath(path, n.transform))));
      }
    }
    ctx.restore();
    spillTexture.needsUpdate = true;
  }
  function update(next: NeonDocument) {
    doc = next;
    bloom.strength = doc.scene.glow;
    ambient.intensity = 0.15 + doc.scene.ambient * 0.7;
    light.intensity = 1.2 + doc.scene.ambient * 4;
    fill.intensity = 0.15 + doc.scene.ambient * 1.3;
    wall.position.z = -doc.scene.wallDistance;
    spill.position.z = wall.position.z + 0.2;
    backing.position.z = -12;
    backing.visible = doc.scene.backing;
    wallMat.color.set(doc.scene.background).lerp(new THREE.Color('#aba1b9'), 0.24);
    wallMat.bumpScale = doc.scene.wall === 'brick' ? 1.1 : doc.scene.wall === 'plaster' ? 0.4 : 0;
    if (wallKind !== doc.scene.wall) {
      texture.color.dispose();
      texture.bump.dispose();
      texture = wallTexture(doc.scene.wall);
      wallMat.map = texture.color;
      wallMat.bumpMap = texture.bump;
      wallMat.needsUpdate = true;
      wallKind = doc.scene.wall;
    }
    const ids = new Set(doc.nodes.map((n) => n.id));
    for (const [id, entry] of groups)
      if (!ids.has(id)) {
        sign.remove(entry.group);
        disposeGroup(entry.group);
        groups.delete(id);
      }
    for (const n of doc.nodes) {
      if (n.kind === 'reference') continue;
      const key = JSON.stringify([
        n.paths,
        n.transform,
        n.style.color,
        n.style.diameter,
        n.style.depth,
        doc.scene.clips,
        doc.scene.clips && doc.scene.wallDistance,
        doc.scene.clips && doc.scene.backing,
      ]);
      let entry = groups.get(n.id);
      if (!entry || entry.key !== key) {
        if (entry) {
          sign.remove(entry.group);
          disposeGroup(entry.group);
        }
        const group = rebuild(n);
        sign.add(group);
        entry = { key, group, node: n };
        groups.set(n.id, entry);
      }
      entry.node = n;
      entry.group.visible = n.visible;
    }
    const spillKey = JSON.stringify([
      doc.nodes.map((n) => [n.paths, n.transform, n.style.color, n.style.brightness, n.visible]),
      doc.scene.wallDistance,
    ]);
    if (lastSpill !== spillKey) {
      drawSpill();
      lastSpill = spillKey;
    }
    // Tube geometry and the mounting surface are static between edits.
    renderer.shadowMap.needsUpdate = true;
  }
  function render(delta: number, running: boolean) {
    if (disposed) return;
    controls.update();
    if (running) time += delta;
    ignitionTime = running
      ? Math.min(ignitionSequence.duration, ignitionTime + delta)
      : ignitionSequence.duration;
    const ignition = powered ? powerOnIntensity(ignitionSequence, ignitionTime) : 0;
    spillMaterial.opacity = 0.22 * ignition;
    for (const { node, group } of groups.values()) {
      const effect = node.style.effect;
      const factor = !running
        ? 1
        : effect === 'pulse'
          ? 0.65 + 0.35 * Math.sin(time * 2)
          : effect === 'flicker'
            ? Math.sin(time * 43 + node.id.length) * Math.sin(time * 17) > 0.6
              ? 0.25
              : 1
            : 1;
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (
          mesh.material instanceof THREE.MeshStandardMaterial &&
          mesh.material.emissive.getHex() !== 0
        ) {
          const inner = mesh.material.userData.neonLayer === 'core';
          mesh.material.emissiveIntensity =
            node.style.brightness * (inner ? 1.8 : 0.6) * factor * ignition;
          if (mesh.material.userData.neonLayer === 'glass')
            mesh.material.opacity = 1 - 0.68 * Math.min(1, factor * ignition);
        }
      });
    }
    composer.render();
  }
  let autoFrame =
    initial.camera.position[0] === 0 &&
    initial.camera.position[1] === 0 &&
    initial.camera.position[2] === 1150;
  controls.addEventListener('start', () => {
    autoFrame = false;
  });
  function resize(w: number, h: number) {
    width = Math.max(1, w);
    height = Math.max(1, h);
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    camera.aspect = width / height;
    if (autoFrame)
      camera.position.set(
        0,
        0,
        Math.max(
          1000,
          (doc.width * 1.22) /
            (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect),
        ),
      );
    camera.updateProjectionMatrix();
  }
  const lost = (e: Event) => {
    e.preventDefault();
    onError(
      'The 3D preview lost its graphics connection. Your design is safe; reload to restore the preview.',
    );
  };
  canvas.addEventListener('webglcontextlost', lost);
  const observer = new ResizeObserver((entries) => {
    const b = entries[0].contentRect;
    resize(b.width, b.height);
  });
  observer.observe(canvas);
  update(initial);
  resize(canvas.clientWidth || 800, canvas.clientHeight || 600);
  render(0, false);
  return {
    update,
    render,
    powerOn(animate) {
      powered = true;
      ignitionSequence = createPowerOnSequence();
      ignitionTime = animate ? 0 : ignitionSequence.duration;
      time = 0;
    },
    powerOff() {
      powered = false;
      ignitionTime = ignitionSequence.duration;
    },
    resize,
    setOrbit: (enabled) => {
      controls.enabled = enabled;
    },
    home() {
      autoFrame = true;
      controls.target.set(0, 0, 0);
      resize(width, height);
      controls.update();
    },
    getCamera() {
      return {
        position: camera.position.toArray() as [number, number, number],
        target: controls.target.toArray() as [number, number, number],
      };
    },
    setCamera(settings) {
      camera.position.fromArray(settings.position);
      controls.target.fromArray(settings.target);
      autoFrame =
        settings.position[0] === 0 && settings.position[1] === 0 && settings.position[2] === 1150;
      resize(width, height);
      controls.update();
    },
    project(x, y) {
      const rect = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(
        new THREE.Vector2(
          ((x - rect.left) / rect.width) * 2 - 1,
          (-(y - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      const p = new THREE.Vector3();
      ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p);
      return { x: p.x + doc.width / 2, y: doc.height / 2 - p.y };
    },
    async exportPNG(exportWidth, transparent) {
      // Settle ignition for export while respecting the preview's on/off state.
      render(0, false);
      const oldW = width,
        oldH = height,
        ratio = renderer.getPixelRatio();
      const ew = Math.min(4096, exportWidth),
        eh = Math.round((ew * oldH) / oldW);
      try {
        renderer.setPixelRatio(1);
        composer.setPixelRatio(1);
        resize(ew, eh);
        wall.visible = !transparent;
        spill.visible = !transparent;
        renderer.setClearColor(transparent ? '#000000' : '#08090d', transparent ? 0 : 1);
        let baseAlpha: Uint8ClampedArray | undefined;
        if (transparent) {
          renderer.render(scene, camera);
          const mask = document.createElement('canvas');
          mask.width = ew;
          mask.height = eh;
          const maskContext = mask.getContext('2d')!;
          maskContext.drawImage(canvas, 0, 0);
          baseAlpha = maskContext.getImageData(0, 0, ew, eh).data;
          renderer.setClearAlpha(1);
        }
        render(0, false);
        const out = document.createElement('canvas');
        out.width = ew;
        out.height = eh;
        const ctx = out.getContext('2d')!;
        ctx.drawImage(canvas, 0, 0);
        if (transparent) {
          const pixels = ctx.getImageData(0, 0, ew, eh);
          for (let i = 0; i < pixels.data.length; i += 4) {
            const halo = Math.max(pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]);
            const a = Math.max(baseAlpha?.[i + 3] ?? 0, halo < 3 ? 0 : halo);
            pixels.data[i + 3] = a;
            for (let j = 0; j < 3; j++)
              pixels.data[i + j] = a ? Math.min(255, (pixels.data[i + j] * 255) / a) : 0;
          }
          ctx.putImageData(pixels, 0, 0);
        }
        return await new Promise<Blob>((resolve, reject) =>
          out.toBlob(
            (b) => (b ? resolve(b) : reject(Error('Could not export the image.'))),
            'image/png',
          ),
        );
      } finally {
        wall.visible = spill.visible = true;
        renderer.setClearColor('#08090d', 1);
        renderer.setPixelRatio(ratio);
        composer.setPixelRatio(ratio);
        resize(oldW, oldH);
        render(0, false);
      }
    },
    async exportGLB() {
      render(0, false);
      const exporter = new GLTFExporter();
      return (await exporter.parseAsync(sign, { binary: true, onlyVisible: true })) as ArrayBuffer;
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      controls.dispose();
      disposeGroup(scene);
      texture.color.dispose();
      texture.bump.dispose();
      reflections.dispose();
      light.shadow.dispose();
      spillTexture.dispose();
      composer.dispose();
      bloom.dispose();
      renderer.dispose();
    },
  };
}
