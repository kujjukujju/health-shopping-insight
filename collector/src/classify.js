// 상품명 키워드로 건강식품 여부와 세부 분류를 판별
// 위에서부터 먼저 맞는 분류가 적용됩니다. 키워드는 운영하면서 계속 보강하세요.
export const RULES = [
  ['ginseng',  /홍삼|인삼|흑삼|진생|녹용|사포닌|산삼/],
  ['probio',   /유산균|프로바이오틱스|프리바이오틱스|신바이오틱스|포스트바이오틱스|비피더스|장건강|락토바실|낙산균/],
  ['omega',    /오메가\s?3|오메가쓰리|크릴|rTG|알티지|혈행|EPA|DHA|코엔자임|코큐텐|나토키나제/i],
  ['joint',    /관절|MSM|엠에스엠|보스웰리아|글루코사민|초록입홍합|연골|뮤코다당|NAG|칼슘|비타민\s?D|뼈건강/i],
  ['collagen', /콜라겐|히알루론|엘라스틴|이너뷰티|세라마이드/],
  ['eye',      /루테인|지아잔틴|아스타잔틴|빌베리|눈건강|마리골드/],
  ['diet',     /다이어트|가르시니아|체지방|카테킨|시서스|락토페린|탄수컷|팻다운|슬림|BNR17/i],
  ['liver',    /밀크씨슬|실리마린|헛개|간건강|UDCA|우루소/i],
  ['vitamin',  /비타민|멀티비타|종합영양|미네랄|마그네슘|아연|철분|엽산|셀레늄/],
  ['juice',    /배즙|도라지|양배추즙|흑마늘|진액|흑염소|녹즙|ABC\s?주스|여주|노니|석류즙|양파즙|호박즙|건강즙|발효효소|효소|프로폴리스|스피루리나|클로렐라/i],
];

// 키워드가 맞아도 건강식품이 아닌 경우 (예: 비타민 샴푸, 홍삼 캔디는 포함 여부를 운영자가 결정)
const EXCLUDE = /샴푸|트리트먼트|크림|세럼|앰플|마스크팩|패치|화장품|선크림|로션|김치|만두|떡|비누|치약/;

// 판매처 분류가 명확히 건강(기능)식품이면 키워드가 없어도 포함 ('건강' 단독은 건강용품·기구도 섞여 있어 제외)
const HEALTH_SOURCE_CAT = /건강식품|건강기능/;
// 판매처 분류가 식품이 아닌 상품은 키워드가 맞아도 제외
const NON_FOOD_SOURCE_CAT = /가구|가전|침구|의류|이미용|생활용품|주방|패션|잡화|문화서비스|보험|여행|렌탈/;

/** @returns {string|null} 세부 분류 id, 건강식품이 아니면 null */
export function classify(title, sourceCategory = '') {
  const t = String(title || '');
  const sc = String(sourceCategory || '');
  if (EXCLUDE.test(t) || NON_FOOD_SOURCE_CAT.test(sc)) return null;
  for (const [id, re] of RULES) if (re.test(t)) return id;
  if (HEALTH_SOURCE_CAT.test(sc)) return 'etc';
  return null;
}
