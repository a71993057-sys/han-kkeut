# 데이터 노트 — 초기 스냅샷(2026-52 주)과 Step 0 확인 목록

## 지금 저장소에 있는 것

`data/snapshots/2026-12-20/` — **2026-52 주(2026-12-20 측정, 방법론 v7.2)** ‘치과’(`services-health-dental`).

- `snapshot.json`: `week_start: "2026-12-20"`, `week_label: "2026-52"`, `source: "public-pages-manual"`, `complete: false`, 부분 필드 목록.
- `raw/categories.json` — 카테고리 이름 `치과`, 질문 5, 지역 질문 73, 브랜드 216, 리더 상위 3(서울대학교치과병원 106.6 · 유디치과 89.0 · 연세대학교 치과대학병원 73.6).
- `raw/categories__services-health-dental__questions.json` — 질문 5개의 문장·slug·질문 랭킹 점수·이름이 나온 브랜드 수.
- `raw/questions__results__batch-01.json` — 질문별 상위 10개(질문 랭킹 순서), AI 서비스 6곳별 응답에 나온 이름 목록(나온 순서, 상위 10개까지), 응답 상태.
- `raw/models.json` — 패널 6곳과 가중치(2026-52 주: ChatGPT 25% · 네이버 AI 브리핑 23% · Claude 19% · Gemini 16% · 구글 AI 개요 9% · 네이버 AI탭 8%).

### 어디서 확인한 값인가 (2026-12-23, 공개 페이지)

- 카테고리: https://www.genrank.com/ko-kr/c/services-health-dental
- 질문 5개:
  - https://www.genrank.com/ko-kr/q/health-dental-best-wisdom-tooth
  - https://www.genrank.com/ko-kr/q/health-dental-best-general
  - https://www.genrank.com/ko-kr/q/health-dental-best-pediatric-dentistry
  - https://www.genrank.com/ko-kr/q/health-dental-best-laminate
  - https://www.genrank.com/ko-kr/q/dental-network-brands-affordable

### 확인된 값 (지어내지 않은 것)

| 질문 slug | 질문 문장 | 1위 | 2위 | 3위 | 질문 점수 | 브랜드 수 | 이번 주 1위 언급 |
|---|---|---|---|---|---|---|---|
| `health-dental-best-wisdom-tooth` | 사랑니 발치 잘하는 치과 추천해 줘 | 서울0.1치과 | 연나무치과 | 사랑니를부탁해치과 | 100 | 67 | 0/6 |
| `health-dental-best-general` | 치과대학병원 중에 진료 잘하는 곳 어디야? | 서울대학교치과병원 | 연세대학교 치과대학병원 | 경희대학교치과병원 | 50 | 29 | 4/6 (ChatGPT·Gemini·구글 AI 개요·네이버 AI탭) |
| `health-dental-best-pediatric-dentistry` | 어린이 치과 잘 보기로 유명한 곳 추천해 줘 | 잘해주는치과 | 아이사랑소아치과 | CDC어린이치과 | 38 | 73 | 1/6 (네이버 AI 브리핑) |
| `health-dental-best-laminate` | 라미네이트 자연스럽게 잘하는 치과 추천해 줘 | 루시드 치과의원 | 연세힐 치과의원 | 블랑쉬치과 | 25 | 41 | 3/6 (Claude·Gemini·구글 AI 개요) |
| `dental-network-brands-affordable` | 합리적인 가격의 네트워크 치과 브랜드는? | 유디치과 | 오스템임플란트 | Neo dental implants (Neo Biotech) | 0 | 23 | 6/6 |

- AI 서비스별 언급은 질문 페이지의 ‘AI별 답변’(2026-12-20 주에 각 서비스가 받은 답변에 나온 이름 목록)에서 1위 이름이 나왔는지 센 것이다. **순위(4주 누적 점수)와 이번 주 언급 수는 다르다** — 예: 서울0.1치과는 1위지만 이번 주 응답 6곳 중 언급은 0곳(질문 페이지 표기 `2/24`는 4주 합계).
- 카테고리 페이지의 AI 서비스별 언급(4주, 브랜드별 20개 답변 기준)과 위 표가 어긋나지 않음: 서울대 4·7·3·5·4·4 → 이번 주 4곳, 잘해주는치과 0·4·0·0·0·0 → 1곳, 루시드 0·0·4·4·3·0 → 3곳, 유디 4·4·4·3·2·3 → 6곳.

### 아직 없는 값 (초기 스냅샷에서 `null`/`[]`)

- `questions[].intent`, `signals`, `estimates`, `first_measured_week`, `weeks_measured`(4로 가정하지 않고 4로만 두었으나 미검증)
- `responses[].response_text`, `responses[].citations`, `responses[].route`, `measured_at`(12-20 09:00으로 채움 — 표시에는 쓰지 않음)
- `cells_4w`, `entities[].id`, `entities[].slug`
- 브랜드 이름 표기: 공개 페이지에 나온 변형(예: `루시드치과`, `서울대치과병원`) 가운데 **1위로 지목된 이름과 같은 곳**으로 분명한 것은 질문 결과의 1위 표기로 맞췄다. 다른 상위 브랜드 이름은 페이지 표기를 그대로 두었다.
- `responses[].entities`는 공개 페이지가 보여 준 상위 10개까지다(예: 네이버 AI탭이 11개를 들었지만 10개까지만 확인됨). API 응답은 전체를 준다.

## API 키를 받은 뒤 Step 0 (1~2시간)

| # | 확인 | 방법 | 결과 기록 |
|---|---|---|---|
| 1 | `/runs?language=ko&weeks=4`에서 2026-52가 completed인지, 다음 주가 언제 완료되는지 | `npm run refresh` 첫 실행 로그 | `docs/quota-log.md` |
| 2 | `/models?language=ko` 가중치가 25/23/19/16/9/8과 같은지, `model_id` 실제 값 | `raw/models.json` 대조 | 이 노트에 추가 |
| 3 | `/methodology?language=ko` current.version = 7.2 확인 | `raw/methodology.json` | |
| 4 | `/categories?language=ko` 질문 수·리더가 위 표와 같은지 | `raw/categories.json` 대조 | |
| 5 | `/categories/services-health-dental/questions?language=ko&limit=200`의 `intent`·`signals`·`gate` | `raw/categories__services-health-dental__questions.json` | |
| 6 | `/questions/results` 응답 shape: `entities`가 질문 랭킹 순서인지, `responses[].entities`가 서비스별 응답 이름 목록인지, `cells_4w` 존재 | `raw/questions__results__batch-01.json` 육안 확인 | 1위 순서가 다르면 `derive.mjs`의 `winner` 추출을 `cells_4w` 기반으로 고친다 |
| 7 | 쿼터 헤더가 공모전 키 30/1,000/10,000으로 보이는지 | `docs/quota-log.md` | |
| 8 | 카테고리 후보(유모차·선물·학원·이사·청소·미용실·노트북 등)의 질문 분산 — H1 재현 | 후보 30개 훑기(쿼터 ~350–550) | 수록 카테고리 20~24개 확정 |
| 9 | 이전 주와 비교 가능한지(2026-51에 스냅샷이 없으면 첫 변동은 2026-53에서) | `data/derived/changes.json` | |

## 쿼터 계획 (1차 범위)

- 카테고리 1개·질문 5개(지금): `/runs` 1 + `/models` 1 + `/methodology` 1 + `/categories` 1 + 질문 목록 1 + `/questions/results` 1 = **요청 6건 · 쿼터 11**.
- 카테고리 24개·질문 600개(확장 후): 요청 ~40건 · 쿼터 ~630/주. 월 10,000 안, 하루 1,000 안.
- 질문이 1,000개를 넘으면 짝수·홀수 카테고리를 월·화로 나눈다(현재 미구현, `refresh.mjs`의 `--snapshot` 확장 지점).
- 일요일(KST)에는 호출하지 않는다 — `refresh.mjs`의 `kstWeekday(now) === 0` 가드(테스트 2건).
