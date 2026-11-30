// 수집기 공통 설정
export const USER_AGENT =
  'Mozilla/5.0 (compatible; HealthShoppingInsightBot/1.0; +https://github.com/kujjukujju/health-shopping-insight)';
export const BOT_TOKEN = 'HealthShoppingInsightBot'; // robots.txt 그룹 매칭용

export const REQUEST_GAP_MS = 1500; // 같은 사이트 요청 간격 (robots Crawl-delay보다 길게)
export const PAST_DAYS = 2;   // 과거 며칠을 다시 수집할지 (확정 편성 갱신)
export const FUTURE_DAYS = 7; // 미래 며칠 편성을 수집할지

// 페이지(index.html)의 CHANNELS id와 동일하게 유지
export const CHANNELS = {
  gs: 'GS샵', cj: 'CJ온스타일', hd: '현대홈쇼핑', lt: '롯데홈쇼핑', ns: 'NS홈쇼핑',
  hn: '홈앤쇼핑', gy: '공영쇼핑', sk: 'SK스토아', kt: 'KT알파쇼핑',
  ss: '신세계라이브쇼핑', sn: '쇼핑엔티', ws: 'W쇼핑',
};
