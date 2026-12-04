import { beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { startingDocument, instantiateDocument } from '../src/core/model';
import { saveProject, loadProject } from '../src/core/storage';
import {
  savePreset,
  listPresets,
  removePreset,
  setDefaultPreset,
  updatePresetCamera,
  defaultDocument,
} from '../src/core/presets';

beforeEach(async () => {
  for (const preset of await listPresets()) await removePreset(preset.id);
});
describe('reusable scene presets', () => {
  it('keeps complete independent snapshots without overwriting projects', async () => {
    const doc = startingDocument();
    doc.nodes[0].groupId = doc.nodes[1].groupId = 'pair';
    doc.camera.position = [120, 80, 1000];
    await saveProject(doc);
    const preset = await savePreset(doc, '  Evening  ');
    doc.nodes[0].style.color = '#ffffff';
    expect(preset.name).toBe('Evening');
    const saved = (await listPresets())[0];
    expect(saved.document.nodes[0].style.color).toBe('#65e6ff');
    expect(saved.document.camera.position).toEqual([120, 80, 1000]);
    const camera = {
      position: [40, 20, 1250] as [number, number, number],
      target: [0, 0, 0] as [number, number, number],
    };
    await updatePresetCamera(saved.id, camera);
    const reframed = (await listPresets())[0];
    expect(reframed.document.camera).toEqual(camera);
    expect(reframed.document.nodes).toEqual(saved.document.nodes);
    expect(reframed.isDefault).toBe(saved.isDefault);
    const copy = instantiateDocument(saved.document);
    expect(copy.id).not.toBe(doc.id);
    expect(copy.nodes[0].id).not.toBe(saved.document.nodes[0].id);
    expect(copy.nodes[0].groupId).toBe(copy.nodes[1].groupId);
    expect(copy.nodes[0].groupId).not.toBe('pair');
    expect((await loadProject(doc.id))?.name).toBe('After hours');
  });
  it('maintains one default and falls back to the captured OPEN scene', async () => {
    const a = await savePreset(startingDocument(), 'A', true);
    const b = await savePreset(startingDocument(), 'B', true);
    expect((await listPresets()).filter((p) => p.isDefault).map((p) => p.id)).toEqual([b.id]);
    expect(defaultDocument(await listPresets()).name).toBe('B');
    await setDefaultPreset(a.id);
    expect(defaultDocument(await listPresets()).name).toBe('A');
    await removePreset(a.id);
    const fallback = defaultDocument(await listPresets());
    expect(fallback.name).toBe('After hours');
    expect(fallback.nodes.find((n) => n.kind === 'text')?.transform.scaleX).toBeCloseTo(1.3064618);
    expect(fallback.camera.position[1]).toBeCloseTo(262.3828611497683);
    await setDefaultPreset(b.id);
    await setDefaultPreset(null);
    expect((await listPresets()).some((p) => p.isDefault)).toBe(false);
  });
  it('rejects empty names and invalid scenes without changing the library', async () => {
    await expect(savePreset(startingDocument(), ' ')).rejects.toThrow('name');
    const invalid = startingDocument();
    invalid.width = -1;
    await expect(savePreset(invalid, 'Broken')).rejects.toThrow('supported');
    expect(await listPresets()).toEqual([]);
  });
});
