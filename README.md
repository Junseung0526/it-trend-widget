# 📱 IT 트렌드 위젯

아이폰 홈 화면에서 **한국·세계 IT 뉴스, 개발 트렌드, 채용 현황**을 한눈에 보는 위젯.

[![update-trends](https://github.com/Junseung0526/it-trend-widget/actions/workflows/update.yml/badge.svg)](https://github.com/Junseung0526/it-trend-widget/actions/workflows/update.yml)
![iOS](https://img.shields.io/badge/iOS-Scriptable-000?logo=apple)
![Python](https://img.shields.io/badge/Python-stdlib_only-3776AB?logo=python&logoColor=white)
![cost](https://img.shields.io/badge/비용-0원-brightgreen)

- 🌐 **웹으로도 보기**: <https://junseung0526.github.io/it-trend-widget/> (라이트/다크, 모바일 대응)
- 🕐 **30분마다** GitHub Actions가 11개 소스를 모아 GitHub Pages에 JSON으로 배포
- 🇰🇷 / 🌍 **한국·세계 위젯 분리** — 위젯 두 개 띄우면 각자 여러 소스를 섞어서 계속 바뀜
- 🔤 영어 제목은 **한국어 번역 + 원문** 함께 표시
- 🌗 iOS 기본 위젯 스타일, 라이트/다크 자동
- 👆 위젯에서 **제목 탭 → 원문**, **헤더·빈 곳 탭 → 앱에서 전체 목록**
- 📋 전체 목록 화면: 소스당 10개, **소스 변경** 메뉴, 기사는 앱 안 Safari로 열림
- 🔢 순위 · 점수/댓글 · 몇 분 전 · 회사/기술스택 같은 보조 정보 한 줄
- 🛟 끊겨도 안 비어요 — 소스가 실패하면 직전 데이터 유지, 폰이 오프라인이면 마지막 데이터 표시

## 소스

| 묶음 | 소스 | 내용 |
|---|---|---|
| 🇰🇷 한국 | [GeekNews](https://news.hada.io) | 개발·기술 뉴스 |
| | [요즘IT](https://yozm.wishket.com) | IT 매거진 |
| | 기업 기술블로그 | 토스·카카오·우아한형제들·네이버 D2·당근·카카오페이·LY·뱅크샐러드 최신 글 |
| | [점핏](https://jumpit.saramin.co.kr) | 개발자 채용 전체 공고 (인기순, 회사당 1개 표시) |
| 🌍 세계 | [Hacker News](https://news.ycombinator.com) | 인기 글 |
| | [Lobsters](https://lobste.rs) | 개발 커뮤니티 인기 글 |
| | [DEV.to](https://dev.to) | 오늘의 인기 글 (공식 API) |
| | [Techmeme](https://techmeme.com) | 테크 업계 뉴스 |
| | [Product Hunt](https://producthunt.com) | 신규 서비스 |
| | [GitHub Trending](https://github.com/trending) | 오늘 별 50개 이상 받은 저장소, 별 많은 순 |

여러 소스에 같은 기사가 있으면 앞 소스에만 남기고 뺍니다.

## 기술 트렌드 페이지

<https://junseung0526.github.io/it-trend-widget/tech.html>

- 점핏 전체 공고 + 상세(학력·업력·혜택·자격요건/우대사항)로 직군·경력·지역별 기술 수요 분석
- 직군 × 기술 히트맵, 기술 상세(직군·경력·함께 쓰는 기술), 공고 표 — 무엇이든 누르면 함께 걸러짐
- 한국(점핏) vs 해외(Hacker News “Who is hiring?”) 기술 수요 비교, 해외 6개월 추이
- 날마다 기록을 쌓아 국내 기술 수요 변화 그래프
- (선택) 사람인 공식 Open API: 저장소 Settings → Secrets → `SARAMIN_KEY` 추가하면 자동 포함

## 설치 (아이폰)

1. App Store에서 **[Scriptable](https://apps.apple.com/app/scriptable/id1405459188)** 설치
2. Safari로 [`loader.js`](https://raw.githubusercontent.com/Junseung0526/it-trend-widget/main/loader.js) 열기 → 전체 복사
   (실행할 때마다 최신 `widget.js`를 받아오는 시작 코드라, 한 번만 붙여넣으면 업데이트가 자동 반영돼요)
3. Scriptable → **+** → 붙여넣기 → 이름 정하고 저장
4. 홈 화면 길게 누르기 → **+** → Scriptable 위젯 추가
5. 위젯 길게 누르기 → **위젯 편집** → Script 선택, Parameter 입력

| Parameter | 보이는 것 |
|---|---|
| `한국` | 한국 소스를 섞어서 표시, 30분마다 다른 기사 |
| `세계` | 세계 소스를 섞어서 표시, 30분마다 다른 기사 |
| 비움 | 전체 소스를 섞어서 표시, 30분마다 다른 기사 |
| 소스 이름 (예: `GeekNews`) | 그 소스로 고정 |

## 구조

```
GitHub Actions (30분마다)
  └─ fetch.py ── 11개 소스 수집 ──▶ public/trends.json ──▶ GitHub Pages
                                                              │
아이폰 Scriptable 위젯 ◀── JSON 받기 + 영어 제목 구글 번역 ──────┘
```

웹: <https://junseung0526.github.io/it-trend-widget/> · 데이터: <https://junseung0526.github.io/it-trend-widget/trends.json>

## 직접 쓰려면

1. 이 저장소 Fork
2. Settings → Pages → Source를 **GitHub Actions**로
3. Actions 탭에서 `update-trends` 실행
4. `widget.js`의 `URL`을 내 아이디로 바꾸기

## 참고

- 점핏·GitHub Trending·Remote OK는 공식 공개 API가 아니라서 사이트가 바뀌면 끊길 수 있어요.
- 요즘IT는 Actions IP 차단 때문에 [rss2json](https://rss2json.com)을 거쳐 가져와요.
- GitHub 예약 실행은 몇십 분 늦어질 수 있어요.
