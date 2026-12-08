# IT Trend Widget

국내외 IT 뉴스, 개발 트렌드, 개발자 채용 동향을 수집해 iOS 홈 화면 위젯과 웹 페이지로 제공하는 프로젝트입니다.

[![update-trends](https://github.com/Junseung0526/it-trend-widget/actions/workflows/update.yml/badge.svg)](https://github.com/Junseung0526/it-trend-widget/actions/workflows/update.yml)

| 구분 | 주소 |
|---|---|
| 뉴스 | <https://junseung0526.github.io/it-trend-widget/> |
| 기술 트렌드 리포트 | <https://junseung0526.github.io/it-trend-widget/tech.html> |
| 데이터 (뉴스) | <https://junseung0526.github.io/it-trend-widget/trends.json> |
| 데이터 (채용) | <https://junseung0526.github.io/it-trend-widget/jobs.json> |

## 주요 기능

**iOS 위젯 (Scriptable)**
- 한국·세계 소스를 묶음별로 섞어 표시하며, 30분 주기로 다른 기사로 교체됩니다.
- 영어 제목은 한국어 번역과 원문을 함께 표시합니다.
- 항목을 탭하면 원문으로, 헤더를 탭하면 앱 내 전체 목록 화면으로 이동합니다.
- 소스 수집에 실패하면 직전 데이터를, 기기가 오프라인이면 마지막으로 받은 데이터를 표시합니다.

**뉴스 페이지**
- 소스별 카드 목록과 전체·한국·세계 필터를 제공합니다.
- 라이트·다크 모드와 모바일 화면을 지원합니다.

**기술 트렌드 리포트**
- 개발자 채용 공고 전체를 직군·경력·지역 기준으로 분석합니다.
- 직군 × 기술 히트맵, 기술별 상세 분석, 두 기술 비교 기능을 제공합니다.
- 자격요건(필수)과 우대사항에 명시된 기술을 구분해 집계합니다.
- 국내(점핏)와 해외(Hacker News "Who is hiring?")의 기술 수요를 비교하고, 해외 6개월 추이를 제공합니다.
- 일 단위 스냅샷을 누적해 국내 기술 수요 변화를 기록합니다.
- 모든 차트에 표 보기와 CSV 내보내기를 제공하며, 필터 상태는 URL로 공유할 수 있습니다.

## 데이터 소스

| 구분 | 소스 | 수집 내용 |
|---|---|---|
| 한국 | [GeekNews](https://news.hada.io) | 개발·기술 뉴스 |
| | [요즘IT](https://yozm.wishket.com) | IT 매거진 |
| | 기업 기술블로그 | 토스, 카카오, 우아한형제들, 네이버 D2, 당근, 카카오페이, LY, 뱅크샐러드 |
| | [점핏](https://jumpit.saramin.co.kr) | 개발자 채용 공고 전체 및 상세 정보 |
| 세계 | [Hacker News](https://news.ycombinator.com) | 인기 글, 월간 채용 스레드 |
| | [Lobsters](https://lobste.rs) | 개발 커뮤니티 인기 글 |
| | [DEV.to](https://dev.to) | 일간 인기 글 (공식 API) |
| | [Techmeme](https://techmeme.com) | 테크 업계 뉴스 |
| | [Product Hunt](https://producthunt.com) | 신규 서비스 |
| | [GitHub Trending](https://github.com/trending) | 당일 스타 50개 이상 저장소 |
| 선택 | [사람인 Open API](https://oapi.saramin.co.kr) | IT개발·데이터 공고 집계 (API 키 필요) |

여러 소스에 같은 기사가 있으면 우선순위가 높은 소스에만 남깁니다. 각 사이트의 robots.txt에서 자동 수집을 금지한 경로는 수집하지 않습니다.

## 아키텍처

```
GitHub Actions (30분 주기)
  └─ fetch.py ─┬─ 뉴스 소스 수집 ───────────▶ public/trends.json ─┐
               └─ 채용 공고·상세·해외 비교 ──▶ public/jobs.json  ─┤
                                                                 ▼
                                                           GitHub Pages
                                                                 │
               ┌─────────────────────────────────────────────────┤
               ▼                                                 ▼
  iOS 위젯 (loader.js → widget.js)                   웹 (index.html, tech.html)
```

| 파일 | 역할 |
|---|---|
| `fetch.py` | 데이터 수집·정제·중복 제거. Python 표준 라이브러리만 사용 |
| `widget.js` | Scriptable 위젯 및 앱 내 목록 화면 |
| `loader.js` | 실행 시 최신 `widget.js`를 받아 실행하는 시작 스크립트 |
| `index.html`, `app.js` | 뉴스 페이지 |
| `tech.html`, `tech.js` | 기술 트렌드 리포트 |
| `.github/workflows/update.yml` | 수집 및 Pages 배포 |

## 위젯 설치

1. App Store에서 [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)을 설치합니다.
2. [`loader.js`](https://raw.githubusercontent.com/Junseung0526/it-trend-widget/main/loader.js)의 내용을 복사해 Scriptable에 새 스크립트로 저장합니다.
   이 시작 스크립트는 실행할 때마다 최신 위젯 코드를 받아오므로 한 번만 등록하면 됩니다.
3. 홈 화면에 Scriptable 위젯을 추가합니다.
4. 위젯 편집에서 Script를 선택하고 Parameter를 입력합니다.

| Parameter | 동작 |
|---|---|
| `한국` | 한국 소스를 섞어서 표시 |
| `세계` | 세계 소스를 섞어서 표시 |
| (비움) | 전체 소스를 섞어서 표시 |
| 소스 이름 (예: `GeekNews`) | 해당 소스만 표시 |

## 직접 배포하기

1. 저장소를 Fork합니다.
2. Settings → Pages에서 Source를 **GitHub Actions**로 설정합니다.
3. (선택) Settings → Secrets and variables → Actions에 `SARAMIN_KEY`를 등록합니다.
4. Actions 탭에서 `update-trends` 워크플로를 실행합니다.
5. `widget.js`, `loader.js`의 URL을 본인 계정 주소로 변경합니다.

## 보안

- 외부 데이터는 수집 단계에서 http(s) 링크만 허용하고 길이를 제한하며, 화면에는 텍스트로만 삽입합니다.
- 웹 페이지에 Content Security Policy를 적용해 허용된 출처 외의 스크립트 실행과 네트워크 요청을 차단합니다.
- CSV 내보내기 시 수식 주입을 방지합니다.
- API 키는 GitHub Secrets로만 전달하며 로그에 출력하지 않습니다.

## 제한 사항

- 점핏, GitHub Trending은 공식 공개 API가 아니므로 사이트 구조가 바뀌면 수집이 중단될 수 있습니다.
- 요즘IT와 일부 기업 블로그는 GitHub Actions의 IP를 차단합니다. 요즘IT는 [rss2json](https://rss2json.com)을 경유해 수집합니다.
- 자격요건·우대사항 기술 판별은 텍스트 일치 방식이므로 오차가 있을 수 있습니다.
- 해외 채용 데이터는 Hacker News 커뮤니티 표본으로, 해외 시장 전체를 대표하지 않습니다.
- GitHub Actions 예약 실행과 iOS 위젯 갱신은 지연될 수 있습니다.
