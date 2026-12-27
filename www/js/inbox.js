// 받은함에 들어온 내용을 작품에 넣는다. 원래 글을 바꿀 때는 언제나 고치기 전 글을 '이전 글'에 남긴다.
import * as S from './store.js';
import { titleOf, cardsOf, verName } from './editions.js';
import { toCards, toChapters, looksLikeSettings, clean, cleanText } from './importer.js';
import { moveMemos } from './text.js';
import { snapshot } from './versions.js';

export const KINDS = ['인물', '장소', '세계관', '줄거리', '기타'];
export const HEAD = /^\s{0,3}(#{1,6})\s*\**\s*(작품|단편|글|이어쓰기|부분수정|메모|순서|인물|장소|세계관|줄거리|기타)\s*[:：]\s*(.+?)\s*\**\s*#*\s*$/;
const PART = /^\s*(?:#{1,6}\s*)?\**[[【]?\s*(원문|수정|메모)\s*[\]】]?\**\s*[:：]?\**\s*(.*)$/;
const norm = t => (t || '').normalize('NFC').replace(/[\s"'“”‘’「」『』<>《》〈〉]/g, '').toLowerCase();

// 사용법. 문서 맨 위에 적어 두면 AI가 문서를 열었을 때 형식을 알 수 있다.
// 제목을 아직 안 붙인 작품도 AI가 부를 수 있게 한다
export { titleOf };
// 버전까지 적은 이름이 먼저고, 작품 이름만 적었으면 가장 최근에 쓴 버전
export const findStory = name => S.list('story').find(s => norm(titleOf(s)) === norm(name)) || S.list('story').find(s => norm(`${s.title} (${verName(s)})`) === norm(name)) || S.list('story').find(s => norm(s.title || '제목 없음') === norm(name));
export const GUIDE = [
  '이 문서는 새 글과 새 작품을 넣는 곳입니다. 이미 있는 글과 설정을 고칠 때는 여기 말고 "원고"로 끝나는 문서에서 그 문장을 바로 고치세요.',
  '이 안내 줄들은 지우지 말고, 맨 아래에 이어서 쓰세요. 여백 앱이 읽고 작품에 자동으로 넣은 뒤 비웁니다.',
  '맨 앞에 "# 작품: 작품 제목"을 쓰고, 아래 제목 가운데 맞는 것을 골라 그 밑에 내용을 씁니다. 제목은 "원고" 문서에 적힌 그대로 써야 합니다.',
  '한 편으로 끝나는 글은 "# 작품" 대신 "# 단편: 제목"을 쓰고 바로 아래에 본문 전문을 씁니다. 설정이 있으면 그 뒤에 이어서 씁니다.',
  '"## 글: 제목"은 새 글을 넣거나 같은 제목의 글 전체를 바꿉니다. 바꿀 때는 줄이거나 생략하지 말고 전문을 씁니다. 본문 첫 줄에 제목을 다시 쓰지 않습니다.',
  '고치기 전 글은 앱이 따로 남기므로 "수정 전", "백업" 같은 사본 글을 만들지 않습니다.',
  '"## 이어쓰기: 글 제목"은 그 글 끝에 붙입니다.',
  '"## 부분수정: 글 제목"은 아래에 "### 원문"과 "### 수정"을 짝지어 여러 번 쓸 수 있습니다. 원문은 글에 있는 그대로 옮깁니다.',
  '"## 메모: 글 제목"은 아래에 "### 원문"과 "### 메모"를 짝지어 씁니다. 본문은 바뀌지 않고 그 문장에 메모가 붙습니다.',
  '"## 순서: 기준 글 제목" 아래에 옮길 글의 정확한 제목을 한 줄에 하나씩 원하는 순서로 쓰면 기준 글 바로 뒤로 옮깁니다. 맨 앞으로 옮길 때는 "## 순서: 맨 앞"을 씁니다.',
  '순서 변경은 "# 작품: 작품 제목"과 "## 순서: 기준 글 제목"만 따로 넣습니다. 글과 메모는 그대로 두고, 목록에 없는 글의 상대적인 순서도 유지합니다.',
  '"## 인물: 이름", "## 장소: 이름", "## 세계관: 이름", "## 줄거리: 이름", "## 기타: 이름"은 설정 카드를 만들거나 같은 이름의 카드를 바꿉니다.'
];

// 본문 첫 줄에 제목을 한 번 더 적어 보낸 경우 그 줄을 뺀다. "096. 넥타이"를 "넥타이"로만 적어도 같은 제목으로 본다
const bare = t => norm(t).replace(/^[#*\s]+|[*]+$/g, '').replace(/[.,:：()[\]\-–—]/g, '');
export function withoutTitle(title, body) {
  const m = body.match(/^\s*([^\n]+)(?:\n|$)/);
  if (!m || !title) return body;
  const line = bare(m[1]), full = bare(title), rest = body.slice(m[0].length).trimStart();
  return rest && line && (line === full || line === full.replace(/^\d+(?:화|장|편)?/, '') || line.replace(/^\d+(?:화|장|편)?/, '') === full) ? rest : body;
}

export function parse(raw) {
  const out = [{ type: null, level: 0, lines: [] }];
  for (const l of raw.replace(/\r\n?/g, '\n').split('\n')) {
    const m = l.match(HEAD), cur = out.at(-1);
    if (m && !((cur.type === '메모' || cur.type === '부분수정') && m[1].length > cur.level && m[2] === '메모')) out.push({ type: m[2], level: m[1].length, name: m[3].replace(/\*\*/g, '').trim(), lines: [] });
    else cur.lines.push(l);
  }
  return out.map(b => ({ ...b, body: b.lines.join('\n').trim() })).filter(b => b.type || b.body);
}
function pairs(body, key) {
  const out = [];
  let cur = null, at = null;
  for (const l of body.split('\n')) {
    const m = l.match(PART);
    if (m && (m[1] === '원문' || m[1] === key) && (/^\s*#/.test(l) || !m[2] || /[:：]/.test(l))) {
      if (m[1] === '원문') out.push(cur = { from: [], to: [] });
      at = m[1] === '원문' ? 'from' : 'to';
      if (cur && m[2]) cur[at].push(m[2]);
    } else if (cur) cur[at].push(l);
  }
  return out.map(p => ({ from: cleanText(p.from.join('\n')), to: cleanText(p.to.join('\n')) })).filter(p => p.from);
}
// 줄바꿈이나 따옴표 모양이 달라도 원문을 찾는다. 한 곳에서만 나올 때만 돌려준다.
export function locate(text, quote) {
  const src = quote.trim().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/["“”]/g, '["“”]').replace(/['‘’]/g, "['‘’]").replace(/…|\\\.\\\.\\\./g, '(?:…|\\.\\.\\.)')).join('\\s+');
  if (!src) return null;
  const all = [...text.matchAll(new RegExp(src, 'g'))];
  return all.length === 1 ? [all[0].index, all[0].index + all[0][0].length] : null;
}
export const CUT = /\(?\s*(?:중략|이하\s*(?:동일|생략)|나머지는?\s*(?:동일|그대로)|기존과\s*동일)\s*\)?/;
export const hash = t => { let a = 5381, b = 52711; for (let i = 0; i < t.length; i++) { a = (a * 33) ^ t.charCodeAt(i); b = (b * 31) ^ t.charCodeAt(i); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

export function pickStory(raw) {
  const list = S.list('story'), own = list.filter(s => s.id !== 'guide'), named = parse(raw).find(b => b.type === '작품' || b.type === '단편');
  if (named) return { story: findStory(named.name), name: named.name };
  return own.length === 1 ? { story: own[0] } : { ask: true };
}

// 순서 변경은 별도의 받은함 명령이다. 모든 제목을 먼저 검증하고,
 // 하나라도 찾지 못하거나 중복되면 글을 만들거나 바꾸지 않는다.
function arrange(blocks) {
  const fail = error => ({ error, log: [] });
  if (blocks.length !== 2 || blocks[0].type !== '작품' || blocks[0].body || blocks[1].type !== '순서') return fail('순서 변경은 작품 제목 줄과 순서 명령만 따로 적어 주세요.');
  const story = findStory(blocks[0].name);
  if (!story) return fail(`작품 '${blocks[0].name}'을 찾지 못했습니다.`);
  const spec = blocks[1], key = title => (title || '').normalize('NFC').trim();
  const names = spec.body.split('\n').map(l => l.trim().replace(/^[-•]\s+/, '')).filter(Boolean);
  if (!names.length) return fail('옮길 글 제목을 한 줄에 하나씩 적어 주세요.');
  const chapters = S.list('chapter', story.id);
  const resolve = name => chapters.filter(c => key(c.title || '제목 없음') === key(name));
  const matches = [], ids = new Set();
  for (const name of names) {
    const found = resolve(name);
    if (found.length !== 1) return fail(found.length ? `글 제목 '${name}'이 여러 개입니다. 제목을 구분해 주세요.` : `글 '${name}'을 찾지 못했습니다.`);
    const c = found[0];
    if (ids.has(c.id)) return fail(`글 '${name}'이 목록에 두 번 있습니다.`);
    ids.add(c.id); matches.push(c);
  }
  let anchor = null;
  if (key(spec.name) !== '맨 앞') {
    const found = resolve(spec.name);
    if (found.length !== 1) return fail(found.length ? `기준 글 '${spec.name}'이 여러 개입니다.` : `기준 글 '${spec.name}'을 찾지 못했습니다.`);
    anchor = found[0];
    if (ids.has(anchor.id)) return fail('기준 글을 옮길 목록에 함께 넣을 수 없습니다.');
  }
  const rest = chapters.filter(c => !ids.has(c.id)), at = anchor ? rest.findIndex(c => c.id === anchor.id) + 1 : 0;
  const ordered = [...rest.slice(0, at), ...matches, ...rest.slice(at)];
  if (ordered.every((c, i) => c.id === chapters[i].id)) return { log: ['이미 지정한 순서입니다.'], story: story.id };
  ordered.forEach((c, i) => {
    if (c.order !== i + 1) S.put({ ...S.get(c.id), order: i + 1 }, 'inbox', true);
  });
  return { log: [`글 ${matches.length}편의 순서를 바꿈`], story: story.id };
}

// 결과: { ask: true }이면 어느 작품인지 알 수 없어 아무것도 하지 않은 것이다
export function apply(raw, now = Date.now()) {
  const blocks = parse(raw);
  if (blocks.some(b => b.type === '순서')) return arrange(blocks);
  const pick = pickStory(raw);
  if (pick.ask) return { ask: true };
  const key = hash(raw), log = [];
  let n = 0;
  // 두 기기가 동시에 처리해도 같은 문서가 되도록 내용에서 id를 만든다
  const id = () => 'in' + key + (n++).toString(36);
  const put = d => S.put(d, 'inbox');
  const make = d => { const i = id(); if (!S.get(i)) put({ id: i, created: now, ...d }); return S.get(i); };
  let story = pick.story;
  const enter = name => { story = findStory(name); if (story) return; log.push(`작품 '${name}' 만듦`); story = make({ type: 'story', title: name, color: ['쪽', '연지', '치자', '쑥', '먹', '가지', '하늘', '살구'][S.list('story').length % 8], touched: now }); };
  const next = type => (S.list(type, type === 'card' ? cardsOf(story) : story.id).at(-1)?.order || 0) + 1;
  const keep = d => snapshot(d, 'AI가 고치기 전', id(), 'inbox');
  const chapter = name => S.list('chapter', story.id).find(c => norm(c.title) === norm(name));
  const add = (title, text) => { make({ type: 'chapter', storyId: story.id, title, text, memos: [], order: next('chapter') }); log.push(`글 '${title || '제목 없음'}' 추가`); };
  const change = (c, text, what) => {
    if (text === c.text) return;
    keep(c);
    put({ ...S.get(c.id), text, memos: moveMemos(c.memos, c.text, text, text.length) });
    log.push(`글 '${c.title}' ${what}`);
  };
  const card = (kind, title, text, append) => {
    const old = S.list('card', cardsOf(story)).find(c => c.kind === kind && norm(c.title) && norm(c.title) === norm(title));
    if (!old) { make({ type: 'card', storyId: cardsOf(story), kind, title, text, order: next('card') }); log.push(`${kind} '${title}' 추가`); return; }
    if (append ? old.text.includes(text) : old.text === text) return;
    keep(old);
    put({ ...S.get(old.id), text: append ? (old.text.trimEnd() + '\n\n' + text).trim() : text });
    log.push(`${kind} '${title}' ${append ? '덧붙임' : '바꿈'}`);
  };
  const lost = (name, what, list) => { add(`${name} (넣지 못한 ${what})`, list.map(p => `원문: ${p.from}\n\n${what}: ${p.to}`).join('\n\n* * *\n\n')); };

  for (const b of parse(raw)) {
    if (b.type === '단편') {                                             // 한 편짜리: 작품과 글의 제목이 같다
      const t = withoutTitle(b.name, cleanText(b.body)), had = !!findStory(b.name);
      enter(b.name);
      if (!had) { put({ ...S.get(story.id), single: true }); story = S.get(story.id); }
      const c = S.list('chapter', story.id)[0];
      if (!t) continue;
      if (!c) { make({ type: 'chapter', storyId: story.id, title: b.name, text: t, memos: [], order: 1 }); if (had) log.push(`글 '${b.name}' 추가`); }
      else if (CUT.test(t) && !CUT.test(c.text) || c.text.length > 300 && t.length < c.text.length * .6) add(`${b.name} (확인 필요)`, t);
      else change(c, t, '바꿈');
      continue;
    }
    if (b.type === '작품') { enter(b.name); if (!b.body) continue; }
    if (!story) continue;
    if (!b.type || b.type === '작품') {
      if (looksLikeSettings(b.body)) toCards(b.body).forEach(c => card(c.kind, c.title, c.text, true));
      else if (b.type || parse(raw).length === 1) toChapters(b.body).forEach(c => add(c.title, withoutTitle(c.title, c.text)));
      continue;                                                       // 형식 앞의 인사말은 넣지 않는다
    }
    if (KINDS.includes(b.type)) { const t = clean(b.body); if (t) card(b.type, b.name, t); continue; }
    const c = chapter(b.name);
    if (b.type === '글' || b.type === '이어쓰기') {
      const t = withoutTitle(b.name, cleanText(b.body));
      if (!t) continue;
      if (!c) add(b.name, t);
      else if (b.type === '이어쓰기') { if (!c.text.trimEnd().endsWith(t)) change(c, c.text.trimEnd() + '\n\n' + t, '이어 씀'); }
      // AI가 중간을 생략하고 보낸 글로 원고를 덮어쓰지 않는다
      else if (CUT.test(t) && !CUT.test(c.text) || c.text.length > 300 && t.length < c.text.length * .6) { if (!chapter(`${c.title} (확인 필요)`)) add(`${c.title} (확인 필요)`, t); }
      else change(c, t, '바꿈');
      continue;
    }
    const what = b.type === '메모' ? '메모' : '수정', list = pairs(b.body, what), miss = [];
    if (!c) { if (list.length) lost(b.name, what, list); continue; }
    let text = c.text, memos = c.memos, done = 0;
    for (const p of list) {
      const r = locate(text, p.from);
      if (!r) { if (!(what === '수정' && p.to && locate(text, p.to))) miss.push(p); continue; }
      if (what === '메모') {
        if (!p.to || memos.some(m => m.start === r[0] && m.end === r[1] && m.text === p.to)) continue;
        memos = [...memos, { id: 'm' + key + (n++).toString(36), start: r[0], end: r[1], quote: text.slice(...r), text: p.to }];
      } else {
        const t = text.slice(0, r[0]) + p.to + text.slice(r[1]);
        memos = moveMemos(memos, text, t, r[0] + p.to.length);
        text = t;
      }
      done++;
    }
    if (done) {
      if (what === '수정') keep(c);
      put({ ...S.get(c.id), text, memos });
      log.push(`글 '${c.title}' ${what === '메모' ? `메모 ${done}개 붙임` : `${done}곳 고침`}`);
    }
    if (miss.length) lost(c.title, what, miss);
  }
  if (story) put({ ...S.get(story.id), touched: now });
  return { log, story: story?.id };
}
