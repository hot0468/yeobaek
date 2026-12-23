// 문장·문단 찾기와 메모 위치 추적
export function paragraphAt(t, pos) {
  const a = pos > 0 ? t.lastIndexOf('\n', pos - 1) + 1 : 0;
  let b = t.indexOf('\n', pos);
  if (b < 0) b = t.length;
  return trim(t, a, b);
}

export function sentenceAt(t, pos) {
  const p = paragraphAt(t, pos);
  if (!p) return null;
  const para = t.slice(p[0], p[1]);
  const re = /[.!?…。]+["'”’」』)\]]*(?=\s|$)/g;
  let a = 0, m;
  while ((m = re.exec(para))) {
    const b = m.index + m[0].length;
    if (p[0] + b >= pos) return trim(t, p[0] + a, p[0] + b);
    a = b;
  }
  return trim(t, p[0] + a, p[1]) || trim(t, p[0], p[1]);
}

export function trim(t, a, b) {
  while (a < b && /\s/.test(t[a])) a++;
  while (b > a && /\s/.test(t[b - 1])) b--;
  return a < b ? [a, b] : null;
}

// 바뀐 구간: 이전 글의 [p, oldEnd] → 새 글의 [p, newEnd]
export function diff(old, now, caret = now.length) {
  const min = Math.min(old.length, now.length);
  let s = 0;
  const maxS = Math.min(min, now.length - caret);
  while (s < maxS && old[old.length - 1 - s] === now[now.length - 1 - s]) s++;
  let p = 0;
  while (p < min - s && old[p] === now[p]) p++;
  while (s < min - p && old[old.length - 1 - s] === now[now.length - 1 - s]) s++;
  return { p, oldEnd: old.length - s, newEnd: now.length - s };
}

export function moveRange([a, b], { p, oldEnd, newEnd }) {
  const d = newEnd - oldEnd;
  if (b <= p) return [a, b];
  if (a >= oldEnd) return [a + d, b + d];
  if (a >= p && b <= oldEnd && !(a === p && b === oldEnd)) return null;
  const na = a <= p ? a : newEnd;
  const nb = b > oldEnd ? b + d : b === oldEnd ? newEnd : p;
  return na < nb ? [na, nb] : null;
}

// 글이 바뀔 때 메모를 따라 옮긴다. 원문이 사라지면 메모는 남기고, 원문이 돌아오면 다시 붙인다.
export function moveMemos(memos, old, now, caret) {
  const d = diff(old, now, caret);
  return memos.map(m => {
    if (m.start != null) {
      const r = moveRange([m.start, m.end], d);
      if (r) return { ...m, start: r[0], end: r[1], quote: now.slice(r[0], r[1]) };
      m = { ...m, start: null, end: null, last: m.start };
    }
    if (!m.quote) return m;
    let best = -1;
    for (let i = now.indexOf(m.quote); i >= 0; i = now.indexOf(m.quote, i + 1))
      if (best < 0 || Math.abs(i - m.last) < Math.abs(best - m.last)) best = i;
    return best < 0 ? m : { ...m, start: best, end: best + m.quote.length };
  });
}
