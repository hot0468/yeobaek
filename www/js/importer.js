// 다른 곳에서 정리한 글(ChatGPT 답변 등)을 설정 카드나 글로 나눈다. 저장은 하지 않는다.
const KIND = [
  ['인물', /인물|캐릭터|주인공|조연|등장|character/i],
  ['장소', /장소|공간|지명|지역|location/i],
  ['줄거리', /줄거리|플롯|시놉시스|스토리|전개|사건|결말|타임라인|plot|synopsis/i],
  ['세계관', /세계관|세계|배경|규칙|용어|시대|역사|설정|world/i]
];
const guess = t => KIND.find(([, re]) => re.test(t))?.[0] || null;

const inline = s => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/`([^`]+)`/g, '$1')
  .replace(/\[([^\]]+)\]\((?:https?:)[^)]*\)/g, '$1').replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1$2');
const name = s => inline(s).replace(/^\s*(?:\d+[.)]\s*)/, '').replace(/[:：]\s*$/, '').trim();

export function clean(text) {
  const out = [];
  for (const l of text.split('\n')) {
    if (/^\s*\|\s*(항목|구분|분류)\s*\|/.test(l)) continue;
    if (/^\s*\|?[\s:|-]*-{3,}[\s:|-]*$/.test(l) && l.includes('|')) continue;              // 표 구분선
    if (/^\s*\|.*\|\s*$/.test(l)) {                                                         // 표의 한 줄
      const c = l.trim().slice(1, -1).split('|').map(x => inline(x).trim());
      out.push(c.length > 1 ? `${c[0]}: ${c.slice(1).filter(Boolean).join(', ')}` : c[0]);
      continue;
    }
    out.push(inline(l.replace(/^\s*>\s?/, '')).replace(/^(\s*)[*•]\s+/, '$1- ').replace(/\s+$/, ''));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// 제목(#)이나 한 줄 전체가 굵은 글씨인 줄을 기준으로 나눈다
function sections(raw) {
  const list = [{ level: 0, title: '', lines: [] }];
  let fence = false;
  for (const l of raw.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*```/.test(l)) { fence = !fence; continue; }
    const h = !fence && l.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*$/), b = !fence && l.match(/^\s*(?:\d+[.)]\s*)?\*\*([^*]+)\*\*\s*[:：]?\s*$/);
    if (h) list.push({ level: h[1].length, title: name(h[2]), lines: [] });
    else if (b) list.push({ level: 7, title: name(b[1]), lines: [] });
    else list.at(-1).lines.push(l);
  }
  return list.map(s => ({ ...s, body: s.lines.join('\n') }));
}

// "- **이름**: 설명"이 이어지면 이름마다 카드로 나눈다
function bullets(body) {
  const items = [], rest = [];
  for (const l of body.split('\n')) {
    const m = l.match(/^(?:[-*•]|\d+[.)])\s+\*\*([^*]+)\*\*\s*[:：(–—-]?\s*(.*)$/);
    if (m) items.push({ title: name(m[1]), lines: [m[2]] });
    else if (items.length) items.at(-1).lines.push(l.replace(/^ {2,4}/, ''));
    else rest.push(l);
  }
  return items.length > 1 && !clean(rest.join('\n')) ? items : null;
}
const FIELD = /^(이름|나이|외모|성격|말투|관계|직업|배경|특징|키|성별|목표|동기|비밀|과거|현재|능력|약점|취미|역할)$/;

export function toCards(raw) {
  const list = sections(raw), out = [], up = [];
  const add = (title, kind, text) => { text = clean(text); if (kind === '기타' && (text.match(/^(?:- )?(?:나이|성격|외모|말투|직업)\s*:/gm) || []).length) kind = '인물'; if (title || text) out.push({ kind, title: title || '제목 없음', text }); };
  list.forEach((s, i) => {
    if (!s.level) { if (clean(s.body) && list.length === 1) { const t = clean(s.body), f = t.split('\n')[0]; f.length <= 30 && t.includes('\n') ? add(f.replace(/^- /, ''), guess(f) || '기타', t.slice(f.length)) : add('', guess(t.slice(0, 40)) || '기타', t); } return; }
    // 카드 안의 소제목(나이, 성격…)은 카드로 떼지 않고 본문에 붙인다
    if (FIELD.test(s.title) && out.length && up.length && up.at(-1).level < s.level) {
      const c = out.at(-1), t = clean(s.body);
      c.text = (c.text + `\n${s.title}: ${t.includes('\n') ? '\n' : ''}${t}`).trim();
      return;
    }
    while (up.length && up.at(-1).level >= s.level) up.pop();
    const parent = up.findLast(u => u.kind)?.kind, own = guess(s.title), next = list[i + 1];
    const hasKids = next && next.level > s.level && !FIELD.test(next.title);
    // '작품 설정'처럼 전체를 묶는 제목은 종류로 치지 않는다
    const kind = parent || (hasKids && own === '세계관' && !/세계/.test(s.title) ? null : own);
    up.push({ level: s.level, kind });
    const items = bullets(s.body);
    if (items && !items.every(x => FIELD.test(x.title))) { for (const x of items) add(x.title, kind || '기타', x.lines.join('\n')); return; }
    if (hasKids && !clean(s.body)) return;
    add(s.title, kind || '기타', s.body);
  });
  return out;
}

// 소설 본문: 장면 나눔 줄은 살린다
export const cleanText = t => clean(t.replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, '＊')).replace(/^＊$/gm, '* * *').replace(/^(?:\* \* \*\s*)+|(?:\s*\* \* \*)+$/g, '').trim();

export function toChapters(raw) {
  const list = sections(raw).map(s => s.level === 7 ? { ...s, level: 0, bold: true } : s);
  const heads = list.filter(s => s.level), lv = [1, 2, 3, 4, 5, 6].find(n => heads.filter(s => s.level === n).length > 1) || heads[0]?.level;
  const out = [];
  const tidy = cleanText;
  for (const s of list) {
    if (lv && s.level === lv) out.push({ title: s.title, text: s.body });
    else if (s.level && s.level < lv) continue;                       // 작품 전체 제목
    else {
      const t = (s.title ? s.title + '\n' : '') + s.body;
      if (!out.length) { if (tidy(t)) out.push({ title: '', text: t }); } else out.at(-1).text += '\n' + t;
    }
  }
  // 첫 글 앞의 "정리해 드릴게요" 같은 짧은 인사말은 뺀다
  if (out.length > 1 && !out[0].title && tidy(out[0].text).length < 120) out.shift();
  return out.map(c => ({ title: c.title, text: tidy(c.text) })).filter(c => c.title || c.text);
}

export const looksLikeSettings = raw => {
  const c = toCards(raw);
  return c.length > 1 && c.filter(x => x.kind !== '기타').length >= c.length / 2 && !/^\s*#*\s*(?:제?\s*\d+\s*(?:장|화|편)|chapter)/im.test(raw);
};
