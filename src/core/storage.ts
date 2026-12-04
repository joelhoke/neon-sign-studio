import { uid, validateDocument, type NeonDocument } from './model';
const DB = 'neon-sign',
  STORE = 'documents';
let connection: Promise<IDBDatabase> | undefined;
function db() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.result.createObjectStore('handoffs', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      connection = undefined;
      reject(Error('Browser storage is unavailable. Export a project file to keep your work.'));
    };
  }));
}
async function request<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, mode),
      req = fn(tx.objectStore(store));
    let result: T;
    req.onsuccess = () => {
      result = req.result;
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () =>
      reject(Error('Could not save to browser storage. Export your project to keep it.'));
    tx.onabort = () =>
      reject(Error('Browser storage is full or unavailable. Export your project to keep it.'));
  });
}
export async function saveProject(doc: NeonDocument) {
  await request(STORE, 'readwrite', (s) =>
    s.put({ id: doc.id, name: doc.name, updated: Date.now(), document: doc }),
  );
  localStorage.setItem('neon-last-project', doc.id);
}
export async function listProjects() {
  return request<{ id: string; name: string; updated: number; document: NeonDocument }[]>(
    STORE,
    'readonly',
    (s) => s.getAll(),
  );
}
export async function loadProject(id: string) {
  const row = await request<{ document: NeonDocument } | undefined>(STORE, 'readonly', (s) =>
    s.get(id),
  );
  return row ? validateDocument(row.document) : null;
}
export async function removeProject(id: string) {
  await request(STORE, 'readwrite', (s) => s.delete(id));
}
export async function createHandoff(doc: NeonDocument, id: string = uid()) {
  await request('handoffs', 'readwrite', (s) => s.put({ id, document: doc, updated: Date.now() }));
  return id;
}
export async function consumeHandoff(id: string) {
  const row = await request<{ document: NeonDocument } | undefined>('handoffs', 'readonly', (s) =>
    s.get(id),
  );
  if (!row) return null;
  const doc = validateDocument(row.document);
  doc.id = uid();
  doc.name = `${doc.name} · from gallery`;
  await saveProject(doc);
  return doc;
}
