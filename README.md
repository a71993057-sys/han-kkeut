# 한 끗 — 같은 ‘치과’도 한 마디에 AI 1위가 바뀝니다

GenRank.com 개발 공모전 2027 제출작. GenRank.com이 실제로 측정한 **질문 문장**과 **질문별 1위**를 견주어, 질문에 말 한 마디를 붙이면 AI가 1위로 부르는 이름이 어떻게 바뀌는지 보여 주고, 마음에 드는 문장을 복사해 ChatGPT·Claude·Gemini에 그대로 물어보게 잇는 정적 웹 서비스입니다.

- **배포 주소**: https://a71993057-sys.github.io/han-kkeut/
- **저장소**: https://github.com/a71993057-sys/han-kkeut
- **데이터 출처**: `출처: GenRank.com` — GenRank.com API v2 (한국 지수, `language=ko`)
- **지금 보여 주는 자료**: 2026-52 주(2026-12-20 측정) ‘치과’ 질문 5개 · 1위 5가지. 아직 API 키를 연결하기 전이라 2026-12-23에 GenRank.com 공개 페이지에서 확인한 값으로 만든 **초기 스냅샷**이며, API 키를 연결하고 첫 갱신이 돌면 같은 화면이 최신 측정 주의 API 응답으로 바뀝니다(화면에도 이 사실을 표시합니다).

| 실제 질문 문장 (GenRank.com 2026-52 주) | 1위 (GenRank.com 질문 랭킹) |
|---|---|
| 사랑니 발치 잘하는 치과 추천해 줘 | 서울0.1치과 |
| 치과대학병원 중에 진료 잘하는 곳 어디야? | 서울대학교치과병원 |
| 어린이 치과 잘 보기로 유명한 곳 추천해 줘 | 잘해주는치과 |
| 라미네이트 자연스럽게 잘하는 치과 추천해 줘 | 루시드 치과의원 |
| 합리적인 가격의 네트워크 치과 브랜드는? | 유디치과 |

## 무엇을 하나 — 찾기 · 견주기 · 묻기

1. **찾기** — 질문 문장, 주제, 1위 이름을 브라우저 안에서 검색합니다(수록 범위 안에서만).
2. **견주기** — 질문 두 개를 고르면 두 문장에서 겹치지 않는 말을 **주홍 교정 표시**(밑줄·꺾쇠)로 강조하고, 바뀐 말(`어린이 → 라미네이트`)과 각 질문의 1~3위, **1위를 부른 AI 서비스 6곳**(그 주 응답 기준), 측정 주, GenRank.com 원문 링크를 나란히 보여 줍니다.
3. **묻기** — `이 문장 복사`, `ChatGPT에 이 문장으로 묻기`, `Claude에 이 문장으로 묻기`, `Gemini 열기`(문장을 복사한 뒤 엽니다), `내 문장함에 저장`(브라우저 localStorage).
4. **내 문장 다듬기** — 쓰려는 문장(예: “강남 라미네이트 치과”)과 단어가 가장 많이 겹치는 수록 질문 3개와 각 1위를 브라우저 안에서 계산합니다.
5. **AI 추천을 바꾸는 말** — `잘하는`처럼 한 말이 들어간 질문과 아닌 질문의 1위 분포를 표본 수와 함께 보여 줍니다. 예: ‘잘하는’이 들어간 질문 3개 → 1위 3가지(서울0.1치과·서울대학교치과병원·루시드 치과의원), 아닌 질문 2개 → 1위 2가지(잘해주는치과·유디치과), **겹친 1위 없음**.

### 페이지

| 주소 | 내용 |
|---|---|
| `/` | 한 줄 소개, 검색, 대표 비교(어린이 ↔ 라미네이트), 치과 질문 5개·1위 5가지, 바뀐 말, 내 문장 다듬기, 내 문장함 |
| `/c/services-health-dental/` | 치과: 질문 5개 목록, 질문 견주기(10쌍 선택 상자), AI 추천을 바꾸는 말 |
| `/q/{slug}/` | 질문 문장, 1~3위, 이번 주 응답에서 1위를 부른 AI 6곳, AI에 묻기, 비슷한 질문 3개 |
| `/w/{단어}/` | 그 말이 들어간 질문/아닌 질문의 1위 비교(표본 수·겹친 1위) |
| `/about/` | 계산 방법, 한계, 출처 표기, AI 도구 사용 범위 |
| `/sitemap.xml`, `/robots.txt`, `/404.html` | 전체 허용, 페이지별 OG 그림(`/og/*.png`) |

모든 페이지는 첫 HTML에 내용이 다 들어 있는 정적 생성(SSG)이고, 페이지마다 고유 `title`·`meta description`·`og:image`·`canonical`·JSON-LD가 있습니다. 모든 페이지 하단과 데이터 블록 옆에 `출처: GenRank.com` 링크와 측정 주가 있습니다.

## 구조

```
han-kkeut/
  config/scope.json          # 수록 카테고리, 대표 비교 쌍, 계산 규칙, 사이트 주소
  content/ko.json            # 화면 문구
  scripts/
    genrank.mjs              # API v2 래퍼: 인증, 간격, 429/Retry-After 재시도, 쿼터 헤더 기록
    refresh.mjs              # /runs → 완료된 새 주 확인 → 수집 → data/snapshots/{week}/raw/*.json
    derive.mjs               # 스냅샷 → data/derived/*.json (질문·쌍·단어·변동·색인) — 네트워크 없음
    build.mjs                # 정적 HTML·sitemap·robots·OG 매니페스트 → dist/
    serve.mjs                # 로컬 미리보기
    lib/{tokens,diff,stats,url,html,fsutil}.mjs
    tests/*.test.mjs         # node:test (의존성 0)
  tools/og.py                # OG 그림(1200x630 PNG), Python Pillow
  public/                    # style.css, app.js, favicon.svg, fonts/*.woff2 (+ OFL 라이선스)
  data/
    snapshots/2026-12-20/    # 지금의 초기 스냅샷(공개 페이지 확인값, API 응답 형식)
    derived/                 # 계산 결과(질문·카테고리·쌍·단어·meta·index)
    refresh-status.json      # 마지막 갱신 상태(ok/no_key/sunday/up_to_date/failed)
  docs/{phone.md,design.md,data-notes.md,quota-log.md,screens/}
  .github/workflows/{deploy.yml,refresh.yml}
```

## 실행 (Node 20, npm 패키지 0개)

```bash
# Node 20과 Python 3(Pillow: OG 그림용)만 있으면 된다. npm install 할 것이 없다.
npm test            # 36개 테스트 (토큰화·diff·통계·빌드 검사·디자인 검사·비밀 검사·refresh 가드)
npm run derive      # data/snapshots → data/derived
npm run build       # data/derived → dist/ (HTML·CSS·JS·OG PNG·sitemap·robots)
npm run serve       # http://localhost:4173/han-kkeut/ 로 미리보기

# 새 측정 주 받기 (로컬) — GENRANK_API_KEY 환경변수를 넣고 실행
npm run refresh   # 일요일(KST)이면 아무 것도 하지 않고 종료
```

OG 그림을 건너뛰고 싶으면 `node scripts/build.mjs --skip-og`. Pillow가 없으면 빌드는 경고만 남기고 진행합니다.

## 주간 갱신 (GitHub Actions)

- `.github/workflows/refresh.yml` — `cron: '0 0 * * 1'`(월요일 00:00 UTC = **월요일 09:00 KST**) + 수동 실행.
  1. `GENRANK_API_KEY`는 **GitHub Actions Secret**에서만 환경변수로 주입합니다(저장소·화면·빌드 산출물에는 키가 없고, 테스트가 검사합니다).
  2. `refresh.mjs`가 KST 기준 **일요일이면 API를 부르지 않고 종료**합니다(주간 측정일이라 분·일 한도가 기본값으로 내려감).
  3. `/runs?language=ko&weeks=4`에서 완료된 가장 최근 주를 확인하고, `data/snapshots/{week}`가 이미 있으면 다시 받지 않습니다.
  4. `/models`, `/methodology`, `/categories`, `/categories/{key}/questions`, `/questions/results`(50개씩)를 받아 `data/snapshots/{week}/raw/`에 그대로 저장합니다. 요청 간격 2.2초, 429/503은 `Retry-After`만큼 쉬고 1회 재시도, 응답 헤더는 `docs/quota-log.md`에 기록합니다.
  5. 새 스냅샷이 생기면 `chore(data): {주 라벨} 주 ({week_start})` 커밋으로 push하고 `deploy.yml`을 깨웁니다.
  6. 수집이 실패하면 상태만 `failed`로 남기고 빠지며, 지금 배포된 지난 주 자료는 그대로 유지됩니다(사이트 상단에 “최신 측정 주를 받지 못했습니다” 배너).
- `.github/workflows/deploy.yml` — `main` push·수동 실행. `npm test` → `npm run derive` → `npm run build` → GitHub Pages 배포(Source: GitHub Actions).

### API 키를 받은 뒤 할 일 (Step 0)

1. 저장소 **Settings → Secrets and variables → Actions → New repository secret**: 이름 `GENRANK_API_KEY`, 값은 발급받은 키(앞이 `grk`인 문자열). 키는 채팅이나 파일에 붙여 넣지 않습니다.
2. Actions 탭 → **refresh-data** → `Run workflow`로 한 번 수동 실행(월요일이 아니어도 됩니다). 새 주가 아직 같은 주라면 `up_to_date`로 끝나고, 새 완료 주가 있으면 스냅샷이 커밋됩니다.
3. `docs/data-notes.md`의 Step 0 확인 목록(응답 shape의 `entities` 순서, `responses[].entities`, `cells_4w`, 주간 변동)을 실제 응답과 대조합니다.
4. 필요하면 `config/scope.json`의 `categories`를 20~24개 주제로 늘립니다(질문 600개면 주 ~630 쿼터, 월 10,000 안).
5. `docs/phone.md`의 360·390·430px 실측 표와 스크린샷을 채웁니다.

### 쓰는 GenRank.com API v2 경로

| 경로 | 쓰는 곳 | 비고 |
|---|---|---|
| `GET /runs?language=ko&weeks=4` | 새 완료 주 확인 | 매주 1건 |
| `GET /models?language=ko` | AI 서비스 6곳과 가중치 | 매주 1건 |
| `GET /methodology?language=ko` | 방법론 버전 | 매주 1건 |
| `GET /categories?language=ko&limit=1000` | 수록 카테고리 이름·질문 수·브랜드 수 | 매주 1건 |
| `GET /categories/{key}/questions?language=ko&limit=200` | 질문 문장 목록 | 카테고리 수만큼 |
| `GET /questions/results?slugs=…&language=ko` | 질문별 1위·상위 브랜드·AI별 응답 | 50개씩, 질문 수만큼 쿼터 차감 |

- 주 1회 · 1개 카테고리(질문 5개) 기준: 요청 7건 · 쿼터 12. 질문 600개로 늘려도 주 ~630(하루 한도 1,000 이내).
- **일요일(KST)에는 호출하지 않습니다.**
- 응답 원문은 `data/snapshots/{week_start}/raw/`에 보관하고, 계산 결과는 `data/derived/`에 남깁니다.

## 계산 규칙 (요약)

자세한 내용과 공식은 `/about/`에 있습니다. LLM 호출 없이 규칙만으로 계산하므로 같은 스냅샷이면 같은 결과가 나옵니다.

- **토큰화**: 공백 분리 → 조사·어미(은·는·을·를·의·에서·으로 등) 떼기 → 불용어(추천·해줘·알려줘·곳·중에·어디야 등) 빼기 → 한 글자 버리기. (`잘하는`처럼 ‘…하’ 어간에 어미가 붙은 말은 그대로 둡니다.)
- **질문별 1위**: `/questions/results`의 질문별 `entities` 첫 이름(GenRank.com 질문 랭킹, 4주 누적 점수 기준).
- **AI 서비스별 언급**: 그 주 `responses[].entities`에 1위 이름이 나왔는지(0/1). 순위와 이번 주 언급 수는 다를 수 있음을 화면에 적습니다.
- **한 끗 쌍**: 같은 카테고리 두 질문의 토큰 집합을 견줘 겹치지 않는 말(`changedA`·`changedB`)과 바뀐 수를 구하고, 바뀐 수가 적고 1위가 다른 쌍을 앞에 둡니다. 대표 비교는 `config/scope.json`의 `featured_pair`(어린이 치과 ↔ 라미네이트 치과).
- **AI 추천을 바꾸는 말**: 어떤 말이 2개 이상 질문에 나오고 모든 질문에 나오지는 않을 때 A(들어간 질문)·B(아닌 질문)로 나눠 1위 종류 수, 겹친 1위, 최다 1위를 셉니다. 대표 조건: A ≥ 2, B ≥ 2, 겹친 1위 없음.
- **이번 주 바뀐 질문**: 이전 주 스냅샷이 있을 때 같은 질문의 1위 비교.

## 디자인 — 「교정지」

색은 넷만: 종이 `#F7F4EC` · 먹 `#1A1A1A` · 주홍(교정 펜) `#D2452B` · 보조 회색 `#6B655C`. 제목·질문 문장은 Hahmlet(OFL), 본문은 IBM Plex Sans KR(OFL)을 woff2로 저장소에 넣어 자체 호스팅합니다. 시그니처는 두 질문 문장을 위아래로 놓고 바뀐 말에 주홍 밑줄·꺾쇠 교정 표시를 그린 뒤 화살표로 1위 대조로 잇는 ‘질문 견주기’ 블록입니다. 그라데이션·유리 효과·이모지·색 띠 카드·같은 모양 카드 격자는 테스트로 금지했습니다. 휴대폰 실측 계획은 [`docs/phone.md`](docs/phone.md), 결정은 [`docs/design.md`](docs/design.md).

## 쓴 도구와 AI가 한 범위

- **AI 도구**: Claude(Anthropic) — 코드 작성, 문구 초안, 테스트 초안, CSS 초안.
- **사람이 정하고 검수한 것**: 아이디어·기획안(「한 끗」), 정보 구조, 색·글꼴·레이아웃 결정, 계산 규칙과 토큰화 기준, GenRank.com 공개 페이지에서 확인한 실측 값, 배포·저장소·제출.
- **데이터**: 화면의 질문·순위·AI별 응답은 GenRank.com 공개 페이지(초기 스냅샷)와 GenRank.com API v2 응답에서 나옵니다. 지어낸 질문·순위·수치는 없습니다. 초기 스냅샷에서 아직 받지 못한 필드는 [`docs/data-notes.md`](docs/data-notes.md)에 적었습니다.
- **글꼴**: Hahmlet, IBM Plex Sans KR — SIL Open Font License 1.1, 라이선스 원문은 `public/fonts/OFL-*.txt`.

## 출처 표기와 한계

- `출처: GenRank.com` — 데이터 이용약관 3조에 따라 출처를 밝히고 온라인에서는 해당 GenRank.com 페이지(카테고리 `/ko-kr/c/{key}`, 질문 `/ko-kr/q/{slug}`, 브랜드 `/ko-kr/e/{이름}`)로 링크합니다.
- 한 끗이 계산한 값(바뀐 말, 단어 통계, 겹친 1위)은 **한 끗의 계산**이며 GenRank.com의 공식 순위·결론이 아닙니다.
- 수치는 인과가 아닙니다. “그 말을 붙인 질문에서 다른 이름을 1위로 불렀다”는 측정 결과만 말합니다. 표본 수를 항상 옆에 적습니다.
- AI가 언급한 이름은 품질이나 판매 순위가 아닙니다.
- 정적 사이트라 GenRank.com 전체 561개 주제 중 수록 범위만 다루고, 임의 브랜드·문장을 실시간 조회하지 않습니다.
- 개인정보: 가입·서버 저장 없음. 검색·내 문장 다듬기는 브라우저 안에서 계산, 내 문장함은 localStorage만 사용, 외부 분석 스크립트 없음.
