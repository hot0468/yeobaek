// 구글 로그인과 드라이브 동기화. 권한은 drive.file: 이 앱이 만든 파일만 볼 수 있다.
import * as S from './store.js';
import * as N from './native.js';
import { GUIDE, titleOf, hash } from './inbox.js';
import { manuscripts, merge, sum } from './twoway.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3/files';
const UP = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = '여백';
const ls = {
  get: k => { try { return JSON.parse(localStorage.getItem('yb.' + k)); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem('yb.' + k) : localStorage.setItem('yb.' + k, JSON.stringify(v)); } catch {} }
};
export { ls };

export const clientId = () => self.YEOBAEK_CLIENT_ID || ls.get('client') || '';
export const redirectUri = () => location.origin + location.pathname;
const token = () => { const t = ls.get('token'); return t && t.exp > Date.now() + 60000 ? t.value : null; };

let status = 'off', note = '', listener = () => {};
export const onStatus = f => (listener = f);
export const state = () => ({ status, note, email: ls.get('email') });
const set = (s, n = '') => { status = s; note = n; listener(state()); };

/* 로그인: 페이지 이동 방식이라 팝업 차단에 걸리지 않는다 */
export function connect(silent) {
  if (N.isApp) return connectApp();
  const id = clientId();
  if (!id) return false;
  const st = S.uid() + S.uid();
  sessionStorage.setItem('yb.state', JSON.stringify({ st, hash: location.hash }));
  if (silent) sessionStorage.setItem('yb.tried', '1');
  const q = new URLSearchParams({
    client_id: id, redirect_uri: redirectUri(), response_type: 'token', scope: SCOPE, state: st,
    ...(silent ? { prompt: 'none' } : {}), ...(ls.get('email') ? { login_hint: ls.get('email') } : {})
  });
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
  return true;
}

async function connectApp() {
  if (status === 'connecting') return;
  set('connecting');
  try {
    if (!await N.login(true)) return set(ls.get('linked') ? 'expired' : 'off', '로그인을 마치지 못했습니다. 다시 시도해 주세요.');
    ls.set('linked', true);
    set('ready');
    await sync();
  } catch (e) { set(ls.get('linked') ? 'expired' : 'off', e?.message || '로그인하지 못했습니다.'); }
}

export function finishLogin() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('state') || !(h.has('access_token') || h.has('error'))) return null;
  let saved = {};
  try { saved = JSON.parse(sessionStorage.getItem('yb.state')) || {}; sessionStorage.removeItem('yb.state'); } catch {}
  history.replaceState(null, '', location.pathname + (saved.hash || ''));
  if (h.get('state') !== saved.st) return 'bad';
  if (h.has('error')) return h.get('error');
  ls.set('token', { value: h.get('access_token'), exp: Date.now() + (+h.get('expires_in') || 3600) * 1000 });
  ls.set('linked', true);
  sessionStorage.removeItem('yb.tried');
  return 'ok';
}

export function start() {
  if (N.isApp) { set(ls.get('linked') ? 'ready' : 'off'); return sync(); }
  if (token()) { set('ready'); return sync(); }
  set(ls.get('linked') ? 'expired' : 'off');
}
// 로그인이 풀렸으면 화면 이동 한 번으로 조용히 다시 잇는다(글쓰기 중에는 호출하지 않는다)
export function renew() {
  if (N.isApp) return false;
  if (!clientId() || !ls.get('linked') || token() || !navigator.onLine) return false;
  try { if (sessionStorage.getItem('yb.tried')) return false; } catch { return false; }
  return connect(true);
}
export function disconnect() {
  ['token', 'linked', 'email'].forEach(k => ls.set(k, null));
  if (N.isApp) N.logout();
  set('off');
}

async function call(url, opt = {}) {
  let r;
  if (N.isApp) r = await N.request(url, opt);
  else {
    const t = token();
    if (!t) throw Object.assign(Error('login'), { code: 401 });
    r = await fetch(url, { ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + t } });
  }
  if (!r.ok) throw Object.assign(Error('Drive ' + r.status), { code: r.status, body: await r.text().catch(() => '') });
  return r;
}
const json = async (u, o) => (await call(u, o)).json();

async function listFiles() {
  const out = [];
  let page = '';
  do {
    const q = new URLSearchParams({
      q: "trashed=false and properties has { key='app' and value='yeobaek' }", pageSize: '1000',
      fields: 'nextPageToken,files(id,mimeType,md5Checksum,modifiedTime,properties)', ...(page && { pageToken: page })
    });
    const r = await json(API + '?' + q);
    out.push(...r.files);
    page = r.nextPageToken;
  } while (page);
  return out;
}
const download = async id => (await call(`${API}/${id}?alt=media`)).json();

async function upload(doc, fileId, folder) {
  const kind = { story: '작품', chapter: '글', card: '설정', setver: '설정 버전', version: '이전 글' }[doc.type];
  const meta = { name: `${kind} ${doc.title || '제목 없음'}.json`, mimeType: 'application/json' };
  if (!fileId) Object.assign(meta, { parents: [folder], properties: { app: 'yeobaek', docId: doc.id, kind: doc.type } });
  const b = 'yb' + S.uid();
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(doc)}\r\n--${b}--`;
  return json(`${UP}${fileId ? '/' + fileId : ''}?uploadType=multipart&fields=id,md5Checksum`,
    { method: fileId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body });
}

// 두 기기에서 같은 문서를 고쳤을 때. 어느 쪽 글도 버리지 않는다.
export function reconcile(L, R) {
  if (JSON.stringify(L) === JSON.stringify(R)) return { same: true };
  if (L.deleted && !R.deleted) return { take: R };
  if (R.deleted) return { keep: L };
  if (L.type === 'version') return { keep: L };
  if (L.type === 'story' || L.type === 'setver') return R.updated > L.updated ? { take: R } : { keep: L };
  if (L.title === R.title && L.text === R.text) {
    if (L.type === 'card') return { keep: L };
    const ids = new Set(L.memos.map(m => m.id));
    // 출처만 바꾼 기기와 본문/메모를 고친 기기가 만났을 때도 최신 분류를 보존한다.
    const source = (R.originAt || 0) > (L.originAt || 0) || L.origin == null && R.origin != null ? R : L;
    return { keep: { ...L, ...(source.origin != null ? { origin: source.origin, originAt: source.originAt } : {}), memos: [...L.memos, ...R.memos.filter(m => !ids.has(m.id))] } };
  }
  return { keep: L, copy: { ...R, ...(R.type === 'chapter' ? { origin: S.originOf(R) } : {}), id: S.uid(), order: R.order + 0.001, title: (R.title || '제목 없음') + ' (다른 기기에서 쓴 사본)' } };
}

async function pool(items, fn) {
  const q = [...items];
  await Promise.all([1, 2, 3, 4].map(async () => { while (q.length) await fn(q.shift()); }));
}

// 받은함을 쓰면 작품마다 AI가 읽을 원고 문서를 하나씩 맞춰 둔다
const lastCopy = new Map();
export const copyNow = () => lastCopy.clear();
let force = false;                                                     // 직접 누른 동기화: 기다리지 않고 바로 옮긴다
// 앱이 마지막으로 올린 원고(견줄 기준)를 기기에 둔다. 문서마다 { time, text }
let bases = null;
const baseDb = () => bases ||= new Promise(ok => {
  const r = indexedDB.open('yeobaek-base', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('b');
  r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
});
const memo = new Map();
async function getBase(id) {
  if (memo.has(id)) return memo.get(id);
  const db = await baseDb();
  return db ? new Promise(ok => { const r = db.transaction('b').objectStore('b').get(id); r.onsuccess = () => ok(r.result); r.onerror = () => ok(); }) : undefined;
}
async function setBase(id, v) { memo.set(id, v); (await baseDb())?.transaction('b', 'readwrite').objectStore('b').put(v, id); }

export const hooks = { typing: () => false, before() {}, merged() {}, broken() {} };
const waiting = new Map();
const readCopy = async id => (await (await call(`${API}/${id}/export?mimeType=${encodeURIComponent('text/plain')}`)).text()).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

// 원고 문서를 읽어 AI가 고친 것이 있으면 앱에 옮긴다. 'wait'면 아직 올리지 말아야 한다
async function takeEdits(s, f, bf) {
  if (f.properties.k !== hash(f.properties.h + f.properties.n)) return;   // 예전 버전 앱이 올린 문서는 기준이 없어 견줄 수 없다
  let base = await getBase(f.id);
  if (base?.time === f.modifiedTime) return;
  const now = await readCopy(f.id);
  if (sum(now) === f.properties.n) { await setBase(f.id, { ...(base?.n === f.properties.n ? base : { n: f.properties.n, text: now }), time: f.modifiedTime }); waiting.delete(f.id); return; }
  // 고치는 중일 수 있으니 한 번 더 볼 때까지 그대로면 옮긴다. 여기서 한창 쓰는 중이어도 기다린다
  if (!force && waiting.get(f.id) !== f.modifiedTime) { waiting.set(f.id, f.modifiedTime); return 'wait'; }
  if (!force && hooks.typing()) return 'wait';
  hooks.before();
  // 다른 기기가 올린 뒤 바로 AI가 고쳤으면 이 기기에는 기준이 없다. 드라이브에 함께 둔 기준을 받는다
  if (bf?.properties.n === f.properties.n && !(base?.n === f.properties.n && base.ids)) base = await download(bf.id);
  else if (base?.n !== f.properties.n) base = null;
  const r = base ? merge(S.get(s.id), base.text, now, f.modifiedTime, base.ids) : { broken: true, log: [] };
  if (r.broken) {
    const id = 'br' + S.uid();
    S.put({ id, type: 'chapter', storyId: s.id, title: '원고 문서에서 고친 내용 (확인 필요)', text: now.replace(/^\s{0,3}#+\s*/gm, ''), memos: [], created: Date.now(), order: (S.list('chapter', s.id).at(-1)?.order || 0) + 1 }, 'inbox');
    hooks.broken(s);
  } else if (r.log.length) hooks.merged(r.log);
  waiting.delete(f.id);
  again = true;                                                       // 고친 글을 다른 기기로도 보낸다
  return 'now';
}
const trash = f => call(`${API}/${f.id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":true}' });
async function mirror(files) {
  if (!box) return;
  // 버린 작품의 원고는 AI가 읽지 못하게 드라이브 휴지통으로 보낸다
  let mine = files.filter(f => /^(copy|base)$/.test(f.properties?.role)).sort((a, b) => a.id < b.id ? -1 : 1);
  for (const f of mine) if (S.get(f.properties.story)?.deleted) await trash(f);
  const at = (role, story, part) => mine.find(f => f.properties.role === role && f.properties.story === story && (+f.properties.part || 1) === part);
  for (const s of S.list('story')) {
    if (s.id === 'guide') continue;
    const held = new Set();
    let got = false;
    // 두 기기가 동시에 만들어 겹친 문서: 어느 기기에서나 같은 하나(id가 앞선 것)만 남긴다. 버리기 전에 AI가 고친 내용은 옮긴다
    const seen = new Set(), dup = [];
    for (const f of mine) if (f.properties.story === s.id) { const k = f.properties.role + (f.properties.part || 1); seen.has(k) ? dup.push(f) : seen.add(k); }
    for (const f of dup) {
      if (f.properties.role === 'copy') {
        const r = await takeEdits(s, f, mine.find(b => b.properties.role === 'base' && b.properties.story === s.id && b.properties.n === f.properties.n));
        if (r === 'wait') { held.add(+f.properties.part || 1); continue; }
        if (r === 'now') got = true;
      } else if (dup.some(c => c.properties.role === 'copy' && c.properties.part === f.properties.part)) continue;   // 짝인 원고를 치운 다음에 치운다
      await trash(f);
      f.gone = true;
    }
    mine = mine.filter(f => !f.gone);
    const own = mine.filter(f => f.properties.role === 'copy' && f.properties.story === s.id && !dup.includes(f));
    for (const f of own) {
      const part = +f.properties.part || 1, r = await takeEdits(s, f, at('base', s.id, part));
      if (r === 'wait') held.add(part);
      if (r === 'now') { got = true; f.taken = true; }
    }
    const parts = manuscripts(S.get(s.id));
    for (let i = 0; i < parts.length; i++) {
      const m = parts[i], part = i + 1, f = at('copy', s.id, part), bf = at('base', s.id, part), key = s.id + '/' + part;
      if (held.has(part)) continue;
      // 쓰는 동안 매번 올리지 않고 문서마다 3분에 한 번만 올린다
      if (!f?.taken && (f?.properties.h === m.hash || !got && Date.now() - (lastCopy.get(key) || 0) < 18e4)) continue;
      // 올리기 직전에 AI가 고쳤으면 덮지 않고 다음에 읽는다
      if (f && (await json(`${API}/${f.id}?fields=modifiedTime`)).modifiedTime !== f.modifiedTime) continue;
      lastCopy.set(key, Date.now());
      const about = { app: 'yeobaek', story: s.id, part: String(part), n: m.sum }, parents = async id => id ? {} : { parents: [folderId || await makeFolder()] };
      await writeDoc(bf?.id, { name: `${titleOf(s)} 기준${parts.length > 1 ? ' ' + part : ''}.json`, ...(bf ? {} : { mimeType: 'application/json' }), ...await parents(bf), properties: { ...about, role: 'base' } }, JSON.stringify({ text: m.text, ids: m.ids }), 'application/json');
      const up = await writeDoc(f?.id, { name: m.name, ...(f ? {} : { mimeType: 'application/vnd.google-apps.document' }), ...await parents(f), properties: { ...about, role: 'copy', h: m.hash, k: hash(m.hash + m.sum) } }, m.text);
      await setBase(up.id, { time: up.modifiedTime, n: m.sum, text: m.text, ids: m.ids });
    }
    // 글이 줄어 남는 문서는 치운다
    for (const f of mine) if (f.properties.story === s.id && (+f.properties.part || 1) > parts.length && !held.size) await trash(f);
  }
}
let folderId = null;
const makeFolder = async () => folderId = (await json(API + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder', properties: { app: 'yeobaek' } }) })).id;

/* 받은함: ChatGPT 같은 다른 앱이 글을 써넣는 구글 문서. 앱이 만든 문서라 drive.file 권한으로 읽을 수 있다 */
export const INBOX = '여백 받은함';
const TOP = GUIDE.map(l => '[여백 받은함] ' + l).join('\n');
let box = null, inboxListener = () => {};
export const onInbox = f => (inboxListener = f);
export const inbox = () => box;
async function readInbox(id) {
  const md = await (await call(`${API}/${id}/export?mimeType=${encodeURIComponent('text/markdown')}`)).text();
  return md.replace(/^\uFEFF/, '').replace(/\\([\\`*_{}[\]()#+\-.!>~|=&<])/g, '$1').split('\n').filter(l => !l.includes('[여백 받은함]')).join('\n').trim();
}
async function peekInbox(f) {
  if (!f) { box = null; return; }
  if (box?.id === f.id && box.time === f.modifiedTime) return;
  try {
    const text = await readInbox(f.id);
    const fresh = text && text !== box?.text;
    box = { id: f.id, time: f.modifiedTime, text };
    // 예전 안내 문구를 새 형식으로 바꾼다
    if (!text && f.properties.guide !== '6') box.time = (await writeDoc(f.id, { name: INBOX, properties: { guide: '6' } }, TOP)).modifiedTime;
    if (fresh) inboxListener(box);
  } catch (e) { if (e.code === 401) throw e; }   // 받은함을 못 읽어도 글 저장은 계속한다
}
async function writeDoc(id, meta, text, type = 'text/plain') {
  const b = 'yb' + S.uid();
  return json(`${UP}${id ? '/' + id : ''}?uploadType=multipart&fields=id,modifiedTime`, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b },
    body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}; charset=UTF-8\r\n\r\n${text}\n\r\n--${b}--` });
}
export async function makeInbox() {
  await settle();
  if (box) return box;
  const f = await writeDoc(null, { name: INBOX, mimeType: 'application/vnd.google-apps.document', parents: [folderId || await makeFolder()], properties: { app: 'yeobaek', role: 'inbox', guide: '6' } }, TOP);
  return box = { id: f.id, time: f.modifiedTime, text: '' };
}
// 가져온 뒤 비운다. 그사이 내용이 바뀌었으면 비우지 않는다(지운 내용은 문서의 버전 기록에 남는다)
export async function clearInbox(taken) {
  if (!box || await readInbox(box.id) !== taken) return false;
  const f = await writeDoc(box.id, { name: INBOX, properties: { guide: '6' } }, TOP);
  box = { id: box.id, time: f.modifiedTime, text: '' };
  return true;
}

let busy = false, again = false, copies = [];
export const takeCopies = () => copies.splice(0);
export async function sync() {
  if (busy) { again = true; return; }
  if (!ls.get('linked')) return;
  if (!N.isApp && !token()) return set('expired');
  if (!navigator.onLine) return set('offline');
  busy = true; again = false;
  set('syncing');
  try {
    if (!ls.get('email')) {
      const me = await json('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)');
      ls.set('email', me.user?.emailAddress);
    }
    const files = await listFiles();
    let folder = files.find(f => f.mimeType.endsWith('.folder'))?.id;
    folderId = folder;
    await peekInbox(files.find(f => f.properties?.role === 'inbox'));
    const byDoc = new Map();
    for (const f of files) {
      const id = f.properties?.docId, o = byDoc.get(id);
      if (id && (!o || f.modifiedTime > o.modifiedTime)) byDoc.set(id, f);
    }
    const pull = (id, f, doc, seen) => {
      const now = S.rec(id);
      if ((now?.rev ?? -1) !== seen) { again = true; return; }     // 받는 사이 글을 더 썼다
      const rev = (now?.rev || 0) + 1;
      S.save({ id, doc, rev, synced: rev, md5: f.md5Checksum, fileId: f.id }, 'drive');
    };
    const push = async (id, f) => {
      const r = S.rec(id), rev = r.rev;
      if (r.doc.type === 'version' && r.doc.purged) {                  // 오래된 이전 글은 파일째 지운다
        if (f) await call(`${API}/${f.id}`, { method: 'DELETE' }).catch(e => { if (e.code !== 404) throw e; });
        return S.drop(id);
      }
      if (f) {
        const cur = await json(`${API}/${f.id}?fields=md5Checksum`);
        if (cur.md5Checksum !== f.md5Checksum) { again = true; return; }  // 방금 다른 기기가 저장했다
      }
      const up = await upload(r.doc, f?.id, folder);
      S.save({ ...S.rec(id), synced: rev, md5: up.md5Checksum, fileId: up.id }, 'sync');
    };
    // 원고를 먼저, 이전 글은 나중에 받는다
    await pool([...byDoc].sort((a, b) => (a[1].properties.kind === 'version') - (b[1].properties.kind === 'version')), async ([id, f]) => {
      const r = S.rec(id), seen = r?.rev ?? -1;
      const changed = !r || r.md5 !== f.md5Checksum;
      if (!changed) { if (S.dirty(r)) await push(id, f); return; }
      const R = await download(f.id);
      const cur = S.rec(id);
      if (!cur || !S.dirty(cur)) return pull(id, f, R, seen);
      const v = reconcile(cur.doc, R);
      if (v.same) return S.save({ ...cur, synced: cur.rev, md5: f.md5Checksum, fileId: f.id }, 'sync');
      if (v.take) return pull(id, f, v.take, cur.rev);
      if (v.copy) { S.put(v.copy); copies.push(v.copy.title); again = true; }
      if (v.keep !== cur.doc) S.save({ ...cur, doc: v.keep, rev: cur.rev + 1 }, 'drive');
      await push(id, f);
    });
    // 다른 기기가 지운 이전 글은 다시 올리지 않고 여기서도 지운다
    S.all().filter(r => r.doc.type === 'version' && r.fileId && !byDoc.has(r.id)).forEach(r => S.drop(r.id));
    const fresh = S.all().filter(r => !byDoc.has(r.id) && (S.dirty(r) || r.fileId));
    if (fresh.length && !folder) {
      folder = await makeFolder();
    }
    await pool(fresh, r => push(r.id));
    if (!again) await mirror(files).catch(e => { if (e.code === 401) throw e; });
    ls.set('last', Date.now());
    set('ready');
  } catch (e) {
    if (e.code === 401) { ls.set('token', null); set('expired'); }
    else if (e.code === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(e.body)) set('error', '구글 클라우드에서 Google Drive API를 켜 주세요.');
    else if (e.code === 403 && /storageQuota/.test(e.body)) set('error', '구글드라이브 용량이 가득 찼습니다.');
    else set(navigator.onLine ? 'error' : 'offline', '드라이브에 저장하지 못했습니다. 글은 이 기기에 있고, 1분 안에 다시 시도합니다.');
    again = false;
  } finally { busy = false; }
  if (again) setTimeout(sync, 1500);
}

// 앱을 닫기 전에: 진행 중인 저장까지 기다린다
export async function syncNow() {
  copyNow();
  force = true;
  try { await settle(); if (again) await settle(); } finally { force = false; }
  return status === 'ready';
}
export async function settle() {
  while (busy) await new Promise(r => setTimeout(r, 80));
  await sync();
}
