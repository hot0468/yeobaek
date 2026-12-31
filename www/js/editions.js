// 한 작품의 글 버전과 설정 버전.
// 글 버전은 작품 문서 하나씩이고 root가 같은 것끼리 한 작품이다. 설정 카드의 storyId는 설정 묶음의 id(처음 묶음은 root)다.
import * as S from './store.js';

export const root = s => s.root || s.id;
export const family = s => S.list('story').filter(x => root(x) === root(s)).sort((a, b) => a.created - b.created);
export const verName = s => s.ver || (s.root ? '새 버전' : '처음 버전');
export const titleOf = s => (s.title || '제목 없음') + (s.ver ? ` (${s.ver})` : '');

export const cardsOf = s => s.cards || root(s);
export const sets = s => [{ id: root(s), title: '기본 설정', first: true }, ...S.list('setver', root(s))];
export const setName = s => sets(s).find(x => x.id === cardsOf(s))?.title || '기본 설정';
export const usersOf = setId => S.list('story').filter(x => cardsOf(x) === setId);
// 카드가 속한 작품(버전이 여럿이면 가장 최근에 쓴 것)
export const ownerOf = d => d.type === 'card' ? usersOf(d.storyId)[0] : S.get(d.storyId);

export function newSet(s, title, copy) {
  const now = Date.now(), set = S.put({ id: S.uid(), type: 'setver', storyId: root(s), title, created: now, order: now });
  if (copy) for (const c of S.list('card', cardsOf(s))) S.put({ ...c, id: S.uid(), storyId: set.id, created: now });
  return set.id;
}
export function newVersion(s, ver, { copyText, copySet }) {
  const now = Date.now(), id = S.uid();
  S.put({ id, type: 'story', title: s.title, color: s.color, root: root(s), ver, cards: copySet ? newSet(s, `${ver} 설정`, true) : cardsOf(s), created: now, touched: now });
  if (copyText) for (const c of S.list('chapter', s.id)) S.put({ ...c, id: S.uid(), storyId: id, origin: S.originOf(c), memos: c.memos.map(m => ({ ...m })) }, 'local', true);
  return id;
}
