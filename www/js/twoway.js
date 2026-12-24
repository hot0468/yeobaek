// 원고 문서에서 AI가 바로 고친 내용을 앱의 글에 옮긴다.
// 앱이 마지막으로 올린 글(base)과 지금 문서(now)를 줄 단위로 견줘, 달라진 줄만 고친다.
import * as S from './store.js';
import { snapshot } from './versions.js';
import { cardsOf } from './editions.js';
import { diff, moveRange, moveMemos } from './text.js';
import { HEAD, KINDS, CUT, hash, apply, titleOf } from './inbox.js';

const guard = t => t.split('\n').map(l => HEAD.test(l) ? '\\' + l.trimStart() : l).join('\n');
const open = l => l.replace(/^\s*\\(?=#)/, '');
const key = l => open(l).normalize('NFC').replace(/[\s\u200b\ufeff]+/g, ' ').trim();
// 빈 줄은 견주지 않되, 줄마다 앞에 빈 줄이 몇 개였는지와 자리를 기억한다
function lines(text) {
  const out = [];
  let pos = 0, gap = 0;
  for (const raw of text.split('\n')) {
    const k = key(raw);
    if (k) { out.push({ k, raw: open(raw).replace(/\s+$/, ''), gap, a: pos, b: pos + raw.length }); gap = 0; } else gap++;
    pos += raw.length + 1;
  }
  return out;
}
const equal = (x, y) => x.length === y.length && x.every((l, i) => l.k === y[i].k);
export const sum = text => hash(lines(text.replace(/\r\n?/g, '\n')).map(l => l.k).join('\n'));

export function sections(text) {
  const out = [];
  for (const l of text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n')) {
    const m = l.match(HEAD);
    if (m) out.push({ type: m[2], name: key(m[3]), body: [] });
    else out.at(-1)?.body.push(l);
  }
  return out.map(s => ({ ...s, head: s.type + ':' + s.name, text: s.body.join('\n'), lines: lines(s.body.join('\n')) }));
}

// 줄 단위 차이: [{ a, b, c, d }] — 옛 줄 a~b가 새 줄 c~d로
function hunks(x, y) {
  let p = 0, q = 0;
  while (p < x.length && p < y.length && x[p].k === y[p].k) p++;
  while (q < x.length - p && q < y.length - p && x[x.length - 1 - q].k === y[y.length - 1 - q].k) q++;
  const A = x.slice(p, x.length - q), B = y.slice(p, y.length - q), n = A.length, m = B.length;
  if (!n && !m) return [];
  if (n * m > 4e6) return [{ a: p, b: p + n, c: p, d: p + m }];
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i].k === B[j].k ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i].k === B[j].k) { i++; j++; continue; }
    const h = { a: i, c: j };
    while ((i < n || j < m) && !(i < n && j < m && A[i].k === B[j].k)) (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) ? i++ : j++;
    out.push({ a: h.a + p, b: i + p, c: h.c + p, d: j + p });
  }
  return out;
}

// base→now의 변화를 지금 앱의 글(text)에 옮긴다. 그 줄을 앱에서도 고쳤으면 null
export function patch(text, base, now) {
  const cur = lines(text), same = cur.length === base.length && cur.every((l, i) => l.k === base[i].k);
  const find = ks => {                                                 // 딱 한 곳에만 있을 때 그 자리
    const at = [];
    for (let i = 0; i + ks.length <= cur.length; i++) if (ks.every((k, j) => cur[i + j].k === k)) at.push(i);
    return at.length === 1 ? at[0] : -1;
  };
  const edits = [];
  for (const h of hunks(base, now)) {
    let i, j;
    if (same) { i = h.a; j = h.b; }
    else if (h.b > h.a) { i = find(base.slice(h.a, h.b).map(l => l.k)); if (i < 0) return null; j = i + h.b - h.a; }
    else if (h.a > 0) { i = find([base[h.a - 1].k]); if (i < 0) return null; i = j = i + 1; }
    else if (base.length) { i = j = find([base[0].k]); if (i < 0) return null; }
    else return null;
    const put = now.slice(h.c, h.d), join = put.map((l, n) => (n ? '\n'.repeat(1 + Math.min(l.gap, 3)) : '') + l.raw).join('');
    if (j > i && put.length === j - i) put.forEach((l, n) => {          // 줄 수가 같으면 줄마다 달라진 글자만 바꾼다
      const o = cur[i + n], old = text.slice(o.a, o.b), d = diff(old, l.raw);
      if (o.k !== l.k) edits.push([o.a + d.p, o.a + d.oldEnd, l.raw.slice(d.p, d.newEnd)]);
    });
    else if (j > i && put.length) edits.push([cur[i].a, cur[j - 1].b, join]);
    else if (j > i) edits.push(j < cur.length ? [cur[i].a, cur[j].a, ''] : [i ? cur[i - 1].b : 0, cur[j - 1].b, '']);
    else if (put.length) {
      const g = '\n'.repeat(1 + Math.min(put[0].gap, 3));
      edits.push(i ? [cur[i - 1].b, cur[i - 1].b, g + join] : [0, 0, join + (cur.length ? '\n'.repeat(1 + Math.min(now[h.d]?.gap ?? 1, 3)) : '')]);
    }
  }
  return edits.sort((a, b) => a[0] - b[0]);
}
function edit(doc, edits) {
  let text = doc.text, memos = doc.memos;
  for (const [a, b, w] of [...edits].reverse()) {
    text = text.slice(0, a) + w + text.slice(b);
    memos = memos?.map(m => {
      if (m.start == null) return m;
      const r = moveRange([m.start, m.end], { p: a, oldEnd: b, newEnd: a + w.length });
      return r ? { ...m, start: r[0], end: r[1] } : { ...m, start: null, end: null, last: m.start };
    });
  }
  if (memos) memos = moveMemos(memos.map(m => m.start == null ? m : { ...m, quote: text.slice(m.start, m.end) }), text, text);
  return { text, ...(memos ? { memos } : {}) };
}

const nameOf = d => key(d.type === 'story' ? titleOf(d) : d.title || '제목 없음').replace(/[\s*#]+$/, '') || '제목 없음';
const headOf = d => (d.type === 'story' ? '작품' : d.type === 'chapter' ? '글' : d.kind) + ':' + nameOf(d);
const items = s => [s, ...KINDS.flatMap(k => S.list('card', cardsOf(s)).filter(c => c.kind === k)), ...S.list('chapter', s.id)];

const PART = 5e4;                                                     // 원고 문서 하나에 넣는 글자 수
const cache = new Map();
// 작품의 원고 문서들. 긴 작품은 AI가 다 읽을 수 있게 5만 자쯤마다 나눈다
export function manuscripts(s) {
  const all = items(s), sig = all.map(d => d.id + S.rec(d.id)?.rev).join();
  if (cache.get(s.id)?.sig === sig) return cache.get(s.id).parts;
  const size = d => (d.text || '').length, groups = [[]], whole = all.slice(1).reduce((n, d) => n + size(d), 0) <= PART * 1.2;
  let n = 0;
  for (const d of all.slice(1)) {
    const g = groups.at(-1), turn = d.type === 'chapter' && g.some(x => x.type === 'card');   // 긴 작품의 설정은 1번 문서에 따로 둔다
    if (!whole && g.length && (turn || n + size(d) > PART)) { groups.push([d]); n = size(d); } else { g.push(d); n += size(d); }
  }
  const title = titleOf(s), short = d => nameOf(d).slice(0, 18);
  const parts = groups.map((g, k) => {
    const range = g.length ? g[0].type === 'card' ? '설정' : g.length > 1 ? `${short(g[0])} ~ ${short(g.at(-1))}` : short(g[0]) : '';
    const where = groups.length > 1 ? ` 긴 작품이라 ${groups.length}개 문서로 나뉘어 있고, 이 문서는 ${k + 1}번(${range})입니다.` : '';
    const list = [s, ...g], text = [`[여백 원고] "${title}"의 글과 설정입니다.${where} 여기서 문장을 바로 고치면 여백 앱에도 반영됩니다. #으로 시작하는 제목 줄은 지우거나 바꾸지 말고, 새 글과 새 작품은 "여백 받은함" 문서에 적어 주세요.`,
      ...list.map(d => d.type === 'story' ? `# 작품: ${nameOf(d)}` : `## ${headOf(d).replace(':', ': ')}\n${guard(d.text)}`)].join('\n\n');
    const cut = sections(text), safe = cut.length === list.length && cut.every((p, i) => p.head === headOf(list[i]));
    return { name: groups.length > 1 ? `${title} 원고 ${k + 1} (${range})` : `${title} 원고`, text, hash: hash(text), sum: sum(text), safe, ids: list.map(d => d.id) };
  });
  cache.set(s.id, { sig, parts });
  return parts;
}

// 결과: { log } 또는 제목 줄이 망가져 나눌 수 없으면 { broken: true }
// ids: 기준 글의 제목 줄마다 어느 글이었는지. 같은 제목이 여럿이거나 앱에서 제목을 바꿨어도 맞는 글을 찾는다
export function merge(s, base, now, stamp, ids) {
  const B = sections(base), N = sections(now), log = [], from = 'inbox', tag = hash(s.id + stamp + sum(base));
  let n = 0;
  const pairs = [], extra = [];
  const other = N.length === B.length ? N.filter((x, i) => x.head !== B[i].head).length : 9;
  if (other <= 1) N.forEach((x, i) => pairs.push([B[i], x]));
  else {
    let j = 0;
    for (const x of N) if (j < B.length && x.head === B[j].head) pairs.push([B[j++], x]); else extra.push(x);
    if (j < B.length) return { broken: true, log };
  }
  const left = items(s), id = () => 'tw' + tag + (n++).toString(36);
  const aside = (name, text, why) => {
    const i = id();
    if (!S.get(i)) S.put({ id: i, type: 'chapter', storyId: s.id, title: `${name} (${why})`, text: text.trim(), memos: [], created: Date.now(), order: (S.list('chapter', s.id).at(-1)?.order || 0) + 1 }, from);
    log.push(`'${name} (${why})' 글로 따로 넣음`);
  };
  for (const [b, x] of pairs) {
    const at = ids?.length === B.length ? left.findIndex(d => d.id === ids[B.indexOf(b)]) : left.findIndex(d => headOf(d) === b.head);
    const doc = at < 0 ? null : S.get(left.splice(at, 1)[0].id);
    const moved = hunks(b.lines, x.lines).length > 0, renamed = b.head !== x.head && b.type === x.type && b.type !== '작품';
    if (b.type === '작품' || !moved && !renamed) continue;
    const label = b.type === '글' ? `글 '${b.name}'` : `${b.type} '${b.name}'`;
    if (!doc) { if (moved) aside(b.name, x.text, '원고 문서에서 고친 글'); continue; }
    if (renamed) { S.put({ ...S.get(doc.id), title: x.name }, from, true); if (s.single && b.type === '글') S.put({ ...S.get(s.id), title: x.name }, from, true); log.push(`${label} 제목을 '${x.name}'(으)로 바꿈`); }
    if (!moved || equal(lines(doc.text), x.lines)) continue;             // 앱에 이미 같은 글이 있다
    // 통째로 지워지거나 크게 줄었으면 원고를 덮지 않는다
    if (doc.text.length > 300 && x.text.trim().length < b.text.trim().length * .6 || CUT.test(x.text) && !CUT.test(b.text)) { if (x.text.trim()) aside(b.name, x.text, '확인 필요'); else log.push(`${label}이(가) 문서에서 지워졌지만 앱에는 그대로 둠`); continue; }
    const e = patch(doc.text, b.lines, x.lines);
    if (!e) { aside(b.name, x.text, '원고 문서에서 고친 글'); continue; }
    if (!e.length) continue;
    snapshot(doc, 'AI가 고치기 전', id(), from);
    S.put({ ...S.get(doc.id), ...edit(doc, e) }, from);
    log.push(`${label} ${e.length}곳 고침`);
  }
  const fresh = extra.filter(x => !items(s).some(d => headOf(d) === x.head && equal(lines(d.text || ''), x.lines)));
  if (fresh.length) log.push(...apply(`# 작품: ${titleOf(s)}\n` + fresh.map(x => `## ${x.type}: ${x.name}\n${x.text}`).join('\n')).log);
  return { log };
}
