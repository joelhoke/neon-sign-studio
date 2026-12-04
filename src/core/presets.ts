import {
  instantiateDocument,
  startingDocument,
  uid,
  validateDocument,
  type NeonDocument,
} from './model';

export type SavedPreset = {
  id: string;
  name: string;
  updated: number;
  document: NeonDocument;
  isDefault: boolean;
};

// Separate from project autosaves: saving or using a preset cannot overwrite a project.
let connection: Promise<IDBDatabase> | undefined;
function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('neon-sign-presets', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('presets', { keyPath: 'id' });
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        connection = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      connection = undefined;
      reject(Error('Preset storage is unavailable. Export a project file to keep your design.'));
    };
  }));
}
async function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, result: (value: T) => void) => void,
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('presets', mode);
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () =>
      reject(Error('Could not save presets. Browser storage may be full or unavailable.'));
    run(tx.objectStore('presets'), (value) => {
      result = value;
    });
  });
}
export function listPresets() {
  return transact<SavedPreset[]>('readonly', (store, result) => {
    const request = store.getAll();
    request.onsuccess = () =>
      result(request.result.sort((a: SavedPreset, b: SavedPreset) => b.updated - a.updated));
  });
}
export async function savePreset(document: NeonDocument, name: string, makeDefault = false) {
  const title = name.trim();
  if (!title) throw Error('Give your preset a name.');
  const preset: SavedPreset = {
    id: uid(),
    name: title,
    updated: Date.now(),
    document: { ...validateDocument(document), name: title },
    isDefault: makeDefault,
  };
  await transact<void>('readwrite', (store) => {
    if (makeDefault) {
      const request = store.getAll();
      request.onsuccess = () => {
        for (const row of request.result as SavedPreset[])
          if (row.isDefault) store.put({ ...row, isDefault: false });
        store.put(preset);
      };
    } else store.put(preset);
  });
  return preset;
}
export function setDefaultPreset(id: string | null) {
  return transact<void>('readwrite', (store) => {
    const request = store.getAll();
    request.onsuccess = () => {
      const rows = request.result as SavedPreset[];
      if (id && !rows.some((row) => row.id === id)) {
        store.transaction.abort();
        return;
      }
      for (const row of rows) store.put({ ...row, isDefault: row.id === id });
    };
  });
}
export function removePreset(id: string) {
  return transact<void>('readwrite', (store) => {
    store.delete(id);
  });
}
export function updatePresetCamera(id: string, camera: NeonDocument['camera']) {
  const snapshot = structuredClone(camera);
  return transact<void>('readwrite', (store) => {
    const request = store.get(id);
    request.onsuccess = () => {
      const preset = request.result as SavedPreset | undefined;
      if (!preset) {
        store.transaction.abort();
        return;
      }
      store.put({
        ...preset,
        updated: Date.now(),
        document: { ...preset.document, camera: snapshot },
      });
    };
  });
}
export function defaultDocument(presets: SavedPreset[]) {
  const preset = presets.find((p) => p.isDefault);
  return preset ? instantiateDocument(validateDocument(preset.document)) : startingDocument();
}
