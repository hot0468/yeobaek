// 기기 안 저장소(IndexedDB). 글은 항상 여기 먼저 저장되고, 드라이브는 뒤따라 맞춘다.
const recs = new Map();
let db = null;
const subs = new Set();
const chan = 'BroadcastChannel' in self ? new BroadcastChannel('yeobaek') : null;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const onChange = f => subs.add(f);
const emit = (ids, from) => subs.forEach(f => f(ids, from));

export async function load() {
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open('yeobaek', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('recs', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    const all = await new Promise((ok, no) => {
      const r = db.transaction('recs').objectStore('recs').getAll();
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    all.forEach(r => recs.set(r.id, r));
  } catch { db = null; }
  return !!db;
}

let failed = null;
export const onFail = f => (failed = f);
export function save(rec, from) {
  recs.set(rec.id, rec);
  if (db) try {
    const tx = db.transaction('recs', 'readwrite');
    tx.objectStore('recs').put(rec);
    tx.oncomplete = () => chan?.postMessage(rec);
    tx.onabort = tx.onerror = () => failed?.();
  } catch { failed?.(); }
  emit([rec.id], from);
}
if (chan) chan.onmessage = e => { recs.set(e.data.id, e.data); emit([e.data.id], 'tab'); };

export const rec = id => recs.get(id);
export const all = () => [...recs.values()];
export const get = id => recs.get(id)?.doc;
export const dirty = r => r.rev !== r.synced;

// still: 순서만 바꿀 때처럼 '마지막에 쓴 때'를 그대로 둔다
export function put(doc, from = 'local', still = false) {
  const old = recs.get(doc.id);
  doc = { ...doc, updated: still && doc.updated || Date.now() };
  save({ md5: null, fileId: null, synced: 0, ...old, id: doc.id, doc, rev: (old?.rev || 0) + 1 }, from);
  return doc;
}
// 기록까지 완전히 없앤다(이전 글 정리에만 쓴다)
export function drop(id) {
  recs.delete(id);
  try { db?.transaction('recs', 'readwrite').objectStore('recs').delete(id); } catch {}
}
// 예시 글: 고치기 전에는 드라이브에 올리지 않는다
export const seed = doc => save({ id: doc.id, doc, rev: 0, synced: 0, md5: null, fileId: null }, 'local');

export function list(type, storyId) {
  return all().map(r => r.doc)
    .filter(d => d.type === type && !d.deleted && (storyId == null || d.storyId === storyId))
    .sort((a, b) => type === 'story' ? b.touched - a.touched : a.order - b.order);
}
