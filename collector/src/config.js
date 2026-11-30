// 수집기 공통 설정
export const USER_AGENT =
  'Mozilla/5.0 (compatible; HealthShoppingInsightBot/1.0; +https://github.com/kujjukujju/health-shopping-insight)';
export const BOT_TOKEN = 'HealthShoppingInsightBot'; // robots.txt 그룹 매칭용

export const REQUEST_GAP_MS = 1500; // 같은 사이트 요청 간격 (robots Crawl-delay보다 길게)
export const PAST_DAYS = 2;   // 과거 며칠을 다시 수집할지 (확정 편성 갱신)
export const FUTURE_DAYS = 7; // 미래 며칠 편성을 수집할지
export const CHANGE_KEEP_DAYS = 14; // 변경 이력 보관 기간

// 페이지(index.html)의 CHANNELS id와 동일하게 유지
// aliases: 파일 입력에서 채널 이름이 다르게 적혀 있어도 인식하도록
export const CHANNEL_LIST = [
  { id: 'gs',  name: 'GS샵',              aliases: ['GS SHOP', 'GS홈쇼핑', 'gsshop'] },
  { id: 'cj',  name: 'CJ온스타일',         aliases: ['CJ오쇼핑', 'cjmall', 'CJ ONSTYLE'] },
  { id: 'hd',  name: '현대홈쇼핑',         aliases: ['hmall', '현대Hmall'] },
  { id: 'lt',  name: '롯데홈쇼핑',         aliases: ['lotteimall', '롯데아이몰'] },
  { id: 'ns',  name: 'NS홈쇼핑',           aliases: ['nsmall', 'NS몰'] },
  { id: 'hn',  name: '홈앤쇼핑',           aliases: ['hnsmall', '홈앤'] },
  { id: 'gy',  name: '공영쇼핑',           aliases: ['immall', '공영홈쇼핑'] },
  { id: 'cjp', name: 'CJ온스타일 플러스',   aliases: ['cjmallplus', 'CJ온스타일플러스', 'CJ오쇼핑 플러스'] },
  { id: 'gsm', name: 'GS MY SHOP',        aliases: ['gsmyshop', 'GS마이샵'] },
  { id: 'hdp', name: '현대홈쇼핑 플러스샵', aliases: ['hmallplus', '현대홈쇼핑+샵', '현대홈쇼핑플러스샵'] },
  { id: 'lto', name: '롯데OneTV',          aliases: ['lotteonetv', '롯데원티비'] },
  { id: 'kt',  name: 'KT알파쇼핑',         aliases: ['kshop', 'KT알파 쇼핑', 'K쇼핑'] },
  { id: 'ktp', name: 'KT알파쇼핑 TV플러스', aliases: ['kshopplus', 'KT알파 쇼핑 TV플러스'] },
  { id: 'ss',  name: '신세계라이브쇼핑',    aliases: ['ssgshop', '신세계쇼핑'] },
  { id: 'sk',  name: 'SK스토아',           aliases: ['bshop', 'SK Stoa'] },
  { id: 'ws',  name: 'W쇼핑',              aliases: ['wshop', 'W SHOPPING'] },
  { id: 'sn',  name: '쇼핑엔티',           aliases: ['shopnt', '쇼핑NT'] },
  { id: 'nsp', name: 'NS홈쇼핑 샵플러스',   aliases: ['nsmallplus', 'NS샵플러스'] },
];
export const CHANNELS = Object.fromEntries(CHANNEL_LIST.map((c) => [c.id, c.name]));

const key = (s) => String(s || '').toLowerCase().replace(/[\s_+\-·.()]/g, '');
const ALIAS = new Map();
for (const c of CHANNEL_LIST) for (const n of [c.id, c.name, ...c.aliases]) ALIAS.set(key(n), c.id);
/** 채널 이름/코드 → 채널 id (모르면 null) */
export const channelId = (name) => ALIAS.get(key(name)) || null;
