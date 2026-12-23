// 이전 글. 하루의 첫 고침 전, 오래 쉬었다 고치기 전, AI나 모두 바꾸기가 글을 바꾸기 전에 남긴다.
import * as S from './store.js';

export const versions = ref => S.all().map(r => r.doc).filter(d => d.type === 'version' && d.ref === ref && !d.purged).sort((a, b) => b.at - a.at);
const day = t => new Date(t).toDateString();

export function snapshot(doc, why, id = S.uid(), from = 'local') {
  if (!doc.text?.trim() || doc.storyId === 'guide' || S.get(id)) return;
  const old = versions(doc.id);
  if (old[0]?.text === doc.text) return;
  S.put({ id, type: 'version', ref: doc.id, storyId: doc.storyId, title: doc.title, text: doc.text, ...(doc.memos ? { memos: doc.memos } : {}), at: doc.updated || Date.now(), why }, from);
  // 최근 10개와 그 전은 하루 하나씩, 모두 20개까지 둔다
  const days = new Set(), all = versions(doc.id);
  all.forEach((v, i) => {
    const extra = i >= 10 && days.has(day(v.at));
    days.add(day(v.at));
    if (extra || i >= 20) S.put({ id: v.id, type: 'version', ref: v.ref, purged: true, deleted: true }, from);
  });
}
// 직접 고치기 시작할 때
export function beforeEdit(doc) {
  const last = versions(doc.id)[0], now = Date.now();
  if (!last || day(last.at) !== day(now) || now - doc.updated > 18e5) snapshot(doc, '직접 고치기 전');
}
