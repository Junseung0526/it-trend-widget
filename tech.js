"use strict"
// 기술 트렌드 페이지. 모든 외부 데이터는 textContent로만 넣음 (innerHTML 사용 안 함)

// ---------- 작은 도우미 ----------
const $ = s => document.querySelector(s)
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k === "class") e.className = v
    else if (k === "style") e.style.cssText = v
    else if (k === "text") e.textContent = v
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v)
    else e.setAttribute(k, v === true ? "" : v)
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c))
  return e
}
const SVGNS = "http://www.w3.org/2000/svg"
function s(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(SVGNS, tag)
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v)
  for (const c of kids.flat()) if (c != null) e.append(c instanceof Node ? c : document.createTextNode(String(c)))
  return e
}
const fmt = n => Number.isFinite(n) ? n.toLocaleString("ko-KR") : "-"
const pct = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0
const pctTxt = (a, b) => `${pct(a, b)}%`
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null } catch { return null } }
const count = (arr, keyFn) => {
  const m = new Map()
  for (const x of arr) for (const k of [].concat(keyFn(x) ?? [])) if (k != null && k !== "") m.set(k, (m.get(k) || 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1])
}
const SERIES = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)"]
const RAMP = ["var(--q0)", "var(--q1)", "var(--q2)", "var(--q3)", "var(--q4)", "var(--q5)", "var(--q6)", "var(--q7)"]

// ---------- 툴팁 ----------
const tip = $("#tip")
function attachTip(el, content) {
  const show = e => {
    tip.replaceChildren(...content())
    tip.style.display = "block"
    const r = el.getBoundingClientRect()
    const x = e?.clientX ?? (r.left + r.width / 2), y = e?.clientY ?? r.top
    const w = tip.offsetWidth, hh = tip.offsetHeight
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 14)) + "px"
    tip.style.top = Math.max(8, y - hh - 12 < 8 ? y + 16 : y - hh - 12) + "px"
  }
  const hide = () => { tip.style.display = "none" }
  el.addEventListener("pointermove", show)
  el.addEventListener("pointerleave", hide)
  el.addEventListener("focus", () => show())
  el.addEventListener("blur", hide)
}
const tipLines = (title, ...lines) => [h("b", { text: title }), ...lines.filter(Boolean).map(l => h("div", { text: l }))]

// ---------- 상태 ----------
const EXP = [
  ["all", "전체 경력"], ["new", "신입 가능"], ["jr", "1~3년"], ["mid", "4~7년"], ["sr", "8년+"],
]
const state = { cat: "", exp: "all", loc: "", stack: "", metric: "posts", heat: "share", sort: { key: "v", dir: -1 }, page: 0, q: "", trend: [] }
let D, P = []  // 데이터, 공고 목록

function expOk(p, k) {
  const min = p.min ?? 0, max = p.max ?? 99
  if (k === "all") return true
  if (k === "new") return p.new || min === 0
  const [lo, hi] = { jr: [1, 3], mid: [4, 7], sr: [8, 99] }[k]
  return min <= hi && (max === 0 ? min : max) >= lo
}
const base = () => P.filter(p => (!state.loc || p.loc.includes(state.loc)) && expOk(p, state.exp))
const filtered = () => base().filter(p => !state.cat || p.cat.includes(state.cat))

function set(patch) {
  Object.assign(state, patch)
  if (!("page" in patch)) state.page = 0
  syncFilters()
  renderBody()
}

// ---------- 공통 차트 조각 ----------
function card(title, sub, { cls = "", right = null, table = null } = {}, ...body) {
  return h("section", { class: "card " + cls },
    h("div", { class: "card-head" }, h("div", {}, h("h2", { text: title }), sub && h("p", { class: "sub", text: sub })), right),
    ...body,
    table && tableView(table.head, table.rows))
}
function tableView(head, rows) {
  return h("details", { class: "tv" }, h("summary", { text: "표로 보기" }),
    h("table", {}, h("thead", {}, h("tr", {}, head.map(x => h("th", { text: x })))),
      h("tbody", {}, rows.map(r => h("tr", {}, r.map(x => h("td", { text: x })))))))
}
function seg(options, value, onPick, label) {
  return h("div", { class: "seg", role: "group", "aria-label": label },
    options.map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === value), onclick: () => onPick(v), text: t })))
}
// 가로 막대: rows = [{name, value, label, tip:[...], on, onClick}]
function bars(rows, { max, empty = "해당하는 공고가 없어요" } = {}) {
  if (!rows.length) return h("p", { class: "empty", text: empty })
  const m = max ?? Math.max(...rows.map(r => r.value), 1)
  return h("div", { class: "bars" }, rows.map(r => {
    const el = h(r.onClick ? "button" : "div", {
      class: "bar" + (r.on ? " on" : "") + (r.onClick ? "" : " static"), type: r.onClick ? "button" : null,
      "aria-pressed": r.onClick ? String(!!r.on) : null, onclick: r.onClick,
      "aria-label": `${r.name} ${r.label}`,
    },
      h("span", { class: "name", text: r.name }),
      h("span", { class: "track" }, h("span", { class: "fill", style: `width:${Math.max(0.5, r.value / m * 100)}%` })),
      h("span", { class: "val", text: r.label }))
    if (r.tip) attachTip(el, () => r.tip)
    return el
  }))
}
function tags(entries, onClick, on) {
  if (!entries.length) return h("p", { class: "empty", text: "데이터가 없어요" })
  return h("div", { class: "tags" }, entries.map(([k, v, t]) => {
    const el = h(onClick ? "button" : "span", { class: "tag", type: onClick ? "button" : null, onclick: onClick && (() => onClick(k)),
      "aria-pressed": onClick ? String(on === k) : null, style: on === k ? "background:var(--s1);color:#fff" : null }, k, h("b", { text: t ?? fmt(v) }))
    return el
  }))
}
// 꺾은선 (한 축): series = [{name, color, points:[{x, y, label}]}], xs = 라벨 목록
function lineChart(xs, series, { yFmt = v => v, yMax } = {}) {
  const W = chartW(), H = 260, L = 40, R = 104, T = 12, B = 26
  const max = yMax ?? Math.max(1, ...series.flatMap(sr => sr.points.map(p => p.y)))
  const nice = Math.ceil(max / 5) * 5 || 5
  const x = i => L + (xs.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (xs.length - 1))
  const y = v => T + (H - T - B) * (1 - v / nice)
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": series.map(sr => sr.name).join(", ") + " 추이" })
  for (let i = 0; i <= 4; i++) {
    const v = nice * i / 4
    svg.append(s("line", { class: "gridline", x1: L, x2: W - R, y1: y(v), y2: y(v) }), s("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, yFmt(v)))
  }
  xs.forEach((t, i) => { if (xs.length <= 8 || i % Math.ceil(xs.length / 8) === 0 || i === xs.length - 1) svg.append(s("text", { x: x(i), y: H - 6, "text-anchor": "middle" }, t)) })
  // 끝 라벨 겹침 방지
  const ends = series.map(sr => ({ sr, y: y(sr.points.at(-1)?.y ?? 0) })).sort((a, b) => a.y - b.y)
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13
  for (const sr of series) {
    const d = sr.points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.y)}`).join("")
    svg.append(s("path", { d, fill: "none", stroke: sr.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }))
    sr.points.forEach((p, i) => svg.append(s("circle", { cx: x(i), cy: y(p.y), r: 4, fill: sr.color, stroke: "var(--card)", "stroke-width": 2 })))
  }
  for (const e of ends) svg.append(s("text", { x: W - R + 8, y: e.y + 4, style: "fill:var(--label);font-weight:600" }, e.sr.name))
  // 십자선 + 툴팁: x 구간마다 투명 히트 영역
  const guide = s("line", { x1: 0, x2: 0, y1: T, y2: H - B, stroke: "var(--secondary)", "stroke-width": 1, opacity: 0 })
  svg.append(guide)
  xs.forEach((t, i) => {
    const w = xs.length === 1 ? W - L - R : (W - L - R) / (xs.length - 1)
    const hit = s("rect", { x: x(i) - w / 2, y: T, width: w, height: H - T - B, fill: "transparent", tabindex: 0 })
    hit.addEventListener("pointerenter", () => { guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.setAttribute("opacity", .5) })
    hit.addEventListener("pointerleave", () => guide.setAttribute("opacity", 0))
    attachTip(hit, () => tipLines(t, ...[...series].sort((a, b) => (b.points[i]?.y ?? 0) - (a.points[i]?.y ?? 0)).map(sr => `${sr.name}: ${sr.points[i]?.label ?? yFmt(sr.points[i]?.y ?? 0)}`)))
    svg.append(hit)
  })
  const legend = series.length > 1 ? h("div", { class: "legend" }, series.map(sr => h("span", {}, h("i", { style: `background:${sr.color}` }), sr.name))) : null
  return h("div", { class: "line-wrap" }, legend, svg)
}

// ---------- 필터 바 (한 번만 만들고 값만 갱신) ----------
let F = {}
function buildFilters() {
  const cats = count(P, p => p.cat).map(([k]) => k)
  const locs = count(P, p => p.loc).map(([k, v]) => [k, v])
  const stacks = count(P, p => p.st).map(([k]) => k)
  F.cat = h("select", { "aria-label": "직군", onchange: e => set({ cat: e.target.value }) },
    h("option", { value: "", text: "전체 직군" }), cats.map(c => h("option", { value: c, text: c })))
  F.loc = h("select", { "aria-label": "지역", onchange: e => set({ loc: e.target.value }) },
    h("option", { value: "", text: "전체 지역" }), locs.map(([c, n]) => h("option", { value: c, text: `${c} (${n})` })))
  F.exp = h("div")
  const dl = h("datalist", { id: "stacklist" }, stacks.map(x => h("option", { value: x })))
  F.find = h("input", { type: "search", list: "stacklist", placeholder: "기술 찾기 (예: React)", "aria-label": "기술 찾기",
    onchange: e => { const v = stacks.find(x => x.toLowerCase() === e.target.value.trim().toLowerCase()); if (v) { set({ stack: v }); e.target.value = "" } } })
  F.chip = h("span")
  F.reset = h("button", { class: "reset", type: "button", text: "필터 초기화", onclick: () => set({ cat: "", exp: "all", loc: "", stack: "" }) })
  return h("div", { class: "filters", role: "search" }, F.cat, F.exp, F.loc, F.find, dl, F.chip, F.reset)
}
function syncFilters() {
  F.cat.value = state.cat; F.loc.value = state.loc
  F.exp.replaceChildren(seg(EXP, state.exp, v => set({ exp: v }), "경력"))
  F.chip.replaceChildren(state.stack ? h("button", { class: "chip", type: "button", "aria-label": `${state.stack} 선택 해제`, onclick: () => set({ stack: "" }) }, state.stack, " ✕") : "")
  F.reset.style.visibility = state.cat || state.loc || state.stack || state.exp !== "all" ? "visible" : "hidden"
}

// ---------- 본문 ----------
let body
function renderBody() {
  const B = base(), X = filtered()
  const scope = [state.cat, EXP.find(e => e[0] === state.exp)[1], state.loc].filter(Boolean).join(" · ")
  const parts = []

  // KPI
  const companies = new Set(X.map(p => p.c)).size
  const withD = X.filter(p => p.d)
  const soon = X.filter(p => p.end && (new Date(p.end) - Date.now()) / 864e5 <= 7 && new Date(p.end) >= Date.now()).length
  const mins = X.map(p => p.min).filter(Number.isFinite)
  parts.push(h("div", { class: "kpis" },
    kpi("공고", fmt(X.length), state.cat || state.loc || state.exp !== "all" ? `전체 ${fmt(P.length)}개 중` : `회사 ${fmt(companies)}곳`),
    kpi("회사", fmt(companies), `공고 ${X.length ? (X.length / Math.max(companies, 1)).toFixed(1) : 0}개/곳`),
    kpi("신입 가능", pctTxt(X.filter(p => p.new || p.min === 0).length, X.length), `${fmt(X.filter(p => p.new || p.min === 0).length)}개`),
    kpi("최소 경력 평균", mins.length ? (mins.reduce((a, b) => a + b, 0) / mins.length).toFixed(1) + "년" : "-", "공고 기준"),
    kpi("학력 무관", pctTxt(withD.filter(p => p.d.edu === "무관").length, withD.length), "상세 정보 기준"),
    kpi("7일 내 마감", fmt(soon), "상시 채용 제외")))

  // 1. 인기 기술
  const metricFn = { posts: p => p.st, req: p => p.d?.req, pref: p => p.d?.pref }[state.metric]
  const top = count(X, metricFn).slice(0, 20)
  const mLabel = { posts: "기술스택에 올린 공고", req: "자격요건에 적힌 공고", pref: "우대사항에 적힌 공고" }[state.metric]
  parts.push(h("div", { class: "grid" },
    card("인기 기술 Top 20", `${scope ? scope + " · " : ""}${mLabel} 수 · 누르면 기술 상세`, {
      right: seg([["posts", "공고 수"], ["req", "필수"], ["pref", "우대"]], state.metric, v => set({ metric: v }), "기준"),
      table: { head: ["순위", "기술", "공고 수", "비율"], rows: top.map(([k, v], i) => [i + 1, k, fmt(v), pctTxt(v, X.length)]) },
    }, bars(top.map(([k, v]) => ({
      name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, X.length)}`, on: state.stack === k,
      onClick: () => set({ stack: state.stack === k ? "" : k }),
      tip: tipLines(k, `${mLabel}: ${fmt(v)}개`, `현재 조건 공고의 ${pctTxt(v, X.length)}`),
    })))),

    // 2. 직군별
    (() => {
      const cats = count(B, p => p.cat).slice(0, 20)
      return card("직군별 공고 수", "누르면 그 직군으로 필터 · 공고 하나가 여러 직군일 수 있음", {
        table: { head: ["직군", "공고 수", "비율"], rows: cats.map(([k, v]) => [k, fmt(v), pctTxt(v, B.length)]) },
      }, bars(cats.map(([k, v]) => {
        const topSt = count(B.filter(p => p.cat.includes(k)), p => p.st).slice(0, 3).map(x => x[0]).join(", ")
        return { name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, B.length)}`, on: state.cat === k,
          onClick: () => set({ cat: state.cat === k ? "" : k }), tip: tipLines(k, `공고 ${fmt(v)}개`, topSt && `많이 쓰는 기술: ${topSt}`) }
      })))
    })(),

    // 3. 히트맵
    heatmap(B),

    // 4. 선택 기술 상세
    stackDetail(X),

    // 5. 경력·지역·학력·업력
    (() => {
      const buckets = [["신입", p => (p.min ?? 0) === 0], ["1~2년", p => p.min >= 1 && p.min <= 2], ["3~4년", p => p.min >= 3 && p.min <= 4],
        ["5~6년", p => p.min >= 5 && p.min <= 6], ["7~9년", p => p.min >= 7 && p.min <= 9], ["10년+", p => p.min >= 10]]
      const rows = buckets.map(([k, f]) => [k, X.filter(f).length])
      return card("요구 경력 (최소 기준)", `${scope || "전체"} · 공고의 최소 경력`, { cls: "third",
        table: { head: ["경력", "공고 수", "비율"], rows: rows.map(([k, v]) => [k, fmt(v), pctTxt(v, X.length)]) } },
      bars(rows.map(([k, v]) => ({ name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, X.length)}`, tip: tipLines(k, `${fmt(v)}개 공고`) }))))
    })(),
    (() => {
      const rows = count(X, p => p.loc).slice(0, 10)
      return card("지역", "근무지 시·도 · 누르면 필터", { cls: "third",
        table: { head: ["지역", "공고 수", "비율"], rows: rows.map(([k, v]) => [k, fmt(v), pctTxt(v, X.length)]) } },
      bars(rows.map(([k, v]) => ({ name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, X.length)}`, on: state.loc === k, onClick: () => set({ loc: state.loc === k ? "" : k }) }))))
    })(),
    (() => {
      const order = ["무관", "고등학교졸업 이상", "대학졸업(2,3년) 이상", "대학교졸업(4년) 이상", "석사졸업 이상", "박사졸업"]
      const m = new Map(count(withD, p => p.d.edu))
      const rows = [...order.filter(k => m.has(k)), ...[...m.keys()].filter(k => !order.includes(k))].map(k => [k, m.get(k)])
      return card("학력 요건", "상세 정보가 있는 공고 기준", { cls: "third",
        table: { head: ["학력", "공고 수", "비율"], rows: rows.map(([k, v]) => [k, fmt(v), pctTxt(v, withD.length)]) } },
      bars(rows.map(([k, v]) => ({ name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, withD.length)}` }))))
    })(),

    // 6. 게시일
    (() => {
      const days = count(withD.filter(p => p.d.pub), p => p.d.pub).sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-30)
      return card("날짜별 새 공고 (최근 30일)", "지금 열려 있는 공고의 게시일 기준", { cls: "wide",
        table: { head: ["날짜", "새 공고"], rows: days.map(([k, v]) => [k, fmt(v)]) } },
      days.length ? columns(days) : h("p", { class: "empty", text: "게시일 정보가 없어요" }))
    })(),

    // 7. 회사 특징 태그
    (() => {
      const rows = count(withD, p => p.d.tags).slice(0, 24)
      return card("회사 특징·혜택 태그", "점핏 공고에 붙은 태그 · 숫자는 공고 수", { cls: "wide" },
        tags(rows.map(([k, v]) => [k, v, `${fmt(v)} · ${pctTxt(v, withD.length)}`])))
    })(),

    // 8. 한국 vs 해외
    globalCompare(),
    globalTrend(),
    historyCard(),
    saraminCard(),
  ))

  // 공고 표
  parts.push(h("div", { class: "grid", style: "margin-top:16px" }, jobsTable(X)))
  parts.push(h("p", { class: "note" },
    "· 점핏에 올라온 개발자 공고 전체를 30분마다 모아 계산해요. 한 공고에 직군·지역이 여러 개면 각각 세요.", h("br"),
    "· ‘필수’·‘우대’는 공고의 자격요건·우대사항 글에 기술 이름이 적혀 있는지로 판단해요 (단순 글자 일치라 오차가 있어요).", h("br"),
    "· 해외 데이터는 Hacker News 월간 ‘Who is hiring?’ 글에서 기술 이름이 나온 글의 비율이에요. 커뮤니티 표본이라 전체 시장과 다를 수 있어요."))
  body.replaceChildren(...parts)
}
// SVG 좌표 폭을 실제 화면 폭에 맞춰 글자가 커지지 않게
const chartW = () => Math.max(320, Math.min(1160, ($("#app")?.clientWidth || 900) - 40))
function kpi(k, v, sub) { return h("div", { class: "kpi" }, h("div", { class: "k", text: k }), h("div", { class: "v", text: v }), h("div", { class: "s", text: sub })) }

function columns(days) {
  const W = chartW(), H = 180, L = 30, B = 24, T = 8
  const max = Math.max(...days.map(d => d[1]), 1), bw = (W - L) / days.length
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "날짜별 새 공고 수" })
  for (let i = 0; i <= 2; i++) { const v = Math.round(max * i / 2), y = T + (H - T - B) * (1 - v / max); svg.append(s("line", { class: "gridline", x1: L, x2: W, y1: y, y2: y }), s("text", { x: L - 4, y: y + 4, "text-anchor": "end" }, v)) }
  days.forEach(([d, v], i) => {
    const hgt = (H - T - B) * v / max, x = L + i * bw + 1
    const r = s("rect", { x, y: H - B - hgt, width: Math.max(2, bw - 2), height: Math.max(1, hgt), rx: Math.min(4, bw / 3), fill: "var(--s1)", tabindex: 0 })
    attachTip(r, () => tipLines(d, `새 공고 ${fmt(v)}개`))
    svg.append(r)
    if (i % Math.ceil(days.length / 8) === 0 || i === days.length - 1) svg.append(s("text", { x: x + bw / 2, y: H - 6, "text-anchor": "middle" }, d.slice(5)))
  })
  return svg
}

function heatmap(B) {
  const cats = count(B, p => p.cat).slice(0, 10).map(x => x[0])
  const sts = count(B, p => p.st).slice(0, 14).map(x => x[0])
  if (!cats.length || !sts.length) return card("직군 × 기술", "", { cls: "wide" }, h("p", { class: "empty", text: "데이터가 없어요" }))
  const cell = {}, catN = {}
  for (const c of cats) {
    const ps = B.filter(p => p.cat.includes(c)); catN[c] = ps.length
    for (const t of sts) cell[c + "\u0000" + t] = ps.filter(p => p.st.includes(t)).length
  }
  const val = (c, t) => state.heat === "share" ? pct(cell[c + "\u0000" + t], catN[c]) : cell[c + "\u0000" + t]
  const max = Math.max(1, ...cats.flatMap(c => sts.map(t => val(c, t))))
  const step = v => v <= 0 ? 0 : Math.min(7, 1 + Math.floor(v / max * 6.999))
  const unit = state.heat === "share" ? "%" : ""
  const table = h("table", { "aria-label": "직군별 기술 요구 표" },
    h("thead", {}, h("tr", {}, h("th"), sts.map(t => h("th", { scope: "col", title: t }, h("span", { text: t }))))),
    h("tbody", {}, cats.map(c => h("tr", {}, h("th", { scope: "row", text: c, title: c }), sts.map(t => {
      const v = val(c, t), k = step(v)
      const td = h("td", { class: k >= 5 ? "hi" : "", style: `background:${RAMP[k]}`, tabindex: 0, text: v ? Math.round(v) : "",
        "aria-label": `${c}, ${t}: ${v}${unit}`,
        onclick: () => set({ cat: c, stack: t }), onkeydown: e => { if (e.key === "Enter") set({ cat: c, stack: t }) } })
      attachTip(td, () => tipLines(`${c} × ${t}`, `${c} 공고 ${fmt(catN[c])}개 중 ${fmt(cell[c + "\u0000" + t])}개 (${pctTxt(cell[c + "\u0000" + t], catN[c])})가 ${t} 요구`, "누르면 이 조합으로 필터"))
      return td
    })))))
  const scale = h("div", { class: "scale" }, "적음", RAMP.slice(1).map(c => h("span", { class: "sw", style: `background:${c}` })), "많음",
    h("span", { style: "margin-left:8px", text: state.heat === "share" ? `(직군 공고 중 비율, 최대 ${Math.round(max)}%)` : `(공고 수, 최대 ${max})` }))
  return card("직군 × 기술 히트맵", "각 직군이 어떤 기술을 많이 요구하는지 · 칸을 누르면 그 조합으로 필터", {
    cls: "wide", right: seg([["share", "비율"], ["count", "공고 수"]], state.heat, v => set({ heat: v }), "히트맵 기준"),
    table: { head: ["직군", ...sts], rows: cats.map(c => [c, ...sts.map(t => `${val(c, t)}${unit}`)]) },
  }, h("div", { class: "heat" }, table), scale)
}

function stackDetail(X) {
  const t = state.stack
  if (!t) {
    const sugg = count(X, p => p.st).slice(0, 12)
    return card("기술 상세", "기술을 고르면 어떤 직군·경력에서 찾는지, 함께 쓰는 기술은 뭔지 보여줘요", { cls: "wide" },
      tags(sugg, k => set({ stack: k })))
  }
  const S = X.filter(p => p.st.includes(t))
  const withD = X.filter(p => p.d)
  const req = withD.filter(p => p.d.req.includes(t)).length, pref = withD.filter(p => p.d.pref.includes(t)).length
  const cats = count(S, p => p.cat).slice(0, 8)
  const co = count(S, p => p.st.filter(x => x !== t)).slice(0, 15)
  const exp = [["신입", p => (p.min ?? 0) === 0], ["1~3년", p => p.min >= 1 && p.min <= 3], ["4~7년", p => p.min >= 4 && p.min <= 7], ["8년+", p => p.min >= 8]]
    .map(([k, f]) => [k, S.filter(f).length])
  const avgView = S.length ? Math.round(S.reduce((a, p) => a + (p.v || 0), 0) / S.length) : 0
  const allAvg = X.length ? Math.round(X.reduce((a, p) => a + (p.v || 0), 0) / X.length) : 0
  return card(`${t} 상세`, `${[state.cat, state.loc].filter(Boolean).join(" · ") || "전체"} 공고 중`, { cls: "wide",
    right: h("button", { class: "reset", type: "button", text: "선택 해제", onclick: () => set({ stack: "" }) }) },
    h("div", { class: "kpis" },
      kpi("요구 공고", fmt(S.length), `현재 조건의 ${pctTxt(S.length, X.length)}`),
      kpi("자격요건에 명시", fmt(req), `상세 공고의 ${pctTxt(req, withD.length)}`),
      kpi("우대사항에 명시", fmt(pref), `상세 공고의 ${pctTxt(pref, withD.length)}`),
      kpi("평균 조회수", fmt(avgView), `전체 평균 ${fmt(allAvg)}`)),
    h("div", { class: "grid" },
      h("div", { class: "card", style: "padding:0;grid-column:span 6" }, h("h2", { style: "font-size:14px;margin-bottom:8px", text: "어느 직군에서 찾나" }),
        bars(cats.map(([k, v]) => ({ name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, S.length)}`, onClick: () => set({ cat: state.cat === k ? "" : k }), on: state.cat === k })))),
      h("div", { class: "card", style: "padding:0;grid-column:span 6" }, h("h2", { style: "font-size:14px;margin-bottom:8px", text: "요구 경력" }),
        bars(exp.map(([k, v]) => ({ name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, S.length)}` }))))),
    h("h2", { style: "font-size:14px;margin:16px 0 8px", text: `${t}와 함께 많이 쓰는 기술 · 누르면 전환` }),
    tags(co.map(([k, v]) => [k, v, `${pctTxt(v, S.length)}`]), k => set({ stack: k })))
}

function globalCompare() {
  const g = D.global || {}, last = (g.hn || []).at(-1)
  if (!last || !g.krN) return null
  const rows = Object.keys(g.kr || {}).map(k => ({ k, kr: pct(g.kr[k], g.krN), hn: pct(last.c?.[k] ?? 0, last.n) }))
    .filter(r => r.kr || r.hn).sort((a, b) => Math.max(b.kr, b.hn) - Math.max(a.kr, a.hn)).slice(0, 20)
  const max = Math.max(1, ...rows.flatMap(r => [r.kr, r.hn]))
  return card("한국 vs 해외 기술 수요", `공고 중 그 기술을 언급한 비율 · 한국: 점핏 ${fmt(g.krN)}개 / 해외: HN ${last.m} ${fmt(last.n)}개 · 필터 무관`, {
    cls: "wide", table: { head: ["기술", "한국(%)", "해외(%)", "차이(%p)"], rows: rows.map(r => [r.k, r.kr, r.hn, Math.round((r.kr - r.hn) * 10) / 10]) },
  },
  h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--s1)" }), "한국 (점핏)"), h("span", {}, h("i", { style: "background:var(--s2)" }), "해외 (HN)")),
  h("div", { class: "bars" }, rows.map(r => {
    const el = h("button", { class: "bar pair" + (state.stack === r.k ? " on" : ""), type: "button", "aria-pressed": String(state.stack === r.k),
      "aria-label": `${r.k}: 한국 ${r.kr}%, 해외 ${r.hn}%`, onclick: () => set({ stack: P.some(p => p.st.includes(r.k)) ? r.k : state.stack }) },
      h("span", { class: "name", text: r.k }),
      h("span", { class: "track" },
        h("span", { class: "fill", style: `width:${Math.max(0.5, r.kr / max * 100)}%` }),
        h("span", { class: "fill alt", style: `width:${Math.max(0.5, r.hn / max * 100)}%` })),
      h("span", { class: "val", text: `${r.kr}% · ${r.hn}%` }))
    attachTip(el, () => tipLines(r.k, `한국: ${r.kr}%`, `해외: ${r.hn}%`, r.kr > r.hn ? `한국에서 ${Math.round((r.kr - r.hn) * 10) / 10}%p 더 찾음` : r.hn > r.kr ? `해외에서 ${Math.round((r.hn - r.kr) * 10) / 10}%p 더 찾음` : "비슷함"))
    return el
  })))
}

function globalTrend() {
  const hn = (D.global?.hn || []).filter(m => m.n)
  if (hn.length < 2) return null
  const techs = Object.keys(hn.at(-1).c || {})
  if (!state.trend.some(Boolean)) state.trend = [...techs].sort((a, b) => (hn.at(-1).c[b] ?? 0) - (hn.at(-1).c[a] ?? 0)).slice(0, 4)
  // 색은 슬롯(배열 위치)에 고정: 하나를 꺼도 남은 선의 색은 그대로, 빈 슬롯은 null
  const series = state.trend.map((t, i) => t && ({ name: t, color: SERIES[i], points: hn.map(m => ({ y: pct(m.c?.[t] ?? 0, m.n), label: `${pct(m.c?.[t] ?? 0, m.n)}% (${m.c?.[t] ?? 0}/${m.n})` })) })).filter(Boolean)
  const toggle = t => {
    const cur = [...state.trend], i = cur.indexOf(t)
    if (i >= 0) { if (cur.filter(Boolean).length > 1) cur[i] = null }
    else { const free = cur.indexOf(null); if (free >= 0) cur[free] = t; else if (cur.length < 5) cur.push(t) }
    set({ trend: cur })
  }
  const picked = state.trend.filter(Boolean)
  return card("해외 기술 수요 추이 (최근 6개월)", "HN ‘Who is hiring?’ 글 중 언급 비율 · 아래에서 최대 5개 선택", {
    cls: "wide", table: { head: ["월", ...picked], rows: hn.map(m => [m.m, ...picked.map(t => `${pct(m.c?.[t] ?? 0, m.n)}%`)]) },
  },
  lineChart(hn.map(m => m.m), series, { yFmt: v => `${Math.round(v)}%` }),
  h("div", { class: "tags", style: "margin-top:10px" }, [...techs].sort().map(t => {
    const i = state.trend.indexOf(t)
    return h("button", { class: "tag", type: "button", "aria-pressed": String(i >= 0), onclick: () => toggle(t),
      style: i >= 0 ? `background:${SERIES[i]};color:#fff` : null, text: t })
  })))
}

function historyCard() {
  const hist = D.history || []
  if (hist.length < 2) return card("국내 기술 수요 변화", "", { cls: "wide" },
    h("p", { class: "empty", text: `날마다 기록을 쌓는 중이에요 (${hist.length}일째). 이틀 이상 쌓이면 기술별 공고 수 변화를 그래프로 보여줘요.` }))
  const last = hist.at(-1), top = Object.entries(last.st || {}).sort((a, b) => b[1] - a[1]).slice(0, 5).map(x => x[0])
  const picks = state.stack && !top.includes(state.stack) ? [...top.slice(0, 4), state.stack] : top
  return card("국내 기술 수요 변화", `날짜별 해당 기술 공고 수 (점핏) · ${hist[0].d} ~ ${last.d}`, {
    cls: "wide", table: { head: ["날짜", "전체", ...picks], rows: hist.map(x => [x.d, x.n, ...picks.map(t => x.st?.[t] ?? 0)]) },
  }, lineChart(hist.map(x => x.d.slice(5)), picks.map((t, i) => ({ name: t, color: SERIES[i], points: hist.map(x => ({ y: x.st?.[t] ?? 0, label: `${x.st?.[t] ?? 0}개` })) }))))
}

function saraminCard() {
  const S = D.saramin
  if (!S || !S.total) return null
  return card("사람인 IT 공고 (공식 API)", `IT개발·데이터 전체 ${fmt(S.total)}개 중 ${fmt(S.sample)}개 표본`, { cls: "wide",
    table: { head: ["키워드", "공고 수"], rows: (S.kw || []).slice(0, 40).map(([k, v]) => [k, fmt(v)]) } },
  h("div", { class: "grid" },
    h("div", { style: "grid-column:span 6;min-width:0" }, h("h2", { style: "font-size:14px;margin-bottom:8px", text: "직무·기술 키워드 Top 20" }),
      bars((S.kw || []).slice(0, 20).map(([k, v]) => ({ name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, S.sample)}` })))),
    h("div", { style: "grid-column:span 6;min-width:0" }, h("h2", { style: "font-size:14px;margin-bottom:8px", text: "경력 조건" }),
      bars((S.exp || []).slice(0, 8).map(([k, v]) => ({ name: k, value: v, label: `${fmt(v)} · ${pctTxt(v, S.sample)}` }))),
      h("h2", { style: "font-size:14px;margin:14px 0 8px", text: "지역" }),
      bars((S.loc || []).slice(0, 8).map(([k, v]) => ({ name: k, value: v, label: fmt(v) }))))))
}

function jobsTable(X) {
  const q = state.q.trim().toLowerCase()
  let rows = X.filter(p => !state.stack || p.st.includes(state.stack))
    .filter(p => !q || [p.t, p.c, ...p.st].some(x => String(x).toLowerCase().includes(q)))
  const k = state.sort.key, dir = state.sort.dir
  const val = p => k === "end" ? (p.end ? Date.parse(p.end) : Infinity) : k === "min" ? (p.min ?? 0) : k === "pub" ? Date.parse(p.d?.pub || 0) || 0 : p[k] ?? 0
  rows = rows.sort((a, b) => (val(a) - val(b)) * dir)
  const per = 20, pages = Math.max(1, Math.ceil(rows.length / per))
  state.page = Math.min(state.page, pages - 1)
  const shown = rows.slice(state.page * per, state.page * per + per)
  const th = (key, label) => h("th", { "aria-sort": k === key ? (dir > 0 ? "ascending" : "descending") : null },
    h("button", { type: "button", onclick: () => set({ sort: { key, dir: k === key ? -dir : -1 }, page: 0 }) }, label + (k === key ? (dir > 0 ? " ▲" : " ▼") : "")))
  const search = h("input", { type: "search", placeholder: "공고·회사·기술 검색", "aria-label": "공고 검색", value: state.q,
    oninput: e => { state.q = e.target.value; state.page = 0; const c = jobsTable(filtered()); jobsCard.replaceWith(c); jobsCard = c; const i = c.querySelector("input"); i.focus(); i.setSelectionRange(i.value.length, i.value.length) } })
  const c = card("공고 목록", `${fmt(rows.length)}개${state.stack ? ` · ${state.stack}` : ""} · 제목을 누르면 점핏 공고`, { cls: "wide", right: search },
    h("div", { class: "jobs" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { text: "공고" }), h("th", { text: "기술" }), th("min", "경력"), h("th", { text: "지역" }), th("v", "조회"), th("pub", "게시"), th("end", "마감"))),
      h("tbody", {}, shown.map(p => h("tr", {},
        h("td", {}, (() => { const u = safeUrl(`https://jumpit.saramin.co.kr/position/${encodeURIComponent(p.id)}`); return h("a", { href: u, target: "_blank", rel: "noopener noreferrer", text: p.t }) })(),
          h("div", { class: "muted", text: `${p.c} · ${p.cat.join(", ")}` })),
        h("td", { class: "muted", text: p.st.slice(0, 5).join(", ") }),
        h("td", { text: p.new || p.min === 0 ? (p.max ? `신입~${p.max}년` : "신입") : `${p.min ?? "?"}~${p.max || ""}년` }),
        h("td", { text: p.loc.join(", ") }),
        h("td", { text: fmt(p.v || 0) }),
        h("td", { class: "muted", text: p.d?.pub?.slice(5) ?? "-" }),
        h("td", { class: "muted", text: p.end ? p.end.slice(5, 10) : "상시" }))))),
      !rows.length && h("p", { class: "empty", text: "조건에 맞는 공고가 없어요" })),
    h("div", { class: "pager" },
      h("button", { type: "button", disabled: state.page === 0 || null, onclick: () => set({ page: state.page - 1 }), text: "이전" }),
      `${state.page + 1} / ${pages}`,
      h("button", { type: "button", disabled: state.page >= pages - 1 || null, onclick: () => set({ page: state.page + 1 }), text: "다음" })))
  jobsCard = c
  return c
}
let jobsCard

// ---------- 시작 ----------
async function getJSON(url, ms = 15000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" })
    if (!r.ok) throw new Error("HTTP " + r.status)
    return await r.json()
  } finally { clearTimeout(t) }
}
function clean(p) {
  // 외부 데이터 형식이 깨져도 화면이 죽지 않게 정리
  if (!p || typeof p !== "object" || !Number.isFinite(+p.id)) return null
  const arr = v => Array.isArray(v) ? v.filter(x => typeof x === "string" && x) : []
  const num = v => Number.isFinite(+v) && v !== null ? +v : null
  const d = p.d && typeof p.d === "object" ? { pub: typeof p.d.pub === "string" ? p.d.pub : null, edu: typeof p.d.edu === "string" ? p.d.edu : null,
    age: num(p.d.age), tags: arr(p.d.tags), req: arr(p.d.req), pref: arr(p.d.pref) } : null
  return { id: +p.id, t: String(p.t ?? ""), c: String(p.c ?? ""), cat: arr(p.cat), st: arr(p.st), min: num(p.min), max: num(p.max),
    new: !!p.new, loc: arr(p.loc), v: num(p.v) ?? 0, s: num(p.s) ?? 0, end: typeof p.end === "string" && !isNaN(Date.parse(p.end)) ? p.end : null, d }
}
async function load() {
  const app = $("#app")
  app.replaceChildren(h("p", { class: "msg", text: "불러오는 중…" }))
  try {
    D = await getJSON("jobs.json?t=" + Date.now())
    P = (Array.isArray(D?.positions) ? D.positions : []).map(clean).filter(Boolean)
    if (!P.length) throw new Error("공고 없음")
  } catch (e) {
    console.warn(e)
    app.replaceChildren(h("p", { class: "msg" }, "데이터를 불러오지 못했어요.", h("br"),
      h("button", { class: "reset", type: "button", text: "다시 시도", onclick: load })))
    return
  }
  const u = new Date(D.updated)
  $("#date").textContent = isNaN(u) ? "" : u.toLocaleString("ko-KR", { month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" }) + " 업데이트"
  $("#lead").textContent = `국내 개발자 채용 공고 ${fmt(P.length)}개로 보는 기술 수요 · 무엇이든 누르면 함께 걸러져요`
  // URL 해시로 상태 공유 (#stack=React&cat=...)
  const hs = new URLSearchParams(location.hash.slice(1))
  for (const key of ["cat", "exp", "loc", "stack"]) if (hs.get(key)) state[key] = hs.get(key)
  if (!EXP.some(e => e[0] === state.exp)) state.exp = "all"
  body = h("div")
  app.replaceChildren(buildFilters(), body)
  syncFilters()
  try { renderBody() } catch (e) { console.error(e); body.replaceChildren(h("p", { class: "msg", text: "화면을 그리다 문제가 생겼어요. 필터를 초기화해 보세요." })) }
}
// 상태가 바뀌면 주소에도 기록 (공유·뒤로가기용)
const _set = set
set = function (patch) {
  try { _set(patch) } catch (e) { console.error(e); body.replaceChildren(h("p", { class: "msg", text: "화면을 그리다 문제가 생겼어요. 필터를 초기화해 보세요." })) }
  const hs = new URLSearchParams()
  for (const key of ["cat", "exp", "loc", "stack"]) if (state[key] && state[key] !== "all") hs.set(key, state[key])
  window.history.replaceState(null, "", hs.toString() ? "#" + hs : location.pathname + location.search)
}
load()
