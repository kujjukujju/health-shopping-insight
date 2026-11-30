// 공영쇼핑 TV 편성표 수집기
// 공개 편성표 화면(https://www.gongyoungshop.kr/tvshopping/tvSchedule.do)이 사용하는
// 날짜별 편성 데이터(/tvshopping/selectScheduleSub.do)를 읽습니다.
// robots.txt: /tvshopping/ 경로는 허용, /api/ 경로는 금지 → /api/는 사용하지 않습니다.
import { politeFetch } from '../http.js';

const BASE = 'https://www.gongyoungshop.kr';
const IMG_BASE = 'https://img.publichs.com/ECMCFO/share/product';

const toIso = (dtm) => `${dtm.slice(0, 4)}-${dtm.slice(4, 6)}-${dtm.slice(6, 8)}T${dtm.slice(8, 10)}:${dtm.slice(10, 12)}`;

export const channel = 'gy';

/**
 * @param {string} ymd 'YYYYMMDD' (공영쇼핑 방송 기준일)
 * @returns {Promise<Array>} 방송 단위로 묶인 원본 레코드
 */
export async function fetchDay(ymd) {
  const res = await politeFetch(`${BASE}/tvshopping/selectScheduleSub.do`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `${BASE}/tvshopping/tvSchedule.do`,
    },
    body: new URLSearchParams({ brcStdDate: ymd }).toString(),
  });
  const json = await res.json();
  const list = Array.isArray(json?.prdList) ? json.prdList : [];

  // 한 방송(편성 ID)에 여러 구성 상품이 묶여 있으므로 방송 단위로 합친다
  const byShow = new Map();
  for (const p of list) {
    if (!p?.brcBgnDtm || !p?.brcEndDtm || !p?.prdNm) continue;
    const key = p.brcPgmSchdgId || p.brcBgnDtm;
    if (!byShow.has(key)) byShow.set(key, []);
    byShow.get(key).push(p);
  }

  const shows = [];
  for (const [key, prds] of byShow) {
    prds.sort((a, b) => Number(a.prdBrcSeq || 99) - Number(b.prdBrcSeq || 99));
    const main = prds[0];
    const prices = prds.map((p) => Number(p.prdPrc) || 0).filter(Boolean);
    const price = prices.length ? Math.min(...prices) : 0;
    const orig = Number(main.cnmerUprc) || price;
    shows.push({
      sourceId: `gy-${key}`,
      ch: channel,
      start: toIso(main.brcBgnDtm),
      end: toIso(main.brcEndDtm),
      title: main.prdNm,
      titles: prds.map((p) => p.prdNm),          // 분류 판단용 (구성 상품 전체)
      brand: main.brndNm || '',
      price,
      orig: orig > price ? orig : price,
      program: main.brcPgmNm || '',
      sourceCategory: main.prdLclsNm || '',
      productId: String(main.prdId || ''),
      url: main.prdId ? `${BASE}/goods/selectGoodsDetail.do?prdId=${main.prdId}` : '',
      img: main.imgUrl ? IMG_BASE + main.imgUrl : '',
      rerun: /녹화|앵콜|재방/.test(main.brcPgmNm || ''),
    });
  }
  return shows;
}
