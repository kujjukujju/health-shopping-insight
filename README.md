# ShopCast Health — 건강식품 홈쇼핑 방송 인사이트

건강식품 홈쇼핑 방송의 **편성표 · 방송 통계 · 종합 인사이트**를 보여주는 정적 웹사이트와 자동 수집기입니다.

- 사이트: `index.html` 하나 (GitHub Pages로 호스팅)
- 수집기: `collector/` (Node.js 20+, 외부 패키지 없음)
- 자동 실행: `.github/workflows/collect.yml` (GitHub Actions, 3시간마다)
- 데이터: `data/manifest.json`, `data/days/YYYY-MM-DD.json` (수집기가 생성·커밋)

```
GitHub Actions (3시간마다)
  └─ collector: 공개 편성표 수집 + imports/*.csv 읽기
       └─ 상품명 키워드로 건강식품·세부 분류 판별
            └─ data/*.json 커밋 → GitHub Pages의 index.html이 읽어서 표시
```

## 처음 설정 (1회)

1. 이 저장소의 **Settings → Pages**에서 Source를 `Deploy from a branch`, Branch를 `main` / `/(root)`로 저장합니다.
   몇 분 뒤 `https://<계정>.github.io/health-shopping-insight/`에서 사이트가 열립니다.
2. **Settings → Actions → General → Workflow permissions**를 `Read and write permissions`로 설정합니다. 수집 결과를 커밋하려면 쓰기 권한이 필요합니다.
3. **Actions** 탭에서 `편성 데이터 수집` → `Run workflow`로 첫 수집을 실행합니다.

## 채널별 수집 방식

자동 수집은 **robots.txt가 허용하는 공개 편성표만** 대상으로 합니다. 수집기는 요청할 때마다 robots.txt를 다시 확인하고, 허용되지 않으면 요청하지 않습니다. 같은 사이트에는 1.5초 이상 간격을 두고 요청합니다.

| 채널 | 방식 | 근거 (2026-11-30 확인) |
|---|---|---|
| 공영쇼핑 | **자동** | robots.txt에서 `/tvshopping/` 경로 허용 (`/api/`는 금지라 사용하지 않음) |
| NS홈쇼핑 | CSV | 웹은 허용하지만 편성 데이터를 주는 API 서버(`mapi.nsmall.com`)가 `Disallow: /` |
| CJ온스타일, 현대홈쇼핑, 롯데홈쇼핑, 홈앤쇼핑, SK스토아 | CSV | robots.txt `Disallow: /` (일반 수집 프로그램 전체 금지) |
| GS샵 | CSV | robots.txt 조회부터 403 차단 |
| 신세계라이브쇼핑, KT알파쇼핑, 쇼핑엔티, W쇼핑 | CSV | 확인하지 못함. 허용 여부를 확인한 뒤 수집 모듈 추가 가능 |

robots.txt와 이용약관은 바뀔 수 있으니 주기적으로 다시 확인하세요. 금지된 채널의 데이터는 홈쇼핑사 제휴(상품 피드)나 유료 데이터 제공사를 통해 받는 방식을 권장합니다.

## CSV로 데이터 추가하기

`imports/` 폴더에 `.csv` 파일(UTF-8)을 올리면 다음 수집 때 반영됩니다. `main`에 push하면 즉시 실행됩니다.
`_`로 시작하는 파일(예: `_template.csv`)은 무시합니다.

| 열 | 필수 | 설명 |
|---|---|---|
| `channel` | ✔ | 채널명(`GS샵`) 또는 id(`gs`, `cj`, `hd`, `lt`, `ns`, `hn`, `gy`, `sk`, `kt`, `ss`, `sn`, `ws`) |
| `date` | ✔ | 방송일 `YYYY-MM-DD` |
| `start`, `end` | ✔ | `HH:MM`. 자정을 넘기면 `25:10`처럼 써도 됩니다. |
| `title` | ✔ | 상품명. 이 이름으로 건강식품 여부를 판별합니다. |
| `brand` |  | 브랜드 |
| `price`, `orig_price` |  | 판매가, 정상가 (원). 정상가가 있으면 할인율을 계산합니다. |
| `category` |  | 세부 분류 id를 직접 지정 (`ginseng`, `probio`, `omega`, `joint`, `collagen`, `vitamin`, `eye`, `diet`, `liver`, `juice`, `etc`) |
| `url` |  | 상품 페이지 (https만) |
| `rerun` |  | 재방송이면 `Y` |
| `sales` |  | 추정 매출(억원). 계약 데이터가 있을 때만 쓰세요. 값이 하나라도 있으면 통계가 매출 기준으로 바뀝니다. |

CSV 파일은 해당 채널 데이터의 원본으로 취급합니다. 파일에서 행을 지우면 다음 수집 때 사이트에서도 사라집니다.

## 건강식품 판별 규칙

`collector/src/classify.js`의 키워드 목록으로 판별합니다. 위에서부터 먼저 맞는 세부 분류가 적용됩니다.

- 홍삼/인삼, 유산균/장건강, 오메가3/혈행, 관절/뼈, 콜라겐/이너뷰티, 눈건강, 다이어트/체지방, 간건강, 비타민/미네랄, 건강즙/진액
- 화장품·김치처럼 키워드가 겹치는 상품은 `EXCLUDE`로 제외하고, 판매처 분류가 가전·의류처럼 식품이 아니면 제외합니다.
- 잘못 분류된 상품이 보이면 키워드를 추가하거나 빼면 됩니다. 다음 수집부터 반영됩니다.

## 통계 지표

공개 편성표에는 매출 정보가 없습니다. 그래서 데이터에 `sales`가 없으면 통계와 인사이트는 **방송 시간**(편성 분량)을 기준으로 계산하고, 사이트 상단에 그 사실을 표시합니다. 매출 데이터를 연동하면 자동으로 **추정 매출** 기준으로 바뀝니다.

"신규 론칭"은 수집 이력에서 처음 등장한 상품입니다. 이력이 7일 이상 쌓인 뒤부터 판정합니다.

## 로컬에서 실행

```bash
node collector/src/index.js --dry-run   # 저장 없이 수집 결과만 확인
node collector/src/index.js             # data/ 갱신
python3 -m http.server 8000             # http://localhost:8000 에서 사이트 확인
```

`index.html`을 파일로 직접 열거나 `data/`가 없으면 샘플 데이터로 표시됩니다(상단에 안내가 나옵니다).

## 새 채널 수집 모듈 추가

1. 해당 사이트의 robots.txt와 이용약관에서 편성표 경로의 수집이 허용되는지 확인합니다.
2. `collector/src/adapters/gongyoung.js`를 참고해 `channel`과 `fetchDay(ymd)`를 내보내는 모듈을 만듭니다. 요청은 반드시 `politeFetch`로 보내세요.
3. `collector/src/index.js`의 `AUTO_ADAPTERS`에 추가합니다.
