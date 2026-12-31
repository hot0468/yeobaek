import * as S from './store.js';
import * as D from './drive.js';
import * as N from './native.js';
import * as I from './inbox.js';
import * as V from './editions.js';
import * as F from './files.js';
import * as B from './backup.js';
import { versions, snapshot, beforeEdit } from './versions.js';
import { toCards, toChapters, looksLikeSettings } from './importer.js';
import { sentenceAt, paragraphAt, trim, moveMemos, moveRange } from './text.js';

const PREVIEW = /claude/i.test(location.hostname) || self !== top;
const app = document.getElementById('app');
const wide = matchMedia('(min-width:1080px)');
const COLORS = { 쪽: '#26407c', 연지: '#a8324a', 치자: '#e2a72e', 쑥: '#57704f', 먹: '#3a3d42', 가지: '#5a3a6e', 하늘: '#8db8d8', 살구: '#eba58c' };
const LIGHT = ['치자', '하늘', '살구'];
const KINDS = {
  인물: '나이: \n외모: \n성격: \n말투: \n관계: ', 장소: '', 세계관: '', 줄거리: '', 기타: ''
};
const FONTS = { 고운바탕: '"Gowun Batang"', 나눔명조: '"Nanum Myeongjo"', 본명조: '"Noto Serif KR"', 고운돋움: '"Gowun Dodum"', 플렉스산스: '"IBM Plex Sans KR"' };
const prefs = { font: '고운바탕', size: 18, line: 1.9, width: 640, mode: 'auto', ...D.ls.get('prefs') };
// 처음 크기: PC 16, 폰 15. 예전 기본값을 그대로 쓰던 기기만 새 기본값으로 바꾸고, 직접 고른 크기는 그대로 둔다
if ((prefs.v || 0) < 3) {
  const phone = matchMedia('(max-width:699px)').matches;
  if (prefs.size === 18 || (phone && prefs.size === 16)) prefs.size = phone ? 15 : 16;
  prefs.v = 3;
}

/* 작은 도구들 */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b);
    else if (k in e && k !== 'list' && k !== 'form') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
const btn = (label, onclick, cls = '', more = {}) => h('button', { type: 'button', className: cls, onclick, ...more }, label);
const ICONS = {
  pages: 'M4 5h7v14H4zM13 5h7v14h-7z',
  find: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5', inbox: 'M4 13l2.5-8h11L20 13v6H4zM4 13h4.5l1.5 2.5h4l1.5-2.5H20', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', bin: 'M5 7h14M9 7V4.5h6V7M7 7l1 12.5h8L17 7', more: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  up: 'M6 14.5l6-6 6 6', down: 'M6 9.5l6 6 6-6', close: 'M7 7l10 10M17 7L7 17', moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M18.4 5.6l-1.1 1.1M6.7 17.3l-1.1 1.1', sync: 'M19 8.5A7.5 7.5 0 0 0 5.3 9M5 15.5A7.5 7.5 0 0 0 18.7 15M19 4.5v4h-4M5 19.5v-4h4', drag: 'M6 9.5h12M6 14.5h12', back: 'M14.5 5L8 12l6.5 7',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p);
  return s;
}
const ibtn = (name, label, onclick, cls = '') => h('button', { type: 'button', className: 'icon ' + cls, title: label, 'aria-label': label, onclick }, icon(name));
const count = t => (t || '').replace(/\n/g, '').length;
const num = n => n.toLocaleString('ko-KR');
const when = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' }) : `${d.getFullYear() === n.getFullYear() ? '' : d.getFullYear() + '.'}${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const go = x => { location.hash = x; };
const tint = s => ({ '--c': COLORS[s?.color] || COLORS.쪽, '--on': LIGHT.includes(s?.color) ? '#1c1d21' : '#fff' });
function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }

// 어둡게/밝게. '기기 설정 따름'이면 지금 보이는 것의 반대로 바꾼다
const isDark = () => prefs.mode === 'dark' || prefs.mode === 'auto' && matchMedia('(prefers-color-scheme:dark)').matches;
const darkBtn = () => {
  const b = ibtn(isDark() ? 'sun' : 'moon', isDark() ? '밝은 화면으로' : '어두운 화면으로', () => { prefs.mode = isDark() ? 'light' : 'dark'; applyPrefs(); b.replaceWith(darkBtn()); });
  return b;
};
let toastTimer;
function toast(msg, label, act) {
  const t = document.getElementById('toast');
  t.replaceChildren(h('span', {}, msg), label ? btn(label, () => { t.hidden = true; act(); }) : '');
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), label ? 7000 : 3500);
}

function sheet(title, body, onclose) {
  const d = h('dialog', { 'aria-label': title },
    h('div', { className: 'sheet-in' },
      h('header', {}, h('h2', {}, title), btn('닫기', () => d.close(), 'text')),
      body));
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { if (d.contains(document.activeElement)) document.activeElement.blur(); onclose?.(); d.remove(); });
  document.body.append(d);
  d.showModal();
  return d;
}

function applyPrefs() {
  const r = document.documentElement;
  r.style.setProperty('--write', 'var(--ellipsis), ' + FONTS[prefs.font] + ', serif');
  r.style.setProperty('--size', prefs.size + 'px');
  r.style.setProperty('--line', prefs.line);
  r.style.setProperty('--width', prefs.width + 'px');
  N.theme(prefs.mode);
  prefs.mode === 'auto' ? delete r.dataset.mode : (r.dataset.mode = prefs.mode);
  D.ls.set('prefs', prefs);
}

/* 동기화 표시 */
function chipText() {
  if (PREVIEW) return '미리보기';
  const s = D.state().status;
  return { off: '드라이브 연결', expired: '드라이브 다시 연결', connecting: '로그인 중', syncing: '저장 중', ready: '저장됨', offline: '오프라인', error: '드라이브 저장 실패' }[s];
}
/* 동기화 단추. 누르면 받은함과 원고 문서까지 바로 확인한다 */
async function syncNow() {
  editor?.flush();
  const before = JSON.stringify(D.ls.get('inboxLog') || []);
  const ok = await D.syncNow();
  if (ok && D.inbox()?.text) {
    if (!auto()) return toast('받은함에 새 내용이 있습니다.', '열기', inboxSheet);
    clearTimeout(inTimer); typed = 0;
    await autoInbox();
  }
  if (JSON.stringify(D.ls.get('inboxLog') || []) === before && !D.inbox()?.text) toast(ok ? '최신 상태입니다.' : D.state().note || '지금은 맞출 수 없습니다. 인터넷 연결을 확인해 주세요.');
}
const chip = () => h('button', { type: 'button', id: 'chip', className: 'chip ' + D.state().status, title: '지금 동기화', onclick: () => {
  const s = D.state();
  if (s.status === 'expired') { editor?.flush(); D.connect(); }
  else if (/ready|error|offline/.test(s.status)) syncNow();
  else if (s.status === 'syncing') return;
  else if (N.isApp && s.status === 'off') D.connect();
  else envSheet();
} }, PREVIEW || D.state().status === 'off' ? '' : icon('sync'), h('span', {}, chipText()));
let lastNote = '';
D.onStatus(({ status, note }) => {
  if (N.isApp && note && note !== lastNote && status !== 'error') toast(note);
  lastNote = note;
  const c = document.getElementById('chip');
  if (c && c.className === 'chip ' + status) c.lastElementChild.textContent = chipText();
  else c?.replaceWith(chip());
  const made = D.takeCopies();
  if (made.length) toast('다른 기기에서도 같은 글을 고쳤어요. 그쪽 글은 사본으로 남겨 두었습니다.');
});
let syncTimer;
const soon = () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => { editor?.flush(); D.sync(); }, 4000); };

/* 글 출처와 전체 글자 수: 검색/책장 필터와 상관없이 저장된 모든 본문을 센다. */
const ORIGINS = [['ai', 'AI가 넣은 글'], ['manual', '직접 쓴 글'], ['unknown', '미분류']];
function originOptions(value) {
  return ORIGINS.map(([key, label]) => h('option', { value: key, selected: key === value }, label));
}
function writingSummary(refresh) {
  const n = S.writingStats();
  return [
    h('div', { className: 'origin-head' }, h('div', {}, h('small', {}, '전체 글자 수'), h('strong', {}, num(n.total), h('small', {}, '자'))), btn('출처 관리', () => originSheet(refresh), 'text')),
    h('div', { className: 'origin-counts' }, ORIGINS.map(([key, label]) => h('div', {}, h('small', {}, label), h('strong', {}, num(n[key]), h('small', {}, '자')))))
  ];
}
function originSheet(refresh) {
  const stories = S.list('story').filter(s => s.id !== 'guide' && s.root !== 'guide' && S.list('chapter', s.id).length);
  if (!stories.length) return toast('아직 분류할 글이 없습니다.');
  let id = stories[0].id, unknownOnly = false;
  const pick = h('select', { 'aria-label': '출처를 관리할 작품', onchange: e => { id = e.target.value; draw(); } }, stories.map(s => h('option', { value: s.id, selected: s.id === id }, V.titleOf(s))));
  const only = h('label', { className: 'check' }, h('input', { type: 'checkbox', onchange: e => { unknownOnly = e.target.checked; draw(); } }), '미분류만 보기');
  const out = h('div', { className: 'stack' });
  const apply = (chapters, origin) => {
    chapters.forEach(c => S.setOrigin(c.id, origin));
    soon(); refresh(); draw();
  };
  function draw() {
    const chapters = S.list('chapter', id), un = chapters.filter(c => S.originOf(c) === 'unknown');
    const shown = unknownOnly ? un : chapters;
    out.replaceChildren(
      un.length ? h('div', { className: 'origin-bulk' }, h('p', { className: 'hint' }, `미분류 ${num(un.length)}편 한꺼번에 분류`),
        h('div', { className: 'row' }, btn('AI가 넣은 글로', () => apply(un, 'ai')), btn('직접 쓴 글로', () => apply(un, 'manual')))) : '',
      shown.length ? h('div', { className: 'origin-list' }, shown.map(c => h('label', { className: 'origin-entry' },
        h('span', {}, c.title || '제목 없음', h('small', {}, num(count(c.text)) + '자')),
        h('select', { 'aria-label': (c.title || '제목 없음') + ' 출처', onchange: e => apply([c], e.target.value) }, originOptions(S.originOf(c)))))) : h('p', { className: 'hint' }, '해당하는 글이 없습니다.'));
  }
  draw();
  sheet('글 출처 관리', h('div', { className: 'stack' },
    h('p', { className: 'hint' }, '한 편씩 처음 넣은 출처로 집계합니다. 나중에 고친 글도 최초 출처에 포함되며, 직접 바꿀 수 있습니다. 예전 일반 글은 출처가 확인되지 않아 미분류로 둡니다.'),
    pick, only, out));
}

/* 첫 화면: 쌓아 둔 책. 많이 쓸수록 책이 두꺼워진다 */
function home() {
  const shelf = { kind: 'all', sort: 'new', ...D.ls.get('shelf') };
  const pick = p => { Object.assign(shelf, p); D.ls.set('shelf', shelf); draw(); };
  const find = h('input', { type: 'search', id: 'find', placeholder: '제목, 본문, 메모 찾기', 'aria-label': '찾을 말', hidden: true, oninput: draw });
  const out = h('div', { className: 'out' });
  const summary = h('section', { className: 'origin-summary', 'aria-label': '전체 글자 수' });
  function draw() {
    summary.replaceChildren(...writingSummary(draw));
    const q = find.value.trim();
    if (q) return out.replaceChildren(results(q));
    const met = new Set(), every = S.list('story').filter(s => !met.has(V.root(s)) && met.add(V.root(s))), many = every.length > 3, singles = every.filter(isSingle).length;
    const st = every.filter(s => !many || shelf.kind === 'all' || isSingle(s) === (shelf.kind === 'one'));
    if (many && shelf.sort === 'name') st.sort((a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true }));
    const tab = (k, t, n) => h('button', { type: 'button', 'aria-pressed': String(shelf.kind === k), onclick: () => pick({ kind: k }) }, t, h('small', {}, n));
    const plain = every.filter(canSingle);
    const last = S.list('chapter').filter(c => { const s = S.get(c.storyId); return s && !s.deleted && s.id !== 'guide'; }).sort((a, b) => b.updated - a.updated)[0];
    out.replaceChildren(last ? h('a', { className: 'resume', href: '#c-' + last.id, style: tint(S.get(last.storyId)) },
      h('small', {}, '이어 쓰기'), h('strong', {}, last.title || '제목 없음'), h('span', {}, last.text.trim().replace(/\s+/g, ' ').slice(-70).replace(/^\S*\s(?=.{20})/, '') || '빈 글')) : '',
    many ? h('div', { className: 'shelf' }, h('div', { role: 'group', 'aria-label': '작품 구분' }, tab('all', '전체', every.length), tab('long', '장편', every.length - singles), tab('one', '단편', singles)),
      btn(shelf.sort === 'new' ? '최근순' : '제목순', () => pick({ sort: shelf.sort === 'new' ? 'name' : 'new' }), 'text', { title: '정렬 바꾸기' })) : '',
    many && plain.length > 1 && shelf.kind !== 'one' ? h('button', { type: 'button', className: 'offer', onclick: () => makeSingles(plain) }, `글이 하나뿐인 작품 ${plain.length}개를 단편으로 바꾸기`) : '',
    st.length ? h('ul', { className: 'pile' }, st.map(s => {
      const ch = S.list('chapter', s.id);
      return h('li', {}, h('a', { href: storyLink(s), style: tint(s) }, h('strong', {}, s.title || '제목 없음'), h('small', {}, isSingle(s) ? '단편' : (V.family(s).length > 1 ? `버전 ${V.family(s).length}개, ` : '') + `${ch.length}편`)));
    })) : h('p', { className: 'empty' }, many ? '여기에 해당하는 작품이 없습니다.' : '새 작품을 만들어 보세요.'));
  }
  draw();
  app.replaceChildren(h('main', { className: 'page home' },
    h('header', { className: 'top' }, chip(), h('span', { className: 'sp' }), ibtn('find', '찾기', () => { find.hidden = !find.hidden; find.hidden ? (find.value = '', draw()) : find.focus(); }), ibtn('inbox', '받은함', inboxSheet, D.inbox()?.text ? 'new' : ''), darkBtn(), ibtn('bin', '휴지통', trashSheet), ibtn('gear', '환경', envSheet)),
    h('h1', {}, '여백'),
    N.isApp && updateBar(), summary, find, out,
    h('div', { className: 'row foot' }, btn('새 작품', () => storySheet(), 'main'))));
}
function results(q) {
  const hit = [], l = q.toLowerCase();
  for (const { doc: d } of S.all()) {
    if (d.deleted || !/^(chapter|card)$/.test(d.type)) continue;
    const s = V.ownerOf(d);
    if (!s || s.deleted) continue;
    for (const src of [d.title, d.text, ...(d.memos || []).map(m => m.text)]) {
      const i = (src || '').toLowerCase().indexOf(l);
      if (i < 0) continue;
      hit.push(h('li', {}, h('a', { href: d.type === 'chapter' ? '#c-' + d.id : '#k-' + s.id, style: tint(s) },
        h('strong', {}, d.title || '제목 없음'), h('span', {}, src.slice(Math.max(0, i - 20), i + 60)), h('small', {}, V.titleOf(s)))));
      break;
    }
  }
  return hit.length ? h('ul', { className: 'list' }, hit) : h('p', { className: 'empty' }, `'${q}'이(가) 들어간 글이 없습니다.`);
}

/* 단편: 글이 하나뿐인 작품. 누르면 바로 글이 열리고 제목도 하나로 쓴다 */
const isSingle = s => !!s?.single && S.list('chapter', s.id).length === 1 && V.family(s).length === 1;
const storyLink = s => isSingle(s) ? '#c-' + S.list('chapter', s.id)[0].id : '#s-' + s.id;
// 작품과 글의 제목이 같거나 한쪽이 비었을 때만 한꺼번에 바꾼다. 제목이 다르면 연작일 수 있다
const canSingle = s => {
  if (s.id === 'guide' || s.single || V.family(s).length > 1) return false;
  const c = S.list('chapter', s.id), x = t => t.replace(/\s/g, '');
  return c.length === 1 && (!s.title || !c[0].title || x(s.title) === x(c[0].title));
};
function makeSingles(list) {
  const was = list.map(s => [s, S.list('chapter', s.id)[0]]);
  for (const [s, c] of was) {
    const t = s.title || c.title;
    S.put({ ...s, single: true, title: t }, 'local', true);
    if (c.title !== t) S.put({ ...c, title: t }, 'local', true);
  }
  soon(); route();
  toast(`${was.length}개를 단편으로 바꿨습니다.`, '되돌리기', () => {
    for (const [s, c] of was) { S.put({ ...S.get(s.id), single: false, title: s.title }, 'local', true); S.put({ ...S.get(c.id), title: c.title }, 'local', true); }
    soon(); route();
  });
}
const setSingle = (s, on) => {
  const c = S.list('chapter', s.id)[0], t = s.title || c.title;
  S.put({ ...S.get(s.id), single: on, ...(on ? { title: t } : {}) });
  if (on && c.title !== t) S.put({ ...c, title: t }, 'local', true);
  soon();
  const to = on ? 'c-' + c.id : 's-' + s.id;
  location.hash.slice(1) === to ? route() : go(to);
  if (on && c.title && c.title !== t) toast(`글 제목 '${c.title}'이(가) 작품 제목으로 바뀌었습니다.`, '되돌리기', () => { S.put({ ...S.get(s.id), single: false }); S.put({ ...S.get(c.id), title: c.title }, 'local', true); soon(); go('s-' + s.id); });
};
const storyMenu = (s, ch) => {
  const alone = V.family(s).length === 1;
  const m = sheet(V.titleOf(s), h('div', { className: 'stack' }, btn('제목과 색 바꾸기', () => { m.close(); storySheet(s); }),
    btn('새 버전으로 다시 쓰기', () => { m.close(); newVersionSheet(s); }), !alone && btn('다른 버전 보기', () => { m.close(); versionList(s); }),
    ch.length > 1 && btn('제목순으로 정렬', () => { m.close(); sortByTitle(s.id); }),
    isSingle(s) ? btn('여러 편으로 바꾸기', () => { m.close(); setSingle(s, false); }) : alone && ch.length === 1 && btn('단편으로 바꾸기', () => { m.close(); setSingle(s, true); }),
    btn('붙여넣어 가져오기', () => { m.close(); importSheet(s.id, isSingle(s) ? 'card' : 'chapter'); }), !isSingle(s) && btn('텍스트 파일 가져오기', () => { m.close(); filesToStory(s.id); }), btn('내보내기', () => { m.close(); exportSheet(s); }), btn(alone ? '휴지통으로' : '이 버전을 휴지통으로', () => { m.close(); drop(s, ''); }, 'warn')));
};

/* 글 버전: 같은 작품을 1화부터 다시 쓸 때 */
const radios = (legend, name, opts, f) => h('fieldset', { className: 'seg wide' }, h('legend', {}, legend), opts.map(([t, v], i) =>
  h('label', {}, h('input', { type: 'radio', name, checked: !i, onchange: () => f(v) }), h('span', {}, t))));
function nameSheet(title, value, button, f, more = []) {
  const name = h('input', { id: 'nm', value, placeholder: '이름', 'aria-label': '이름', maxLength: 30 });
  const d = sheet(title, h('form', { onsubmit: e => { e.preventDefault(); const v = name.value.trim().replace(/[()#*:]/g, ''); if (!v) return name.focus(); if (f(v) !== false) d.close(); } }, name, more, h('button', { className: 'main' }, button)));
  name.focus(); name.select();
}
function newVersionSheet(s) {
  const o = { copyText: false, copySet: false };
  nameSheet('새 버전으로 다시 쓰기', `버전 ${V.family(s).length + 1}`, '만들기', ver => {
    if (V.family(s).some(x => V.verName(x) === ver)) { toast('같은 이름의 버전이 있습니다.'); return false; }
    editor?.flush();
    const id = V.newVersion(S.get(s.id), ver, o);
    soon(); go('s-' + id);
  }, [radios('글', 'vt', [['1화부터 새로', false], ['지금 글 복사', true]], v => (o.copyText = v)), radios('설정', 'vs', [['함께 쓰기', false], ['복사해서 따로', true]], v => (o.copySet = v)),
    h('p', { className: 'hint' }, '지금 버전은 그대로 남습니다. 설정을 함께 쓰면 어느 버전에서 고쳐도 같이 바뀝니다.')]);
}
const pickRow = (name, note, on, f) => h('li', {}, h('button', { type: 'button', 'aria-current': on && 'true', onclick: f }, h('span', {}, name), h('small', {}, on ? '사용 중, ' + note : note)));
function versionList(s) {
  const d = sheet('글 버전', h('div', { className: 'stack' }, h('ul', { className: 'vers' }, V.family(s).map(x => pickRow(V.verName(x), `${S.list('chapter', x.id).length}편`, x.id === s.id, () => { d.close(); go('s-' + x.id); }))),
    btn('새 버전으로 다시 쓰기', () => { d.close(); newVersionSheet(s); }),
    btn('지금 버전 이름 바꾸기', () => { d.close(); nameSheet('버전 이름', V.verName(s), '저장', ver => {
      if (V.family(s).some(x => x.id !== s.id && V.verName(x) === ver)) { toast('같은 이름의 버전이 있습니다.'); return false; }
      S.put({ ...S.get(s.id), ver }); soon(); route();
    }); })));
}
/* 설정 버전: 글 버전마다 어느 설정을 쓸지 고른다 */
function setList(s) {
  const cur = V.cardsOf(s), all = V.sets(s), now = all.find(x => x.id === cur);
  const use = id => { S.put({ ...S.get(s.id), cards: id }); soon(); route(); };
  const make = copy => { d.close(); nameSheet('새 설정 버전', `설정 ${all.length + 1}`, '만들기', name => {
    if (all.some(x => x.title === name)) { toast('같은 이름의 설정이 있습니다.'); return false; }
    use(V.newSet(S.get(s.id), name, copy));
  }); };
  const d = sheet('설정 버전', h('div', { className: 'stack' }, h('ul', { className: 'vers' }, all.map(x => pickRow(x.title, `항목 ${S.list('card', x.id).length}개`, x.id === cur, () => { d.close(); use(x.id); }))),
    V.family(s).length > 1 && h('p', { className: 'hint' }, `여기서 고르면 '${V.verName(s)}'에서만 바뀝니다.`),
    btn('지금 설정을 복사해 새 버전', () => make(true)), btn('빈 설정으로 새 버전', () => make(false)),
    now && !now.first && btn('이름 바꾸기', () => { d.close(); nameSheet('설정 버전 이름', now.title, '저장', title => { S.put({ ...S.get(now.id), title }); soon(); route(); }); }),
    now && !now.first && btn('이 설정 버전을 휴지통으로', () => {
      const others = V.usersOf(cur).filter(x => x.id !== s.id);
      if (others.length) return toast(`'${V.verName(others[0])}'에서도 쓰고 있어 지울 수 없습니다.`);
      d.close();
      S.put({ ...S.get(s.id), cards: V.root(s) }); S.put({ ...S.get(cur), deleted: true }); soon(); route();
      toast(`'${now.title}'을(를) 휴지통으로 옮겼습니다.`, '되돌리기', () => { S.put({ ...S.get(cur), deleted: false }); use(cur); });
    }, 'warn')));
}
function storySheet(s) {
  const title = h('input', { id: 'st-title', value: s?.title || '', placeholder: '작품 제목', 'aria-label': '작품 제목' });
  let color = s?.color || Object.keys(COLORS)[S.list('story').length % 8];
  let single = false;
  const kind = !s && h('fieldset', { className: 'seg' }, h('legend', {}, '분량'), [['여러 편', false], ['단편 한 편', true]].map(([t, v]) =>
    h('label', {}, h('input', { type: 'radio', name: 'kind', checked: v === single, onchange: () => (single = v) }), h('span', {}, t))));
  const form = h('form', { onsubmit: e => {
    e.preventDefault();
    const doc = S.put({ id: S.uid(), type: 'story', created: Date.now(), touched: Date.now(), ...s, title: title.value.trim(), color, ...(s ? {} : { single }) });
    const c = isSingle(doc) ? S.list('chapter', doc.id)[0] : !s && single && S.put({ id: S.uid(), type: 'chapter', storyId: doc.id, title: doc.title, text: '', memos: [], origin: 'manual', created: Date.now(), order: 1 });
    if (s && c && c.title !== doc.title) S.put({ ...c, title: doc.title }, 'local', true);
    if (s) V.family(doc).forEach(x => x.id !== doc.id && (x.title !== doc.title || x.color !== color) && S.put({ ...x, title: doc.title, color }));
    d.close(); soon();
    s ? route() : go(c ? 'c-' + c.id : 's-' + doc.id);
  } }, title, kind || '',
    h('fieldset', { className: 'colors' }, h('legend', {}, '메모와 표시 색'), Object.entries(COLORS).map(([k, v]) =>
      h('label', { style: { '--c': v } }, h('input', { type: 'radio', name: 'color', checked: k === color, onchange: () => (color = k) }), h('i'), k))),
    h('button', { className: 'main' }, s ? '저장' : '작품 만들기'));
  const d = sheet(s ? '작품 정보' : '새 작품', form);
  title.focus();
}

/* 글 목록을 보는 방향. 처음에는 마지막 화가 위. 글의 실제 순서(원고 문서, 내보내기)는 바뀌지 않는다 */
const newestFirst = () => D.ls.get('chapterView') !== 'old';
const shown = list => newestFirst() ? [...list].reverse() : list;

/* 작품 화면 */
function story(id, tab) {
  const s = S.get(id);
  if (!s || s.deleted) return go('');
  const ch = S.list('chapter', id);
  if (tab !== 'k' && isSingle(s)) return go('c-' + ch[0].id);
  const body = tab === 'k' ? cards(V.cardsOf(s)) : ch.length
    ? h('ol', { className: 'chaps' }, shown(ch).map(c => h('li', { className: 'chap', 'data-id': c.id },
        ch.length > 1 && grip(c),
        h('a', { href: '#c-' + c.id }, h('strong', {}, c.title || '제목 없음'), h('small', {}, when(c.updated))),
        ibtn('more', `${c.title || '제목 없음'} 관리`, () => { const now = shown(S.list('chapter', id)); chapSheet(S.get(c.id), now, now.findIndex(x => x.id === c.id)); }))))
    : h('div', { className: 'empty' }, h('p', {}, '첫 글을 써 보세요.'), btn('텍스트 파일 가져오기', () => filesToStory(id), 'text'));
  app.replaceChildren(h('main', { className: 'page', style: tint(s) },
    h('div', { className: 'cover' },
      h('div', { className: 'row' }, h('a', { href: '#', className: 'back' }, icon('back'), '책장'), h('span', { className: 'sp' }), chip(), ibtn('more', '작품 관리', () => storyMenu(s, ch))),
      h('h1', {}, s.title || '제목 없음'),
      V.family(s).length > 1 && h('button', { type: 'button', className: 'ver', title: '글 버전 바꾸기', onclick: () => versionList(s) }, V.verName(s), icon('down')),
      h('p', {}, `${ch.length}편, ${num(ch.reduce((a, c) => a + count(c.text), 0))}자`)),
    h('nav', { className: 'tabs' },
      h('a', { href: '#s-' + id, 'aria-current': tab !== 'k' && 'page' }, '글'),
      h('a', { href: '#k-' + id, 'aria-current': tab === 'k' && 'page' }, '설정')),
    tab !== 'k' && ch.length > 1 && h('div', { className: 'view' }, btn(newestFirst() ? '마지막 화부터' : '첫 화부터', () => { D.ls.set('chapterView', newestFirst() ? 'old' : 'new'); route(); }, 'text', { title: '보는 순서 뒤집기' })),
    tab === 'k' && h('div', { className: 'view' }, h('button', { type: 'button', className: 'text ver', title: '설정 버전 바꾸기', onclick: () => setList(s) }, V.sets(s).length > 1 ? V.setName(s) : '설정 버전', icon('down'))),
    body,
    tab !== 'k' && h('div', { className: 'row foot' }, btn('새 글', () => {
      const c = S.put({ id: S.uid(), type: 'chapter', storyId: id, title: '', text: '', memos: [], origin: 'manual', created: Date.now(), order: (ch.at(-1)?.order || 0) + 1 });
      go('c-' + c.id);
    }, 'main')),
    tab === 'k' && h('div', { className: 'row foot' }, btn('붙여넣어 가져오기', () => importSheet(id, 'card'), 'main'))));
}
/* 텍스트 파일: 작품에서는 파일마다 새 글로, 글 안에서는 본문에 넣는다 */
async function readFiles(multiple) {
  const r = await F.pick(multiple);
  if (!r) return [];
  if (r.bad.length) toast(`'${r.bad[0]}'${r.bad.length > 1 ? ` 등 ${r.bad.length}개` : ''}은(는) 텍스트 파일이 아니라서 읽지 못했습니다. txt로 저장해서 넣어 주세요.`);
  const good = r.good.filter(f => f.text);
  if (r.good.length && !good.length) toast('파일에 내용이 없습니다.');
  return good;
}
const filesToStory = async id => { const f = await readFiles(true); if (f.length) importSheet(id, 'chapter', '', null, f); };
/* ChatGPT 같은 곳에서 정리한 내용을 나눠 담는다 */
function importSheet(storyId, type, given = '', after, files) {
  let items = [], picked = false, cut = true, origin = 'unknown';
  const source = h('label', { className: 'import-origin' }, '글 출처', h('select', { 'aria-label': '가져올 글 출처', onchange: e => { origin = e.target.value; } }, originOptions(origin)));
  const src = h('textarea', { id: 'imp-src', rows: 6, value: given, placeholder: '정리한 내용을 여기에 붙여 넣으세요', 'aria-label': '가져올 내용', oninput: read });
  const out = h('div', { className: 'imports' }), done = h('div', { className: 'row foot' });
  const tabs = h('fieldset', { className: 'seg' }, h('legend', {}, '넣을 곳'), [['card', '설정'], ['chapter', '글']].map(([v, t]) =>
    h('label', {}, h('input', { type: 'radio', name: 'imp', value: v, checked: v === type, onchange: () => { type = v; picked = true; read(); } }), h('span', {}, t))));
  const home = () => type === 'card' ? V.cardsOf(S.get(storyId)) : storyId;
  const same = it => type === 'card' && S.list('card', home()).find(c => c.kind === it.kind && c.title.trim() && c.title.trim() === it.title.trim());
  function read() {
    if (!picked && given && src.value) { type = looksLikeSettings(src.value) ? 'card' : 'chapter'; tabs.querySelector(`[value=${type}]`).checked = true; }
    items = files ? files.flatMap(f => cut && F.split(f.text) || [f]).map(x => ({ ...x, on: !x.skip })) : src.value.trim() ? (type === 'card' ? toCards : toChapters)(src.value).map(x => ({ ...x, on: true })) : [];
    source.hidden = type !== 'chapter';
    out.replaceChildren(...items.map(row));
    total();
  }
  function row(it, i) {
    const note = h('small', {});
    const mark = () => { note.textContent = same(it) ? '같은 이름의 카드가 있어 그 뒤에 덧붙입니다' : ''; };
    const el = h('div', { className: it.on ? 'imp' : 'imp off' },
      h('div', { className: 'row' },
        h('input', { type: 'checkbox', checked: it.on, id: 'imp-on-' + i, 'aria-label': (it.title || '제목 없음') + ' 가져오기', onchange: e => { it.on = e.target.checked; el.classList.toggle('off', !it.on); total(); } }),
        h('input', { value: it.title, id: 'imp-t-' + i, placeholder: type === 'card' ? '이름' : '제목', 'aria-label': '제목', oninput: e => { it.title = e.target.value; mark(); } }),
        type === 'card' && h('select', { id: 'imp-k-' + i, 'aria-label': '종류', onchange: e => { it.kind = e.target.value; mark(); } }, Object.keys(KINDS).map(k => h('option', { value: k, selected: k === it.kind }, k)))),
      h('p', {}, it.text.length > 140 ? it.text.slice(0, 140) + '…' : it.text || '내용 없음'), note);
    mark();
    return el;
  }
  function total() {
    const n = items.filter(x => x.on).length;
    done.replaceChildren(btn(n ? `${type === 'card' ? '설정' : '글'} ${n}개 넣기` : '넣기', put, 'main', { disabled: !n }));
  }
  function put() {
    const undo = [];
    let order = (S.list(type, home()).at(-1)?.order || 0) + 1;
    for (const it of items.filter(x => x.on)) {
      const old = same(it);
      if (old) { undo.push(old); S.put({ ...old, text: (old.text.trimEnd() + '\n\n' + it.text).trim() }); continue; }
      const doc = { id: S.uid(), type, storyId: home(), title: it.title.trim(), text: it.text, created: Date.now(), order: order++, ...(type === 'card' ? { kind: it.kind } : { memos: [], origin }) };
      S.put(doc);
      undo.push({ ...doc, deleted: true });
    }
    d.close(); soon(); after?.();
    const to = (type === 'card' ? 'k-' : 's-') + storyId;
    location.hash.slice(1) === to ? route() : go(to);
    toast(`${type === 'card' ? '설정' : '글'} ${undo.length}개를 넣었습니다.`, '되돌리기', () => { undo.forEach(x => S.put(x)); soon(); route(); });
  }
  const cutter = files?.some(f => F.split(f.text)) && h('label', { className: 'check' }, h('input', { type: 'checkbox', id: 'imp-cut', checked: true, onchange: e => { cut = e.target.checked; read(); } }), "'1화', '2장' 같은 제목 줄에서 나누기");
  const d = sheet(files ? '텍스트 파일 가져오기' : '붙여넣어 가져오기', h('div', { className: 'stack' }, files ? cutter || '' : [src, tabs], source, out, done));
  read();
  if (!given && !files) src.focus();
}
// 다른 앱의 [공유]로 받은 글: 어느 작품에 넣을지 고른다
function sharedSheet(text, after) {
  const stories = S.list('story').sort((a, b) => (b.title && text.includes(b.title) ? 1 : 0) - (a.title && text.includes(a.title) ? 1 : 0));
  const d = sheet('어느 작품에 넣을까요?', h('div', { className: 'stack' },
    stories.map(s => btn(V.titleOf(s), () => { d.close(); importSheet(s.id, 'chapter', text, after); })),
    btn('새 작품', () => {
      const s = S.put({ id: S.uid(), type: 'story', title: '새 작품', color: Object.keys(COLORS)[S.list('story').length % 8], created: Date.now(), touched: Date.now() });
      d.close(); importSheet(s.id, 'chapter', text, after);
    }, 'main')));
}
/* 받은함: ChatGPT가 구글 문서에 써넣은 내용을 확인하고 담는다 */
const takeInbox = () => {
  const { text } = D.inbox();
  clearTimeout(inTimer);
  const blocks = I.parse(text);
  if (blocks.some(x => x.type === '순서') || blocks.some(x => x.type) && !I.pickStory(text).ask) {
    const r = I.apply(text);
    if (r.error) return toast(r.error);
    D.ls.set('inboxDone', D.inbox().id + D.inbox().time);
    D.ls.set('inboxLog', [...r.log.map(t => ({ t, at: Date.now() })), ...(D.ls.get('inboxLog') || [])].slice(0, 30));
    toast(`받은함에서 ${r.log.length}건을 넣었습니다.`);
    D.clearInbox(text).catch(() => {});
    return soon();
  }
  sharedSheet(text, () => D.clearInbox(text).then(ok => ok || toast('받은함에 새 내용이 더 있어 비우지 않았습니다.'), () => toast('받은함을 비우지 못했습니다. 문서에서 직접 지워 주세요.')));
};
const auto = () => D.ls.get('auto') !== false;
D.onInbox(() => auto() ? soonInbox() : document.querySelector('dialog') || toast('받은함에 새 내용이 있습니다.', '열기', inboxSheet));
/* 자동으로 넣기: AI가 다 쓸 때까지 기다렸다가(10초 동안 안 바뀌면) 넣는다. 한창 쓰는 중이면 손을 멈출 때까지 미룬다 */
let inTimer, typed = 0;
const note = log => D.ls.set('inboxLog', [...log.map(t => ({ t, at: Date.now() })), ...(D.ls.get('inboxLog') || [])].slice(0, 30));
/* 원고 문서에서 AI가 바로 고친 글 */
D.hooks.typing = () => Date.now() - typed < 8000;
D.hooks.before = () => editor?.flush();
D.hooks.merged = log => { note(log); toast(log.length === 1 ? log[0] : `원고 문서에서 고친 ${log.length}건을 반영했습니다.`, '보기', inboxSheet); };
D.hooks.broken = s => { note([`'${I.titleOf(s)} 원고'에서 고친 내용을 글 목록 끝에 따로 둠`]); toast(`'${I.titleOf(s)} 원고'의 제목 줄이 바뀌어 자동으로 옮기지 못했습니다. 고친 내용은 글 목록 끝에 따로 두었습니다.`); };
document.addEventListener('input', () => (typed = Date.now()), true);
function soonInbox() { clearTimeout(inTimer); inTimer = setTimeout(autoInbox, 10000); }
async function autoInbox() {
  const before = D.inbox();
  if (!before?.text || !auto()) return;
  await D.settle();
  const b = D.inbox();
  if (!b?.text || D.state().status !== 'ready') return b?.text && soonInbox();
  if (b.time !== before.time || Date.now() - typed < 8000) return soonInbox();
  const mark = b.id + b.time;
  if (D.ls.get('inboxDone') !== mark) {
    editor?.flush();
    const r = I.apply(b.text);
    if (r.error) { if (!document.querySelector('dialog')) toast(r.error, '열기', inboxSheet); return; }
    D.copyNow();
    if (r.ask) { if (!document.querySelector('dialog')) toast('받은함의 내용을 어느 작품에 넣을지 골라 주세요.', '열기', inboxSheet); return; }
    D.ls.set('inboxDone', mark);
    if (r.log.length) {
      D.ls.set('inboxLog', [...r.log.map(t => ({ t, at: Date.now() })), ...(D.ls.get('inboxLog') || [])].slice(0, 30));
      toast(`받은함에서 ${r.log.length}건을 넣었습니다.`, '보기', inboxSheet);
    }
  }
  await D.clearInbox(b.text).catch(() => false);
  soon();
}
async function inboxSheet() {
  if (PREVIEW || D.state().status === 'off') return toast('구글드라이브를 먼저 연결해 주세요.');
  editor?.flush();
  const body = h('div', { className: 'stack' }, h('p', { className: 'hint' }, '확인하는 중입니다.'));
  sheet('받은함', body);
  await D.settle();
  const b = D.inbox(), bad = D.state().status !== 'ready';
  if (bad) return body.replaceChildren(h('p', { className: 'hint' }, '드라이브에 연결하지 못했습니다. 연결 상태를 확인하고 다시 열어 주세요.'));
  if (!b) return body.replaceChildren(h('p', {}, `구글드라이브에 '${D.INBOX}' 문서를 만듭니다. ChatGPT가 이 문서에 써넣은 내용을 여기로 가져올 수 있습니다.`),
    btn('받은함 만들기', async e => {
      e.target.disabled = true;
      try { await D.makeInbox(); body.closest('dialog')?.close(); inboxSheet(); } catch { e.target.disabled = false; toast('받은함을 만들지 못했습니다. 다시 시도해 주세요.'); }
    }, 'main'));
  const url = `https://docs.google.com/document/d/${b.id}/edit`;
  const names = S.list('story').filter(x => x.id !== 'guide').slice(0, 3).map(x => `'${I.titleOf(x)} 원고'`).join(', ') || "'첫 작품 원고'";
  const ask = `내 글쓰기 앱 '여백'은 구글드라이브의 '여백' 폴더와 이어져 있어. 작품마다 '작품 이름 + 원고'라는 구글 문서가 있으니(예: ${names}) 내 글과 설정은 거기서 읽어. 긴 작품은 '원고 1', '원고 2'처럼 나뉘고 괄호 안에 어느 글부터 어느 글까지 들었는지 적혀 있으니, 필요한 글이 든 문서만 열어. 있는 글이나 설정을 고치라고 하면 그 원고 문서에서 해당 문장만 바로 고쳐. 앱에 자동으로 반영돼. #으로 시작하는 제목 줄은 건드리지 말고, 시키지 않은 문장은 고치지 마. 새 글이나 새 작품, 단편을 넣으라고 할 때만 '${D.INBOX}' 문서를 열어 맨 위 안내의 형식대로, 있던 내용은 지우지 말고 맨 끝에 덧붙여. json 파일은 앱이 쓰는 거니 건드리지 마.`;
  const log = D.ls.get('inboxLog') || [];
  body.replaceChildren(...[
    b.text ? h('p', { className: 'got' }, b.text.length > 300 ? b.text.slice(0, 300) + '…' : b.text) : h('p', { className: 'hint' }, '새로 들어온 내용이 없습니다.'),
    h('label', { className: 'check' }, h('input', { type: 'checkbox', id: 'auto', checked: auto(), onchange: e => { D.ls.set('auto', e.target.checked); if (e.target.checked && b.text) soonInbox(); } }), '들어온 내용을 자동으로 넣기'),
    b.text && auto() && h('p', { className: 'hint' }, '10초쯤 뒤 자동으로 넣습니다. 바로 넣으려면 아래를 누르세요.'),
    btn('지금 확인', () => { body.closest('dialog').close(); toast('받은함과 원고 문서를 확인하는 중입니다.'); syncNow(); }),
    b.text && btn('가져오기', () => { body.closest('dialog').close(); takeInbox(); }, 'main'),
    log.length && h('h3', {}, '최근에 넣은 내용'), log.length && h('ul', { className: 'log' }, log.slice(0, 8).map(x => h('li', {}, `${x.t}, ${new Date(x.at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}`))),
    log.length && h('p', { className: 'hint' }, '고치기 전 글은 그 글의 ⋯에서 이전 글 보기로 되돌릴 수 있습니다.'),
    h('h3', {}, 'AI에게 알려 줄 내용'), h('p', { className: 'hint' }, 'ChatGPT의 맞춤 설정이나 프로젝트 지침에 한 번만 붙여 두세요.'), h('p', {}, ask), btn('문장 복사', () => copy(ask)),
    h('a', { href: url, target: '_blank', rel: 'noopener', className: 'link', onclick: e => { if (N.kind === 'android') { e.preventDefault(); N.openUrl(url); } } }, '받은함 문서 열기')].filter(Boolean));
}
async function takeShared() {
  const text = await N.takeShared();
  if (!text) return;
  editor?.flush();
  document.querySelectorAll('dialog').forEach(x => x.close());
  sharedSheet(text);
}
function drop(doc, to) {
  S.put({ ...doc, deleted: true });
  soon();
  to != null && go(to);
  if (to == null || location.hash.slice(1) === to) route();
  toast(`'${doc.type === 'story' ? V.titleOf(doc) : doc.title || '제목 없음'}'을(를) 휴지통으로 옮겼습니다.`, '되돌리기', () => { S.put({ ...S.get(doc.id), deleted: false }); soon(); route(); });
}
/* 글 순서 바꾸기: 손잡이를 끌거나, 손잡이에서 위아래 화살표 키를 누른다 */
let dragging = false;
// 옮긴 글만 앞뒤 글 사이의 순서값을 받는다(다른 글까지 다시 저장하지 않으려고)
function reorder(ol, id) {
  const ids = [...ol.children].map(x => x.dataset.id), i = ids.indexOf(id), a = S.get(ids[i - 1])?.order, b = S.get(ids[i + 1])?.order;
  const step = newestFirst() ? -1 : 1, order = a == null ? b - step : b == null ? a + step : (a + b) / 2;
  if (order === a || order === b) (newestFirst() ? [...ids].reverse() : ids).forEach((x, n) => S.put({ ...S.get(x), order: n + 1 }, 'local', true));
  else if (order !== S.get(id).order) S.put({ ...S.get(id), order }, 'local', true);
  soon();
}
function sortByTitle(storyId) {
  const was = S.list('chapter', storyId), now = [...was].sort((a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true }));
  if (now.every((c, i) => c.id === was[i].id)) return toast('이미 제목순입니다.');
  const set = list => { list.forEach(([id, order]) => { const c = S.get(id); if (c.order !== order) S.put({ ...c, order }, 'local', true); }); soon(); route(); };
  set(now.map((c, i) => [c.id, i + 1]));
  toast('제목순으로 정렬했습니다.', '되돌리기', () => set(was.map(c => [c.id, c.order])));
}
function grip(c) {
  const name = c.title || '제목 없음', g = ibtn('drag', '끌어서 순서 바꾸기', null, 'grip');
  g.setAttribute('aria-label', `${name} 순서 바꾸기, 위아래 화살표 키로도 옮길 수 있습니다`);
  g.addEventListener('keydown', e => {
    const li = g.closest('li'), up = e.key === 'ArrowUp', to = up ? li.previousElementSibling : e.key === 'ArrowDown' && li.nextElementSibling;
    if (!/^Arrow(Up|Down)$/.test(e.key)) return;
    e.preventDefault();
    if (!to) return;
    up ? to.before(li) : to.after(li);
    reorder(li.parentElement, c.id);
    g.focus();
  });
  g.addEventListener('pointerdown', e => {
    if (e.button || dragging) return;
    e.preventDefault();
    const li = g.closest('li'), ol = li.parentElement, was = [...ol.children].indexOf(li);
    let y = e.clientY, from = y + scrollY, raf;
    dragging = true;
    g.setPointerCapture(e.pointerId);
    li.classList.add('lift');
    // 끄는 줄은 그대로 두고 옆줄을 옮긴다(줄을 옮기면 손가락을 놓친다)
    const place = () => {
      let d = y + scrollY - from;
      for (let n; (n = li.nextElementSibling) && d > n.offsetHeight / 2;) { li.before(n); from += n.offsetHeight; d -= n.offsetHeight; }
      for (let n; (n = li.previousElementSibling) && -d > n.offsetHeight / 2;) { li.after(n); from -= n.offsetHeight; d += n.offsetHeight; }
      li.style.transform = `translateY(${d}px)`;
    };
    const roll = () => {                                              // 화면 끝에 가져가면 목록이 따라 움직인다
      const v = y < 90 ? y - 90 : y > innerHeight - 110 ? y - innerHeight + 110 : 0;
      if (v) { scrollBy(0, v / 7); place(); }
      raf = requestAnimationFrame(roll);
    };
    raf = requestAnimationFrame(roll);
    const move = ev => { y = ev.clientY; place(); };
    const end = () => {
      cancelAnimationFrame(raf);
      ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'].forEach((t, i) => g.removeEventListener(t, i ? end : move));
      li.classList.remove('lift');
      li.style.transform = '';
      dragging = false;
      if ([...ol.children].indexOf(li) !== was) reorder(ol, c.id);
    };
    ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'].forEach((t, i) => g.addEventListener(t, i ? end : move));
  });
  return g;
}
function chapSheet(c, ch, i) {
  const swap = j => { const o = ch[j]; S.put({ ...c, order: o.order }, 'local', true); S.put({ ...o, order: c.order }, 'local', true); soon(); d.close(); route(); };
  const d = sheet(c.title || '제목 없음', h('div', { className: 'stack' },
    h('p', { className: 'hint' }, `${num(count(c.text))}자${c.memos.length ? `, 메모 ${c.memos.length}개` : ''}`),
    i > 0 && btn('위로 옮기기', () => swap(i - 1)), i < ch.length - 1 && btn('아래로 옮기기', () => swap(i + 1)),
    btn('이전 글 보기', () => { d.close(); history(c.id); }),
    btn('본문 복사', () => copy(c.text)),
    !PREVIEW && btn('TXT로 저장', () => save(`${c.title || '제목 없음'}.txt`, c.text)),
    btn('휴지통으로', () => { d.close(); drop(c); }, 'warn')));
}
function exportSheet(s) {
  editor?.flush();
  let what = 'text';
  const out = () => B.storyText(S.get(s.id), what), name = () => `${V.titleOf(s)}${{ text: '', cards: ' (글과 설정)', memos: ' (메모까지)' }[what]}.txt`;
  sheet('내보내기', h('div', { className: 'stack' }, radios('담을 것', 'ex', [['글만', 'text'], ['글과 설정', 'cards'], ['메모까지', 'memos']], v => (what = v)),
    N.kind === 'android' && btn('파일로 보내기', () => send(name(), out()), 'main'),
    !PREVIEW && btn('TXT 파일로 저장', () => save(name(), out()), N.kind === 'android' ? '' : 'main'), btn('전체 복사', () => copy(out())),
    h('p', { className: 'hint' }, '이 버전의 글을 파일 하나에 담습니다. 사람에게 보내거나 AI 대화창에 첨부할 수 있습니다.')));
}
const copy = t => navigator.clipboard.writeText(t).then(() => toast('복사했습니다.'), () => toast('복사하지 못했습니다. 본문에서 직접 선택해 복사해 주세요.'));
// text는 글이나 Blob. 윈도우 메모장에서도 한글과 줄이 바르게 보이게 한다
const blobOf = t => t instanceof Blob ? t : new Blob(['\ufeff' + t.replace(/\r?\n/g, '\r\n')], { type: 'text/plain;charset=utf-8' });
function save(name, text) {
  name = B.fileName(name);
  if (N.kind === 'android') return N.putFile('saveFile', name, blobOf(text)).then(r => r.saved && toast('저장했습니다.'), () => toast('저장하지 못했습니다.'));
  const a = h('a', { href: URL.createObjectURL(blobOf(text)), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const send = (name, text) => N.putFile('shareFile', B.fileName(name), blobOf(text)).catch(() => toast('보내기 창을 열지 못했습니다.'));

/* 이전 글: 지금 글과 다른 문단을 칠해 보여 주고 되돌린다 */
function history(ref, after) {
  editor?.flush();
  const now = S.get(ref), list = versions(ref), stamp = t => new Date(t).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const d = sheet('이전 글', list.length ? h('ul', { className: 'vers' }, list.map(v => h('li', {}, h('button', { type: 'button', onclick: () => { d.close(); look(v); } },
    h('span', {}, stamp(v.at)), h('small', {}, `${v.why}, ${num(count(v.text))}자`))))) : h('p', { className: 'hint' }, '아직 없습니다. 하루에 처음 고칠 때, 그리고 AI가 고치기 전에 자동으로 남습니다.'));
  function look(v) {
    const cur = new Set(now.text.split('\n').map(x => x.trim()));
    let diff = 0;
    const body = h('div', { className: 'old' }, v.text.split('\n').map(l => { const same = cur.has(l.trim()); same || diff++; return h('p', {}, same ? l || '\u200b' : h('mark', {}, l)); }));
    const s = sheet(stamp(v.at), h('div', { className: 'stack' }, h('p', { className: 'hint' }, diff ? '칠해진 문단이 지금 글과 다릅니다.' : v.text === now.text ? '지금 글과 같습니다.' : '지금 글에는 이 뒤에 더 쓴 내용이 있습니다.'), body,
      btn('이 글로 되돌리기', () => {
        s.close();
        const c = S.get(ref);
        snapshot({ ...c, updated: Date.now() }, '되돌리기 전');
        S.put({ ...c, text: v.text, ...(c.memos ? { memos: moveMemos(c.memos, c.text, v.text, v.text.length).map(m => { const o = m.start == null && v.memos?.find(x => x.id === m.id && x.start != null); return o ? { ...m, start: o.start, end: o.end, quote: o.quote } : m; }) } : {}) }, 'inbox', false, false);
        soon(); after?.();
        toast('되돌렸습니다. 되돌리기 전 글도 이전 글에 있습니다.');
      }, 'main', { disabled: v.text === now.text }), btn('이 글 복사', () => copy(v.text))));
  }
}
/* 설정 카드: 작품 화면과 글쓰기 화면에서 같이 쓴다 */
function cards(storyId) {
  const box = h('div', { className: 'cards' });
  function draw(openId) {
    const list = S.list('card', storyId);
    box.replaceChildren(...Object.keys(KINDS).map(kind => {
      const own = list.filter(c => c.kind === kind);
      return h('section', {}, h('h2', {}, kind, own.length > 0 && h('small', {}, `${own.length}`)), h('div', { className: 'group' }, own.map(c => card(c, c.id === openId)),
        btn(`${kind} 추가`, () => {
          const c = S.put({ id: S.uid(), type: 'card', storyId, kind, title: '', text: KINDS[kind], created: Date.now(), order: (list.at(-1)?.order || 0) + 1 });
          draw(c.id);
          box.querySelector(`[data-id="${c.id}"] input`).focus();
        }, 'add')));
    }));
  }
  // 접었을 때 보이는 한 줄: 비어 있는 칸(나이: )은 빼고 앞부분만
  const brief = t => t.split('\n').map(x => x.replace(/^\s*- /, '').trim()).filter(x => x && !/[:：]$/.test(x)).join(', ').slice(0, 80) || '내용 없음';
  function card(c, open) {
    const set = p => { S.put({ ...S.get(c.id), ...p }); soon(); };
    const name = h('strong', {}, c.title || '이름 없음'), line = h('span', {}, brief(c.text));
    const text = h('textarea', { value: c.text, rows: 3, placeholder: '설정 내용', oninput: e => { set({ text: e.target.value }); line.textContent = brief(e.target.value); grow(e.target); } });
    return h('details', { open, 'data-id': c.id, ontoggle: e => e.target.open && grow(text) }, h('summary', {}, h('div', {}, name, line), icon('down')),
      h('div', { className: 'fields' },
        h('label', {}, '이름', h('input', { value: c.title, placeholder: '이름', oninput: e => { set({ title: e.target.value }); name.textContent = e.target.value || '이름 없음'; } })),
        h('label', {}, '내용', text),
        h('div', { className: 'row' }, versions(c.id).length > 0 && btn('이전 내용 보기', () => history(c.id, () => draw(c.id)), 'text'), h('span', { className: 'sp' }), btn('휴지통으로', () => {
          S.put({ ...S.get(c.id), deleted: true }); soon(); draw();
          toast('설정을 휴지통으로 옮겼습니다.', '되돌리기', () => { S.put({ ...S.get(c.id), deleted: false }); soon(); draw(); });
        }, 'text warn'))));
  }
  draw();
  return box;
}

/* 글쓰기 화면 */
let editor = null;
/* 쓰면서 다른 버전이나 다른 글을 펼쳐 본다. 넓은 화면은 옆에, 좁은 화면은 아래 창에 */
const roomy = matchMedia('(min-width:1000px)');
let refOn = '';                                                       // 옆에 펼쳐 둔 작품. 다음 글로 넘어가도 이어진다
let refStory = '';
let slide = '';                                                       // 밀어서 넘어온 방향
function refBody(c) {
  const s = S.get(c.storyId), fam = V.family(s), at = S.list('chapter', s.id).findIndex(x => x.id === c.id);
  let from = fam.find(x => x.id === refStory) || fam.find(x => x.id !== s.id) || s;
  const text = h('div', { className: 'ref-text', tabIndex: 0 }), pick = h('select', { id: 'ref-c', 'aria-label': '볼 글', onchange: () => show(pick.value) });
  const ver = fam.length > 1 && h('select', { id: 'ref-v', 'aria-label': '볼 버전', onchange: () => { from = S.get(ver.value); refStory = from.id; fill(); } }, fam.map(x => h('option', { value: x.id, selected: x.id === from.id }, V.verName(x))));
  const show = i => { const d = S.get(i); text.textContent = d ? d.text || '빈 글입니다.' : '아직 글이 없습니다.'; text.scrollTop = 0; };
  // 제목이 같은 글을 먼저, 없으면 같은 차례의 글을 편다
  function fill() {
    const list = S.list('chapter', from.id).filter(x => x.id !== c.id), key = t => t.replace(/\s/g, ''), t = key(S.get(c.id).title);
    const hit = t && list.find(x => key(x.title) === t) || list[Math.min(Math.max(at, 0), list.length - 1)];
    pick.replaceChildren(...list.map(x => h('option', { value: x.id, selected: x === hit }, x.title || '제목 없음')));
    pick.hidden = !list.length;
    show(hit?.id);
  }
  fill();
  return [h('div', { className: 'ref-pick' }, ver, pick), text];
}
function write(id) {
  let c = S.get(id);
  if (!c || c.deleted) return go('');
  const s = S.get(c.storyId);
  for (const [k, v] of Object.entries(tint(s))) document.documentElement.style.setProperty(k, v);
  let text = c.text, memos = c.memos, timer, composing = false, active = null, pending = false, saved = false, left = false, hits = [], at = -1, find = null;
  const cardEls = new Map();

  const title = h('input', { className: 'w-title', value: c.title, placeholder: '제목', 'aria-label': '글 제목', oninput: later,
    onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ta.focus(); } } });
  const mirror = h('div', { className: 'mirror', 'aria-hidden': 'true' });
  const ta = h('textarea', { className: 'w-text', value: text, placeholder: '여기에 쓰세요', 'aria-label': '본문', spellcheck: false });
  const margin = h('aside', { className: 'margin', 'aria-label': '메모' });
  const total = h('span', { className: 'count' });
  const tool = (label, f) => { const t = h('span', {}, label), b = h('button', { type: 'button', onclick: f }, t); b.label = t; return b; };
  const sel = tool('문장 메모', () => add('sentence'));
  const memoBtn = tool('메모', () => listSheet());
  const bar = h('div', { className: 'bar', role: 'toolbar', 'aria-label': '메모 도구' }, sel, tool('문단 메모', () => add('paragraph')), memoBtn,
    tool('설정', () => { flush(); sheet(V.sets(S.get(c.storyId)).length > 1 ? V.setName(S.get(c.storyId)) : '설정', cards(V.cardsOf(S.get(c.storyId)))); }), total);
  const marks = h('div', { className: 'marks', role: 'group', 'aria-label': '문장부호' },
    [['“”', '큰따옴표', '“', '”'], ['‘’', '작은따옴표', '‘', '’'], ['…', '말줄임표', '…', '']].map(([t, label, a, b]) =>
      h('button', { type: 'button', title: label, 'aria-label': label, onclick: () => mark(a, b) }, t)));
  bar.prepend(marks);
  bar.addEventListener('pointerdown', e => e.preventDefault());
  // 고른 글이 있으면 감싸고, 없으면 따옴표 사이에 커서를 둔다. 닫는 따옴표 앞에서 다시 누르면 밖으로 나간다
  function mark(a, b) {
    if (composing) ta.blur();                                         // 조합 중인 한글을 먼저 끝낸다
    ta.focus({ preventScroll: true });
    const from = ta.selectionStart, to = ta.selectionEnd, body = ta.value.slice(from, to);
    if (b && !body && ta.value[from] === b) return ta.setSelectionRange(from + 1, from + 1);
    const t = b ? a + body + b : a;
    if (!document.execCommand('insertText', false, t)) {              // 되돌리기(Ctrl+Z)가 되는 방식을 먼저 쓴다
      ta.setRangeText(t, from, to, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (b && !body) ta.setSelectionRange(from + 1, from + 1);
  }

  const sib = S.list('chapter', c.storyId);
  const chapNav = sib.length > 1 && h('nav', { className: 'side', 'aria-label': '다른 글' }, shown(sib).map(x => h('a', { href: '#c-' + x.id, 'aria-current': x.id === id && 'page' }, x.title || '제목 없음')));
  // 쓰는 동안 위쪽 메뉴를 흐리게 했다가, 손을 멈추거나 마우스를 움직이면 되돌린다
  const calm = on => app.firstElementChild?.classList.toggle('calm', on);
  let calmTimer;
  function later() { clearTimeout(timer); pending = true; timer = setTimeout(flush, 400); }
  function flush() {
    clearTimeout(timer);
    if (!pending) return;
    pending = false;
    if (!saved && text !== S.get(id).text) { saved = true; beforeEdit(S.get(id)); }
    c = S.put({ ...S.get(id), title: title.value, text, memos });
    const st = S.get(c.storyId);
    const same = !isSingle(st) || st.title === title.value.trim();
    if (st && (!same || Date.now() - st.touched > 6e5)) S.put({ ...st, ...(same ? {} : { title: title.value.trim() }), touched: Date.now() });
    soon();
  }
  function paint() {
    const live = memos.filter(m => m.start != null);
    const cuts = [...new Set([0, text.length, ...live.flatMap(m => [m.start, m.end]), ...hits.flat()])].sort((a, b) => a - b);
    const kids = [];
    let k = 0;
    for (let i = 0; i < cuts.length - 1; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]], on = live.filter(m => m.start <= a && m.end >= b);
      while (k < hits.length && hits[k][1] <= a) k++;
      const hit = k < hits.length && hits[k][0] <= a;
      kids.push(on.length || hit ? h('mark', { className: [on.some(m => m.id === active) && 'on', !on.length && 'plain', hit && 'hit', hit && k === at && 'now'].filter(Boolean).join(' '), 'data-ids': on.map(m => m.id).join(' ') }, text.slice(a, b)) : text.slice(a, b));
    }
    mirror.replaceChildren(...kids, '\u200b');
    total.textContent = num(count(text)) + '자';
    memoBtn.label.textContent = memos.length ? `메모 ${memos.length}` : '메모';
    memoBtn.disabled = !memos.length;
    app.firstElementChild?.classList.toggle('noted', memos.length > 0);
    place();
  }
  const order = () => [...memos].sort((a, b) => (a.start ?? 1e12) - (b.start ?? 1e12));
  function memoCard(m, inSheet) {
    const q = btn('', () => { document.querySelector('dialog')?.close(); jump(m.id); }, 'quote');
    const t = h('textarea', { value: m.text, rows: 1, placeholder: '메모', 'aria-label': '메모 내용',
      oninput: () => { memos = memos.map(x => x.id === m.id ? { ...x, text: t.value } : x); grow(t); later(); inSheet || place(); },
      onfocus: () => { active = m.id; paint(); },
      onblur: () => { active = null; if (!inSheet && !t.value.trim()) del(m.id, true); else paint(); } });
    const el = h('div', { className: 'memo' }, q, t, btn('지우기', () => del(m.id), 'text', { onpointerdown: e => e.preventDefault() }));
    el.fresh = x => {
      q.textContent = (x.start == null ? '원문이 지워짐: ' : '') + x.quote.replace(/\s+/g, ' ').slice(0, 60);
      if (document.activeElement !== t && t.value !== x.text) t.value = x.text;
    };
    el.fresh(m);
    return el;
  }
  function del(mid, quiet) {
    const gone = memos.find(m => m.id === mid);
    if (!gone) return;
    memos = memos.filter(m => m.id !== mid);
    later(); paint();
    document.querySelector(`dialog [data-m="${mid}"]`)?.remove();
    if (!quiet) toast('메모를 지웠습니다.', '되돌리기', () => { if (left) return; memos = moveMemos([...memos, { ...gone, start: null, end: null, last: gone.start ?? 0 }], text, text); later(); paint(); });
  }
  function place() {
    if (!wide.matches) { margin.replaceChildren(); cardEls.clear(); return; }
    for (const [k, el] of cardEls) if (!memos.some(m => m.id === k)) { cardEls.delete(k); el.remove(); }
    let y = 0;
    for (const m of order()) {
      let el = cardEls.get(m.id);
      if (!el) { el = memoCard(m); cardEls.set(m.id, el); margin.append(el); }
      el.fresh(m);
      el.classList.toggle('on', m.id === active);
      grow(el.querySelector('textarea'));
      const mk = m.start != null && mirror.querySelector(`[data-ids~="${m.id}"]`);
      const top = Math.max(y, mk ? mk.offsetTop : y);
      el.style.top = top + 'px';
      y = top + el.offsetHeight + 10;
    }
    margin.style.minHeight = y + 'px';
  }
  function add(kind) {
    const a = ta.selectionStart, b = ta.selectionEnd;
    const r = a !== b && kind === 'sentence' ? trim(text, a, b) : kind === 'sentence' ? sentenceAt(text, a) : paragraphAt(text, a);
    if (!r) return toast('메모할 문장에 커서를 두고 눌러 주세요.');
    const same = memos.find(m => m.start === r[0] && m.end === r[1]);
    const m = same || { id: S.uid(), start: r[0], end: r[1], quote: text.slice(...r), text: '' };
    if (!same) { memos = [...memos, m]; later(); }
    active = m.id;
    paint();
    open(m.id);
  }
  function open(mid) {
    if (wide.matches) cardEls.get(mid)?.querySelector('textarea').focus();
    else listSheet([mid]);
  }
  function listSheet(only) {
    if (wide.matches && !only) return margin.querySelector('textarea')?.focus();
    const box = h('div', { className: 'memos' });
    for (const m of order()) if (!only || only.includes(m.id)) { const el = memoCard(m, true); el.dataset.m = m.id; box.append(el); }
    sheet(only ? '메모' : `메모 ${memos.length}`, box, () => {
      active = null; memos = memos.filter(m => m.text.trim()); later(); paint();
    });
    box.querySelectorAll('textarea').forEach(grow);
    if (only) box.querySelector('textarea')?.focus();
  }
  function jump(mid) {
    const m = memos.find(x => x.id === mid);
    if (m?.start == null) return toast('이 메모가 붙어 있던 원문은 지워졌습니다.');
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(m.end, m.end);
    mirror.querySelector(`[data-ids~="${mid}"]`)?.scrollIntoView({ block: 'center' });
  }
  /* 찾기와 바꾸기 */
  function openFind() {
    if (find) return find.q.focus();
    const on = f => ({ onkeydown: e => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); f(e.shiftKey ? -1 : 1); } } });
    const q = h('input', { id: 'fd-q', placeholder: '찾을 말', 'aria-label': '찾을 말', autocomplete: 'off', value: text.slice(ta.selectionStart, ta.selectionEnd).split('\n')[0].slice(0, 60), oninput: () => { search(true); paint(); show(); }, ...on(step) });
    const to = h('input', { id: 'fd-to', placeholder: '바꿀 말', 'aria-label': '바꿀 말', autocomplete: 'off', ...on(() => swap()) });
    const n = h('span', { className: 'count', role: 'status' });
    const one = btn('바꾸기', swap), all = btn('모두 바꾸기', swapAll);
    const el = h('div', { className: 'find', role: 'search' },
      h('div', { className: 'row' }, q, n, ibtn('up', '이전', () => step(-1)), ibtn('down', '다음', () => step(1)), ibtn('close', '찾기 닫기', closeFind)),
      h('div', { className: 'row' }, to, one, all));
    find = { el, q, to, n, one, all };
    app.firstElementChild.classList.add('finding');
    app.firstElementChild.prepend(el);
    search(true); paint(); show();
    q.focus(); q.select();
  }
  function closeFind() {
    if (!find) return false;
    find.el.remove(); find = null; hits = []; at = -1;
    app.firstElementChild.classList.remove('finding');
    paint();
    return true;
  }
  function search(reset) {
    const w = find.q.value, pos = at >= 0 && hits[at] ? hits[at][0] : ta.selectionStart;
    hits = [];
    if (w) { const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); for (const m of text.matchAll(re)) hits.push([m.index, m.index + m[0].length]); }
    at = hits.length ? Math.max(0, hits.findIndex(x => x[0] >= (reset ? ta.selectionStart : pos))) : -1;
    label();
  }
  function label() {
    find.n.textContent = find.q.value ? hits.length ? `${at + 1}/${hits.length}` : '없음' : '';
    find.one.disabled = find.all.disabled = !hits.length;
  }
  const show = () => mirror.querySelector('.now')?.scrollIntoView({ block: 'center' });
  function step(d) { if (!hits.length) return; at = (at + d + hits.length) % hits.length; label(); paint(); show(); }
  function swap() {
    if (at < 0) return;
    const [a, b] = hits[at], w = find.to.value, back = document.activeElement;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(a, b);
    if (!document.execCommand(w ? 'insertText' : 'delete', false, w)) { ta.setRangeText(w, a, b, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); }
    const next = hits.findIndex(x => x[0] >= a + w.length);
    at = hits.length ? Math.max(0, next) : -1;
    label(); paint(); show();
    back?.focus({ preventScroll: true });
  }
  function swapAll() {
    const old = { text, memos }, w = find.to.value, n = hits.length;
    if (!n) return;
    flush();
    snapshot({ ...S.get(id), updated: Date.now() }, '모두 바꾸기 전');
    let t = '', from = 0;
    for (const [a, b] of hits) { t += text.slice(from, a) + w; from = b; }
    t += text.slice(from);
    // 메모는 뒤에서부터 한 곳씩 따라 옮긴다
    const moved = memos.map(m => {
      let r = m.start == null ? null : [m.start, m.end];
      for (let i = n - 1; r && i >= 0; i--) r = moveRange(r, { p: hits[i][0], oldEnd: hits[i][1], newEnd: hits[i][0] + w.length });
      return r ? { ...m, start: r[0], end: r[1], quote: t.slice(...r) } : m.start == null ? m : { ...m, start: null, end: null, last: m.start };
    });
    const set = s => { text = ta.value = s.text; memos = s.memos; if (find) search(true); later(); paint(); };
    set({ text: t, memos: moved });
    toast(`${n}곳을 바꿨습니다.`, '되돌리기', () => left ? toast('이 글의 이전 글 보기에서 되돌릴 수 있습니다.') : set(old));
  }
  async function fileIn() {
    const caret = ta.selectionStart, [f] = await readFiles(false);
    if (!f || left) return;
    const put = (from, to, body, name) => {
      flush();
      const old = { text, memos, title: title.value }, t = text.slice(0, from) + body + text.slice(to);
      if (from !== to) snapshot(S.get(id), '파일로 바꾸기 전');
      const set = (v, m) => { text = ta.value = v; memos = m; if (find) search(true); later(); flush(); paint(); };
      if (name && !title.value.trim()) title.value = name;
      set(t, moveMemos(memos, text, t, from + body.length));
      toast(`'${f.title}' ${num(count(body))}자를 넣었습니다.`, '되돌리기', () => { if (left) return toast('이 글의 이전 글 보기에서 되돌릴 수 있습니다.'); title.value = old.title; set(old.text, old.memos); });
    };
    if (!text.trim()) return put(0, text.length, f.text, f.title);
    const gap = (a, b) => a && b ? '\n\n' : '';
    const d = sheet('어디에 넣을까요?', h('div', { className: 'stack' }, h('p', { className: 'got' }, f.text.length > 160 ? f.text.slice(0, 160) + '…' : f.text),
      btn('맨 뒤에 붙이기', () => { d.close(); const end = text.trimEnd().length; put(end, text.length, gap(end, 1) + f.text); }, 'main'),
      caret > 0 && caret < text.trimEnd().length && btn('커서 자리에 넣기', () => { d.close(); put(caret, caret, f.text); }),
      btn('지금 본문을 지우고 바꾸기', () => { d.close(); put(0, text.length, f.text); }, 'warn')));
  }

  // 앞뒤 화로. 버튼, 밀기, Alt+화살표가 함께 쓴다
  const near = step => { const list = S.list('chapter', c.storyId); return list[list.findIndex(x => x.id === id) + step]; };
  function turn(step) {
    const to = near(step);
    if (!to) return sib.length > 1 && toast(step > 0 ? '마지막 글입니다.' : '첫 글입니다.');
    slide = step > 0 ? 'next' : 'prev';
    ta.blur();
    location.replace('#c-' + to.id);
  }
  const turnBtn = (step, label) => near(step) ? h('button', { type: 'button', className: step > 0 ? 'next' : 'prev', title: `${label} (Alt+${step > 0 ? '→' : '←'})`, onclick: () => turn(step) }, h('small', {}, label), h('span', {}, near(step).title || '제목 없음')) : h('span', {});
  const onKey = e => {
    if (e.altKey && !e.ctrlKey && !e.shiftKey && /^Arrow(Left|Right)$/.test(e.key) && !document.querySelector('dialog')) { e.preventDefault(); if (!e.isComposing) turn(e.key === 'ArrowRight' ? 1 : -1); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); } else if (e.key === 'Escape' && !e.isComposing && !document.querySelector('dialog')) closeFind(); };
  document.addEventListener('keydown', onKey);
  ta.addEventListener('compositionstart', () => (composing = true));
  ta.addEventListener('compositionend', () => (composing = false));
  ta.addEventListener('input', () => {
    memos = moveMemos(memos, text, ta.value, ta.selectionEnd);
    text = ta.value;
    if (find) search(false);
    paint(); later();
    calm(true); clearTimeout(calmTimer); calmTimer = setTimeout(() => calm(false), 2500);
  });
  ta.addEventListener('pointermove', () => calm(false));
  ta.addEventListener('click', () => {
    if (ta.selectionStart !== ta.selectionEnd) return;
    const p = ta.selectionStart, on = memos.filter(m => m.start != null && m.start < p && p < m.end);
    active = on[0]?.id || null;
    paint();
    if (on.length) toast(on[0].text.slice(0, 80) || '빈 메모', '열기', () => wide.matches ? open(on[0].id) : listSheet(on.map(m => m.id)));
  });
  const onSel = () => { if (document.activeElement === ta) sel.label.textContent = ta.selectionStart !== ta.selectionEnd ? '선택 메모' : '문장 메모'; };
  document.addEventListener('selectionchange', onSel);
  const ro = new ResizeObserver(() => place());
  ro.observe(mirror);
  const vv = window.visualViewport;
  const lift = () => { bar.style.transform = `translateY(${-Math.max(0, innerHeight - vv.height - vv.offsetTop)}px)`; };
  vv?.addEventListener('resize', lift); vv?.addEventListener('scroll', lift);

  app.replaceChildren(h('main', { className: 'write', style: tint(s) },
    h('header', { className: 'row w-top' }, h('a', { href: isSingle(s) ? '#' : '#s-' + c.storyId, className: 'back' }, icon('back'), h('span', {}, isSingle(s) ? '책장' : s ? V.titleOf(s) : '목록')), h('span', { className: 'sp' }), chip(), s && V.family(s).length > 1 && ibtn('pages', '다른 버전 함께 보기', toggleRef), darkBtn(), ibtn('find', '찾기와 바꾸기', openFind), ibtn('more', '글 관리', () => {
      const m = sheet(title.value || '제목 없음', h('div', { className: 'stack' }, btn('글자 모양', () => { m.close(); viewSheet(); }), btn('이전 글 보기', () => { m.close(); history(id); }), s && (sib.length > 1 || V.family(s).length > 1) && btn('다른 글 함께 보기', () => { m.close(); openRef(); }), btn('텍스트 파일을 본문에 넣기', () => { m.close(); fileIn(); }), btn('본문 복사', () => { copy(text); m.close(); }), isSingle(s) && btn('작품 관리', () => { m.close(); flush(); storyMenu(S.get(s.id), S.list('chapter', s.id)); })));
    })),
    chapNav, title, h('p', { className: 'w-date' }, new Date(c.created || c.updated).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })), h('div', { className: 'desk' }, h('div', { className: 'paper' }, mirror, ta), margin), sib.length > 1 && h('nav', { className: 'turn', 'aria-label': '앞뒤 글' }, turnBtn(-1, '이전 화'), turnBtn(1, '다음 화')), bar));
  if (s && refOn === V.root(s) && roomy.matches) openRef();
  paint();
  document.fonts?.ready.then(place);
  if (!text && !title.value) title.focus();

  function closeRef() { const p = app.querySelector('.ref'); refOn = ''; p?.remove(); app.firstElementChild.classList.remove('paired'); place(); }
  function openRef() {
    flush();
    if (!roomy.matches) return sheet('함께 보기', h('div', { className: 'ref-sheet' }, refBody(S.get(id))));
    app.querySelector('.ref')?.remove();
    refOn = V.root(s);
    const [pick, body] = refBody(S.get(id));
    pick.append(ibtn('close', '함께 보기 닫기', closeRef));
    app.firstElementChild.append(h('aside', { className: 'ref', 'aria-label': '함께 보는 글' }, pick, body));
    app.firstElementChild.classList.add('paired');
    place();
  }
  function toggleRef() { app.querySelector('.ref') ? closeRef() : openRef(); }

  /* 왼쪽으로 밀면 다음 화, 오른쪽으로 밀면 이전 화. 화면 가장자리는 휴대폰의 뒤로 가기에 맡긴다 */
  const main = app.firstElementChild;
  let from = null;
  const typing = () => document.activeElement === ta && vv && vv.height < screen.height * .7 && matchMedia('(orientation:portrait)').matches;
  main.addEventListener('touchstart', e => {
    const t = e.touches[0];
    from = e.touches.length === 1 && t.clientX > 28 && t.clientX < innerWidth - 28 && !e.target.closest('.bar,.ref,.find,select') && !typing() ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  }, { passive: true });
  main.addEventListener('touchcancel', () => (from = null));
  main.addEventListener('touchend', e => {
    if (!from || e.touches.length) return (from = null);
    const t = e.changedTouches[0], dx = t.clientX - from.x, dy = t.clientY - from.y, quick = Date.now() - from.at < 700;
    from = null;
    if (!quick || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2 || ta.selectionStart !== ta.selectionEnd || document.querySelector('dialog')) return;
    turn(dx < 0 ? 1 : -1);
  });
  if (slide) { main.classList.add('from-' + slide); slide = ''; setTimeout(() => main.classList.remove('from-next', 'from-prev'), 300); }

  /* 마지막에 보던 자리와 커서를 기기마다 기억한다 */
  const doc = document.documentElement, spot = (D.ls.get('spots') || {})[id];
  let spotTimer, moved = false;
  const keepSpot = () => {
    if (left) return;
    const all = Object.entries({ ...D.ls.get('spots'), [id]: { y: Math.round(scrollY), h: doc.scrollHeight, c: ta.selectionStart, t: Date.now() } });
    D.ls.set('spots', Object.fromEntries(all.sort((a, b) => b[1].t - a[1].t).slice(0, 200)));
  };
  const onScroll = () => { clearTimeout(spotTimer); spotTimer = setTimeout(keepSpot, 400); };
  const goSpot = () => { if (spot && !moved) scrollTo(0, Math.round(spot.y * doc.scrollHeight / spot.h)); };
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(t => addEventListener(t, () => (moved = true), { once: true, passive: true }));
  if (spot) { ta.setSelectionRange(spot.c, spot.c); goSpot(); document.fonts?.ready.then(() => left || goSpot()); }
  addEventListener('scroll', onScroll, { passive: true });

  editor = {
    id, keepSpot, flush, closeFind,
    remote() {
      const d = S.get(id);
      if (!d || d.deleted) { pending = false; return go('s-' + c.storyId); }
      if (pending || composing || (d.text === text && d.title === title.value && JSON.stringify(d.memos) === JSON.stringify(memos))) return;
      const pos = ta.selectionStart;
      c = d; text = d.text; memos = d.memos;
      title.value = d.title; ta.value = text;
      if (find) search(false);
      if (document.activeElement === ta) ta.setSelectionRange(pos, pos);
      paint();
    },
    close() {
      memos.some(m => !m.text.trim()) && (memos = memos.filter(m => m.text.trim()), pending = true);
      flush(); clearTimeout(spotTimer); keepSpot(); left = true; ro.disconnect();
      removeEventListener('scroll', onScroll);
      document.removeEventListener('selectionchange', onSel);
      document.removeEventListener('keydown', onKey);
      vv?.removeEventListener('resize', lift); vv?.removeEventListener('scroll', lift);
      editor = null;
    }
  };
}

/* 글자 모양, 환경, 휴지통 */
function viewControls() {
  const pick = (label, key, opts) => h('label', {}, label, h('select', { id: 'pf-' + key, onchange: e => { prefs[key] = e.target.value; applyPrefs(); } },
    opts.map(([v, t]) => h('option', { value: v, selected: prefs[key] === v }, t))));
  const range = (label, key, min, max, step) => h('label', {}, label, h('input', { type: 'range', id: 'pf-' + key, min, max, step, value: prefs[key], oninput: e => { prefs[key] = +e.target.value; applyPrefs(); } }));
  return h('div', { className: 'controls' }, pick('글꼴', 'font', Object.keys(FONTS).map(k => [k, k])), range('글자 크기', 'size', 12, 26, 1),
    range('줄 간격', 'line', 1.5, 2.6, .1), range('글줄 너비', 'width', 420, 820, 20),
    pick('화면', 'mode', [['auto', '기기 설정 따름'], ['light', '밝게'], ['dark', '어둡게']]));
}
const viewSheet = () => sheet('글자 모양', viewControls());

function envSheet() {
  const s = D.state();
  const cid = h('input', { id: 'client', value: D.clientId(), placeholder: '…apps.googleusercontent.com', autocomplete: 'off', disabled: !!self.YEOBAEK_CLIENT_ID,
    onchange: e => D.ls.set('client', e.target.value.trim() || null) });
  const drive = PREVIEW
    ? h('p', { className: 'hint' }, '이 미리보기에서는 구글드라이브에 연결할 수 없고, 글은 지금 보고 있는 브라우저에만 저장됩니다. 받은 파일을 내 주소에 올리면 연결할 수 있습니다.')
    : ['ready', 'syncing', 'expired', 'offline', 'error'].includes(s.status) && s.status !== 'off'
      ? h('div', { className: 'stack' }, h('p', { className: 'who' }, h('strong', {}, s.email || '구글 계정'), h('small', {}, chipText())), s.note && h('p', { className: 'hint' }, s.note),
          s.status === 'expired' ? btn('다시 연결', () => D.connect(), 'main') : btn('지금 맞추기', () => D.sync()),
          btn('이 기기에서 연결 끊기', () => { D.disconnect(); d.close(); toast('연결을 끊었습니다. 글은 이 기기에도 드라이브에도 남아 있습니다.'); }))
      : N.isApp ? h('div', { className: 'stack' }, s.note && h('p', { className: 'hint' }, s.note), btn('구글드라이브 연결', () => { d.close(); D.connect(); }, 'main'))
      : h('div', { className: 'stack' }, h('label', {}, '구글 클라이언트 ID', cid),
          h('p', { className: 'hint' }, '발급 방법은 README.md에 있습니다. 구글 클라우드의 승인된 리디렉션 URI에는 아래 주소를 넣으세요.'),
          h('div', { className: 'row' }, h('code', {}, D.redirectUri()), btn('주소 복사', () => copy(D.redirectUri()))),
          btn('구글드라이브 연결', () => { D.ls.set('client', cid.value.trim() || null); if (!D.connect()) toast('클라이언트 ID를 먼저 넣어 주세요.'); }, 'main'));
  const file = h('input', { type: 'file', id: 'restore', accept: N.kind === 'android' ? '' : '.zip,.json', onchange: restore });
  const d = sheet('환경', h('div', { className: 'env' }, h('h3', {}, '구글드라이브'), h('div', { className: 'group' }, drive), h('h3', {}, '글자 모양'), h('div', { className: 'group' }, viewControls()),
    h('h3', {}, '백업'), h('div', { className: 'group stack' },
      !PREVIEW && btn('전체 백업 파일 저장', () => { editor?.flush(); save(`여백 백업 ${new Date().toLocaleDateString('sv')}.zip`, B.make()); }),
      h('label', {}, '백업 파일 불러오기', file), h('p', { className: 'hint' }, '작품, 설정, 메모, 버전이 모두 들어갑니다. 불러올 때는 없거나 지운 것만 되살리고, 지금 있는 글은 백업 쪽이 더 최신일 때만 바뀝니다.')),
    N.isApp && h('h3', {}, '앱 버전'), N.isApp && h('div', { className: 'group row' }, h('span', { className: 'sp' }, N.info.version), btn('업데이트 확인', () => update(true)))));
  async function restore() {
    const f = file.files[0];
    if (!f) return;
    let docs;
    try { docs = await B.read(f); } catch { file.value = ''; return toast('여백에서 저장한 백업 파일이 아닙니다.'); }
    const n = B.restore(docs, old => snapshot(old, '백업 불러오기 전'));
    d.close(); soon(); route(); toast(n ? `백업에서 ${n}개를 되살렸습니다.` : '이미 모두 있어서 바꾼 것이 없습니다.');
  }
}
let offered = '', latest = null, checked = 0;
const install = async () => { editor?.flush(); try { await latest.apply(); } catch { toast('업데이트를 시작하지 못했습니다. 다시 눌러 주세요.'); } };
const updateLabel = () => N.kind === 'desktop' ? '다시 시작해 설치' : '받기';
// 알림을 놓쳐도 첫 화면에 계속 남아 있는 안내
const updateBar = () => h('div', { id: 'update', className: 'row', hidden: !latest }, h('span', { className: 'sp' }, latest ? `새 버전 ${latest.version}이 나왔습니다.` : ''), btn(updateLabel(), install, 'main'));
function offer(u) {
  if (!u) return;
  latest = u;
  document.getElementById('update')?.replaceWith(updateBar());
  if (offered === u.version) return;
  offered = u.version;
  editor?.flush();
  toast(`새 버전 ${u.version}이 나왔습니다.`, updateLabel(), install);
}
async function update(ask) {
  if (!ask && Date.now() - checked < 6e5) return;
  checked = Date.now();
  try {
    const u = await N.checkUpdate();
    if (ask) offered = '';
    u ? offer(u) : ask && toast('최신 버전입니다.');
  } catch { if (ask) toast('업데이트를 확인하지 못했습니다. 인터넷 연결을 확인해 주세요.'); }
}
function trashSheet() {
  const gone = S.all().map(r => r.doc).filter(d => d.deleted && !d.purged).sort((a, b) => b.updated - a.updated);
  const kind = { story: '작품', chapter: '글', card: '설정', setver: '설정 버전' };
  const box = h('div', { className: 'stack' }, gone.length ? gone.map(x => h('div', { className: 'row bin' }, h('span', { className: 'sp' }, `${kind[x.type]}: ${x.type === 'story' ? V.titleOf(x) : x.title || '제목 없음'}`),
    btn('되살리기', e => {
      S.put({ ...x, deleted: false });
      const p = x.storyId && S.get(x.storyId);
      if (p?.deleted && !p.purged && !(x.type === 'card' && V.usersOf(p.id).length)) S.put({ ...p, deleted: false });
      e.target.closest('.bin').remove(); soon(); route();
    }))) : h('p', { className: 'hint' }, '비어 있습니다.'));
  if (gone.length) {
    let sure = false;
    box.append(btn('휴지통 비우기', e => {
      if (!sure) { sure = true; e.target.textContent = '되돌릴 수 없습니다. 한 번 더 누르면 모두 지웁니다'; return; }
      const wipe = x => S.put({ id: x.id, type: x.type, storyId: x.storyId, title: '지운 문서', deleted: true, purged: true });
      for (const x of gone) {
        // 설정은 다른 버전이 남아 있으면 지우지 않는다
        const under = id => S.all().map(r => r.doc).filter(d => d.storyId === id && !d.purged), live = x.type === 'story' && S.list('story').some(o => V.root(o) === V.root(x));
        if (x.type === 'story') {
          under(x.id).filter(d => !live || !/^(card|setver)$/.test(d.type)).forEach(wipe);
          if (!live) under(V.root(x)).filter(d => /^(card|setver)$/.test(d.type)).forEach(d => { if (d.type === 'setver') under(d.id).forEach(wipe); wipe(d); });
        }
        if (x.type === 'setver') { if (V.usersOf(x.id).length) continue; under(x.id).forEach(wipe); }
        wipe(x);
      }
      d.close(); soon();
    }, 'warn'));
  }
  const d = sheet('휴지통', box);
}

/* 이동과 시작 */
function route() {
  editor?.close();
  document.querySelectorAll('dialog').forEach(d => d.close());
  const [, k, id] = location.hash.match(/^#([sck])-(\w+)$/) || [];
  if (k !== 'c' && !PREVIEW && D.renew()) return;
  scrollTo(0, 0);
  k === 'c' ? write(id) : k ? story(id, k) : home();
}
S.onChange((ids, from) => {
  if (from !== 'drive' && from !== 'tab' && from !== 'inbox') return;
  if (editor) { if (ids.includes(editor.id)) editor.remote(); return; }
  redraw();
});
let rd;
function redraw() {
  clearTimeout(rd);
  rd = setTimeout(() => {
    if (dragging) return redraw();
    if (editor || document.querySelector('dialog') || app.contains(document.activeElement) && document.activeElement.matches('input,textarea')) return;
    route();
  }, 300);
}

function seed() {
  const now = Date.now(), text = '문장 하나에 커서를 두고 아래의 문장 메모를 눌러 보세요. 색이 칠해진 문장에는 메모가 붙어 있습니다.\n\n문단 메모는 커서가 있는 문단 전체에 붙습니다. 원하는 만큼 직접 선택하면 버튼이 선택 메모로 바뀝니다. 앞에 글을 더 쓰거나 메모가 붙은 문장을 고쳐도 메모는 제자리를 따라갑니다.\n\n설정을 누르면 인물이나 세계관을 쓰던 글 위에서 바로 펼쳐 볼 수 있습니다.';
  const q = '색이 칠해진 문장에는 메모가 붙어 있습니다.', a = text.indexOf(q), p = paragraphAt(text, text.indexOf('문단 메모는'));
  S.seed({ id: 'guide', type: 'story', title: '여백 쓰는 법', color: '쪽', created: now, touched: now, updated: now });
  S.seed({ id: 'guide1', type: 'chapter', storyId: 'guide', title: '메모 붙이기', text, order: 1, created: now, updated: now, memos: [
    { id: 'gm1', start: a, end: a + q.length, quote: q, text: '이렇게 문장 옆에 생각을 적어 둡니다.' },
    { id: 'gm2', start: p[0], end: p[1], quote: text.slice(...p), text: '문단 전체에 붙인 메모입니다.' }] });
  S.seed({ id: 'guide2', type: 'card', storyId: 'guide', kind: '인물', title: '예시 인물', text: KINDS.인물, order: 1, created: now, updated: now });
}

applyPrefs();
const login = PREVIEW ? null : D.finishLogin();
const kept = await S.load();
S.onFail(() => toast('이 기기에 저장하지 못했습니다. 저장 공간을 확인하고 본문을 복사해 두세요.'));
if (!S.all().length) seed();
history.scrollRestoration = 'manual';
addEventListener('hashchange', route);
route();
if (!kept) toast('이 브라우저에서는 글이 저장되지 않습니다. 사생활 보호 모드인지 확인해 주세요.');
if (login && login !== 'ok' && !/interaction_required|login_required|consent_required|account_selection/.test(login)) toast('구글드라이브에 연결하지 못했습니다. 다시 시도해 주세요.');
if (!PREVIEW) {
  D.start();
  navigator.storage?.persist?.().catch(() => {});
  setInterval(() => document.hidden || D.sync(), 20000);
  addEventListener('online', () => D.sync());
  if (!N.isApp && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { editor?.flush(); editor?.keepSpot(); PREVIEW || D.sync(); }
  else if (!PREVIEW && !(!editor && !document.querySelector('dialog') && D.renew())) D.sync();
});
addEventListener('pagehide', () => { editor?.flush(); editor?.keepSpot(); });
if (N.isApp) {
  N.onUpdateReady(offer);
  // PC 앱을 닫을 때 마지막 글까지 드라이브에 올리고 끝낸다
  N.onClosing(async () => { editor?.flush(); await D.settle(); });
  setTimeout(update, 5000);
  setInterval(update, 36e5);
  // 앱을 껐다 켜지 않고 다시 열기만 해도 확인한다
  document.addEventListener('visibilitychange', () => document.hidden || update());
  addEventListener('focus', () => update());
  takeShared();
  self.yeobaekShared = takeShared;
  // 안드로이드 뒤로 가기: 열린 창 → 앞 화면 → 앱 내리기
  self.yeobaekBack = () => {
    const d = [...document.querySelectorAll('dialog')].pop();
    if (d) { d.close(); return true; }
    if (editor?.closeFind()) return true;
    const h = location.hash;
    if (h.startsWith('#c-') && editor) { const s = S.get(S.get(editor.id)?.storyId); go(s && !isSingle(s) ? 's-' + s.id : ''); return true; }
    if (h.length > 1) { go(''); return true; }
    return false;
  };
}
