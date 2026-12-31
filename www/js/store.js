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

// 글 단위의 최초 출처. 예전 받은함/원고 문서의 id는 출처가 분명하지만
// 예전 일반 id는 직접 작성, 붙여넣기, 복사를 구분할 수 없으므로 추측하지 않는다.
export function originOf(doc) {
  if (['ai', 'manual', 'unknown'].includes(doc?.origin)) return doc.origin;
  return /^(in|tw|br)[0-9a-z]+$/.test(doc?.id || '') ? 'ai' : 'unknown';
}
export function activeChapters() {
  return list('chapter').filter(c => {
    const s = get(c.storyId);
    return s?.type === 'story' && !s.deleted && s.id !== 'guide' && s.root !== 'guide';
  });
}
export function writingStats(chapters = activeChapters()) {
  const totals = { total: 0, ai: 0, manual: 0, unknown: 0 };
  for (const c of chapters) {
    const n = (c.text || '').replace(/\n/g, '').length;
    totals[originOf(c)] += n;
    totals.total += n;
  }
  return totals;
}
export function setOrigin(id, origin) {
  const doc = get(id);
  if (!doc || doc.deleted || doc.type !== 'chapter' || !['ai', 'manual', 'unknown'].includes(origin)) return;
  return put({ ...doc, origin, originAt: Date.now() }, 'local', true);
}

// still: 순서만 바꿀 때처럼 '마지막에 쓴 때'를 그대로 둔다
// history에서도 화면 갱신용으로 'inbox'를 쓰지만 AI가 넣은 글은 아니다.
export function put(doc, from = 'local', still = false, inboxOrigin = true) {
  const old = recs.get(doc.id);
  if (inboxOrigin && doc.type === 'chapter' && from === 'inbox' && (!old && doc.origin == null || old && !old.doc.text?.trim() && doc.text?.trim() && !old.doc.originAt)) doc = { ...doc, origin: 'ai' };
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
