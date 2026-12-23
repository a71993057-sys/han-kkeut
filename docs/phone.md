# 휴대폰 실측 확인 — 360 · 390 · 430px

> 상태: **템플릿(배포 전)**. GitHub Pages 첫 배포 뒤에 아래 표와 스크린샷을 채웁니다.
> 상위작이 “휴대폰에서의 실제 배치를 확인할 자료가 없다”로 1점을 잃은 점을 막기 위한 공개 자료입니다.

## 어떻게 잰다

1. 배포 주소 https://a71993057-sys.github.io/han-kkeut/ 를 Chrome에서 연다.
2. 개발자 도구 → 기기 도구 모음(DevTools device toolbar) → 폭을 360, 390, 430px(높이 740/844/932)으로 맞춘다.
3. 각 폭에서 페이지를 끝까지 내리며 아래 항목을 확인하고, 스크린샷을 `docs/screens/`에 저장한다.
   - 파일 이름: `{폭}-{페이지}.png` (예: `360-home.png`, `390-question.png`, `430-category.png`)
4. 콘솔에서 가로 넘침이 없는지 확인한다.

```js
document.documentElement.scrollWidth <= window.innerWidth   // true면 가로 스크롤 없음
```

## 확인 항목 (모든 폭 공통)

| 확인 | 기준 | 360 | 390 | 430 |
|---|---|---|---|---|
| 가로 스크롤 없음 (`scrollWidth <= innerWidth`) | true | ☐ | ☐ | ☐ |
| 첫 화면에 한 줄 소개·검색·대표 비교의 시작이 보임 | 스크롤 없이 | ☐ | ☐ | ☐ |
| 질문 견주기: 두 문장·주홍 교정 표시·결과 줄·1위 두 칸이 겹치지 않음 | 넘침 없음 | ☐ | ☐ | ☐ |
| 주홍 교정 표시(밑줄+꺾쇠)가 낱말과 어긋나지 않음 | 육안 | ☐ | ☐ | ☐ |
| 버튼·주요 링크 터치 높이 ≥ 44px | DevTools로 측정 | ☐ | ☐ | ☐ |
| 본문 글자 대비 ≥ 4.5:1 (먹/종이, 회색/종이) | 16.9 / 5.3 | ☐ | ☐ | ☐ |
| 본문 글자 크기 17px 이상, 행간 1.6 이상 | | ☐ | ☐ | ☐ |
| 긴 한국어 문장이 어절 중간에서 끊기지 않음 (`word-break: keep-all`) | 육안 | ☐ | ☐ | ☐ |
| 머리말 메뉴가 줄바꿈되어도 로고와 겹치지 않음 | 육안 | ☐ | ☐ | ☐ |
| 단어 페이지 두 칸(≥620px에서만 좌우)이 360·390·430에서 위아래로 쌓임 | | ☐ | ☐ | ☐ |

## 페이지별 스크린샷 표

| 페이지 | 주소 | 360px | 390px | 430px | 한 일 |
|---|---|---|---|---|---|
| 홈 | `/` | ☐ `docs/screens/360-home.png` | ☐ `docs/screens/390-home.png` | ☐ `docs/screens/430-home.png` | 첫 화면(소개·검색·대표 비교) |
| 카테고리 | `/c/services-health-dental/` | ☐ `360-category.png` | ☐ `390-category.png` | ☐ `430-category.png` | 질문 목록·견주기 선택 상자 |
| 질문 | `/q/health-dental-best-laminate/` | ☐ `360-question.png` | ☐ `390-question.png` | ☐ `430-question.png` | 1~3위·AI 6곳·묻기 버튼 |
| 단어 | `/w/잘하는/` | ☐ `360-word.png` | ☐ `390-word.png` | ☐ `430-word.png` | 두 칸이 위아래로 쌓이는지 |
| 소개 | `/about/` | ☐ `360-about.png` | ☐ `390-about.png` | ☐ `430-about.png` | 표·목록 읽기 |

## 실측 결과 (배포 후 채움)

| 폭 | 측정일 | `scrollWidth <= innerWidth` | 터치 최소 높이 | 메모 |
|---|---|---|---|---|
| 360px | (배포 후) | ☐ | ☐ | |
| 390px | (배포 후) | ☐ | ☐ | |
| 430px | (배포 후) | ☐ | ☐ | |

## 배포 전에 확인한 것 (코드 기준)

- `.wrap` 폭: `min(100% - 2.5rem, 680px)`, 400px 이하에서는 `calc(100% - 2rem)` → 360px에서 본문 328px.
- `.btn`·`.site-head nav a`·`.brand` `min-height: 44px`(테스트 검사).
- `.winners`는 1열, 620px 이상에서 2열. `.word-columns`도 620px 이상에서 2열.
- `.search-row`는 `input{flex:1 1 auto; min-width:0}` + 버튼 고정폭 → 360px에서 입력칸이 줄어들며 넘치지 않음.
- 테스트: 대비 계산, 팔레트 넷, 이모지·그라데이션·유리 효과 없음, h1 1개, 고유 title, og:image, canonical.
