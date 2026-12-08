"use strict"
// 기술 트렌드 리포트. 외부 데이터는 textContent로만 넣음 (innerHTML 사용 안 함)

// ───────── 도우미 ─────────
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
  for (const c of kids.flat(Infinity)) if (c != null && c !== false && c !== "") e.append(c instanceof Node ? c : String(c))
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
// 받침 있으면 a, 없으면 b (영문은 b)
const josa = (w, a, b) => {
  const t = String(w), ch = t.at(-1) || "", c = ch.charCodeAt(0)
  if (c >= 0xac00 && c <= 0xd7a3) return t + ((c - 0xac00) % 28 ? a : b)
  // 영문은 끝소리로 대충 판단 (Python→을, Java→를), 기호·숫자는 받침 없음 취급
  return t + (/[a-z]/i.test(ch) && !/[aeiouy]/i.test(ch) ? a : b)
}
const SERIES = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)"]
const RAMP = ["var(--q0)", "var(--q1)", "var(--q2)", "var(--q3)", "var(--q4)", "var(--q5)", "var(--q6)", "var(--q7)"]
// SVG 좌표 폭을 실제 화면 폭에 맞춰 글자가 커지지 않게
const chartW = () => Math.max(300, Math.min(1000, ($("#app")?.clientWidth || 800) - 40))

// ───────── 툴팁 ─────────
const tip = $("#tip")
function attachTip(el, content) {
  const show = e => {
    tip.replaceChildren(...content())
    tip.style.display = "block"
    const r = el.getBoundingClientRect()
    const x = e?.clientX ?? (r.left + r.width / 2), y = e?.clientY ?? r.top
    const w = tip.offsetWidth, hh = tip.offsetHeight
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 14)) + "px"
    tip.style.top = (y - hh - 14 < 8 ? y + 18 : y - hh - 14) + "px"
  }
  const hide = () => { tip.style.display = "none" }
  el.addEventListener("pointermove", show)
  el.addEventListener("pointerleave", hide)
  el.addEventListener("focus", () => show())
  el.addEventListener("blur", hide)
}
const tipLines = (title, ...lines) => [h("b", { text: title }), ...lines.filter(Boolean).map(l => h("div", { text: l }))]

// ───────── 상태 ─────────
const EXP = [["all", "모든 경력"], ["new", "신입 가능"], ["jr", "1~3년차"], ["mid", "4~7년차"], ["sr", "8년차 이상"]]
const state = { cat: "", exp: "all", loc: "", stack: "", cmp: "", metric: "posts", heat: "share", sort: { key: "v", dir: -1 }, page: 0, q: "", trend: [], open: {} }
let D, P = [], main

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
  if (state.cmp && state.cmp === state.stack) state.cmp = ""
  if (!state.stack) state.cmp = ""
  const y = scrollY
  try { renderAll() } catch (e) { console.error(e); main.replaceChildren(h("p", { class: "msg", text: "화면을 그리다 문제가 생겼어요. 새로고침해 주세요." })) }
  scrollTo(0, y)  // 다시 그려도 보던 위치 유지
  const hs = new URLSearchParams()
  for (const key of ["cat", "exp", "loc", "stack", "cmp"]) if (state[key] && state[key] !== "all") hs.set(key, state[key])
  window.history.replaceState(null, "", hs.toString() ? "#" + hs : location.pathname + location.search)
}
const goTo = id => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())

// ───────── 공통 조각 ─────────
function seg(options, value, onPick, label) {
  return h("div", { class: "seg", role: "group", "aria-label": label },
    options.map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === value), onclick: () => onPick(v), text: t })))
}
function downloadCSV(name, head, rows) {
  // 외부 글자가 =,+,-,@ 로 시작하면 엑셀이 수식으로 실행할 수 있어 ' 를 붙임 (숫자는 그대로)
  const esc = v => {
    let t = String(v ?? "")
    if (typeof v !== "number" && /^[=+\-@\t\r]/.test(t)) t = "'" + t
    return /[",\n\r]/.test(t) || t.startsWith("'") ? `"${t.replace(/"/g, '""')}"` : t
  }
  const csv = "﻿" + [head, ...rows].map(r => r.map(esc).join(",")).join("\n")
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
  const a = h("a", { href: url, download: `${name}.csv` }); document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
// 패널: 제목 + 오른쪽 조작 + 본문 + 아래(표로 보기 · CSV)
function panel(title, sub, { right = null, table = null, note = null } = {}, ...body) {
  const foot = table && h("div", { class: "panel-foot" },
    h("button", { type: "button", text: "CSV 받기", onclick: () => downloadCSV(title, table.head, table.rows) }),
    note && h("span", { class: "n", text: note }))
  const tv = table && h("details", { class: "tv" }, h("summary", { class: "panel-foot", style: "border:0;padding:0;margin:8px 0 0;color:var(--link);font-weight:600;cursor:pointer", text: "표로 보기" }),
    h("div", { class: "table-wrap" }, h("table", { class: "data" }, h("thead", {}, h("tr", {}, table.head.map(x => h("th", { text: x })))),
      h("tbody", {}, table.rows.slice(0, 300).map(r => h("tr", {}, r.map(x => h("td", { text: x }))))))))
  return h("div", { class: "panel" },
    h("div", { class: "panel-h" }, h("div", {}, h("h3", { text: title }), sub && h("div", { class: "sub", text: sub })), right),
    ...body, tv, foot)
}
function section(id, num, title, story, ...content) {
  return h("section", { class: "sec", id, "aria-labelledby": id + "-h" },
    h("div", { class: "sec-h" }, h("h2", { id: id + "-h", text: title }), h("span", { class: "leader", "aria-hidden": "true" }), h("span", { class: "num", text: num })),
    story ? h("div", { class: "split" }, h("div", { class: "story" }, story), h("div", {}, ...content)) : h("div", {}, ...content))
}
// 문장 속에서 눌러 필터를 거는 단어
const act = (label, patch, jump) => h("button", { class: "ins-btn", type: "button", onclick: () => { set(patch); if (jump) goTo(jump) }, text: label })
const para = (...parts) => h("p", {}, ...parts)

// 막대 (SO 스타일): rows=[{name, value, label, sub, on, onClick, tip}]
function bars(rows, { key, limit = 12, rank = true, empty = "해당하는 공고가 없어요" } = {}) {
  if (!rows.length) return h("p", { class: "empty", text: empty })
  const open = key && state.open[key], shown = key && !open ? rows.slice(0, limit) : rows
  const max = Math.max(...rows.map(r => r.value), 1)
  const list = h("div", { class: "bars", role: "list" }, shown.map((r, i) => {
    const el = h(r.onClick ? "button" : "div", {
      class: "bar" + (r.on ? " on" : "") + (r.onClick ? "" : " static") + (rank ? "" : " norank"), type: r.onClick ? "button" : null,
      role: r.onClick ? null : "listitem", "aria-pressed": r.onClick ? String(!!r.on) : null, onclick: r.onClick,
      "aria-label": `${r.name}: ${r.label}${r.sub ? ", " + r.sub : ""}`,
    },
      rank && h("span", { class: "rk", text: i + 1 }),
      h("span", { class: "name", text: r.name, title: r.name }),
      h("span", { class: "track" }, h("span", { class: "fill", style: `width:calc(${Math.max(0.4, r.value / max * 100)}% - ${r.value / max * 90}px)` }),
        h("span", { class: "val" }, r.label, r.sub && h("small", { text: r.sub }))))
    if (r.tip) attachTip(el, () => r.tip)
    return el
  }))
  const more = key && rows.length > limit && h("button", { class: "more", type: "button", "aria-expanded": String(!!open),
    onclick: () => set({ open: { ...state.open, [key]: !open } }), text: open ? "접기" : `전체 보기 (${rows.length - limit}개 숨김)` })
  return h("div", {}, list, more)
}
function tagList(entries, { onClick, colorOf } = {}) {
  if (!entries.length) return h("p", { class: "empty", text: "데이터가 없어요" })
  return h("div", { class: "tags" }, entries.map(([k, v, t]) => {
    const color = colorOf?.(k)
    return h(onClick ? "button" : "span", { class: "tag", type: onClick ? "button" : null, onclick: onClick && (() => onClick(k)),
      "aria-pressed": onClick ? String(!!color) : null, style: color ? `background:${color}` : null }, k, (t ?? v) != null && h("b", { text: t ?? fmt(v) }))
  }))
}
function kpi(k, v, sub) { return h("div", { class: "kpi" }, h("div", { class: "k", text: k }), h("div", { class: "v", text: v }), sub && h("div", { class: "s", text: sub })) }

// 꺾은선: 한 축, 끝 라벨 직접 표시, 십자선 툴팁
function lineChart(xs, series, { yFmt = v => v } = {}) {
  const W = chartW(), H = 280, L = 44, R = 110, T = 14, B = 28
  const max = Math.max(1, ...series.flatMap(sr => sr.points.map(p => p.y)))
  const step = max > 50 ? 20 : max > 20 ? 10 : 5, nice = Math.ceil(max / step) * step
  const x = i => L + (xs.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (xs.length - 1))
  const y = v => T + (H - T - B) * (1 - v / nice)
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": series.map(sr => sr.name).join(", ") + " 추이 그래프" })
  for (let v = 0; v <= nice; v += step) svg.append(s("line", { class: "gridline", x1: L, x2: W - R, y1: y(v), y2: y(v) }), s("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, yFmt(v)))
  xs.forEach((t, i) => { if (xs.length <= 10 || i % Math.ceil(xs.length / 10) === 0 || i === xs.length - 1) svg.append(s("text", { x: x(i), y: H - 8, "text-anchor": "middle" }, t)) })
  const ends = series.map(sr => ({ sr, y: y(sr.points.at(-1)?.y ?? 0) })).sort((a, b) => a.y - b.y)
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15
  for (const sr of series) {
    svg.append(s("path", { d: sr.points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.y)}`).join(""), fill: "none", stroke: sr.color, "stroke-width": 2.25, "stroke-linejoin": "round", "stroke-linecap": "round" }))
    sr.points.forEach((p, i) => svg.append(s("circle", { cx: x(i), cy: y(p.y), r: 4.5, fill: sr.color, stroke: "var(--paper)", "stroke-width": 2 })))
  }
  for (const e of ends) svg.append(s("circle", { cx: W - R + 10, cy: e.y, r: 4, fill: e.sr.color }), s("text", { class: "endlabel", x: W - R + 18, y: e.y + 4 }, e.sr.name))
  const guide = s("line", { x1: 0, x2: 0, y1: T, y2: H - B, stroke: "var(--ink-3)", "stroke-width": 1, opacity: 0 })
  svg.append(guide)
  xs.forEach((t, i) => {
    const w = xs.length === 1 ? W - L - R : (W - L - R) / (xs.length - 1)
    const hit = s("rect", { x: x(i) - w / 2, y: T, width: w, height: H - T - B, fill: "transparent", tabindex: 0, "aria-label": t })
    const on = () => { guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.setAttribute("opacity", .6) }
    hit.addEventListener("pointerenter", on); hit.addEventListener("focus", on)
    hit.addEventListener("pointerleave", () => guide.setAttribute("opacity", 0))
    attachTip(hit, () => tipLines(t, ...[...series].sort((a, b) => (b.points[i]?.y ?? 0) - (a.points[i]?.y ?? 0)).map(sr => `${sr.name}  ${sr.points[i]?.label ?? yFmt(sr.points[i]?.y ?? 0)}`)))
    svg.append(hit)
  })
  return h("div", {}, series.length > 1 && h("div", { class: "legend" }, series.map(sr => h("span", {}, h("i", { style: `background:${sr.color}` }), sr.name))), svg)
}
function columns(days) {
  const W = chartW(), H = 200, L = 34, B = 26, T = 10
  const max = Math.max(...days.map(d => d[1]), 1), bw = (W - L) / days.length
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "날짜별 새 공고 수" })
  for (let i = 0; i <= 2; i++) { const v = Math.round(max * i / 2), yy = T + (H - T - B) * (1 - v / max); svg.append(s("line", { class: "gridline", x1: L, x2: W, y1: yy, y2: yy }), s("text", { x: L - 6, y: yy + 4, "text-anchor": "end" }, v)) }
  days.forEach(([d, v], i) => {
    const hgt = (H - T - B) * v / max, xx = L + i * bw + 1
    const r = s("rect", { x: xx, y: H - B - hgt, width: Math.max(2, bw - 3), height: Math.max(1, hgt), rx: Math.min(4, bw / 3), fill: "var(--s1)", tabindex: 0, "aria-label": `${d} ${v}개` })
    attachTip(r, () => tipLines(d, `새 공고 ${fmt(v)}개`))
    svg.append(r)
    if (i % Math.ceil(days.length / 10) === 0 || i === days.length - 1) svg.append(s("text", { x: xx + bw / 2, y: H - 8, "text-anchor": "middle" }, d.slice(5).replace("-", "/")))
  })
  return svg
}

// ───────── 전체 그리기 ─────────
function renderAll() {
  const B = base(), X = filtered()
  const top = count(X, p => p.st)
  const companies = new Set(X.map(p => p.c)).size
  const newN = X.filter(p => p.new || p.min === 0).length
  const withD = X.filter(p => p.d)
  const scope = [state.cat, state.exp !== "all" && EXP.find(e => e[0] === state.exp)[1], state.loc].filter(Boolean).join(" · ") || "전체"
  const nodes = []

  // 머리말: 자동 생성 헤드라인
  const t1 = top[0]
  nodes.push(h("header", { class: "hero" },
    h("div", { class: "eyebrow", text: `DEV JOB MARKET REPORT · ${String(D.updated || "").slice(0, 10)}` }),
    h("h1", { text: "지금 개발자에게 요구되는 기술" }),
    h("p", { class: "headline" }, t1 ? [`${scope === "전체" ? "국내 개발 공고" : scope + " 공고"} `, h("strong", { text: fmt(X.length) + "개" }), " 중 ",
      h("strong", { text: pctTxt(t1[1], X.length) }), "가 ", h("strong", { text: t1[0] }), `${josa(t1[0], "을", "를").slice(String(t1[0]).length)} 요구해요.`,
      top[1] ? [" 그다음은 ", h("strong", { text: top[1][0] }), `(${pctTxt(top[1][1], X.length)})`, top[2] ? [", ", h("strong", { text: top[2][0] }), `(${pctTxt(top[2][1], X.length)})`] : "", " 순이에요."] : ""]
      : "조건에 맞는 공고가 없어요. 필터를 바꿔 보세요.")))

  // 문장형 필터
  const cats = count(P, p => p.cat).map(x => x[0]), locs = count(P, p => p.loc)
  nodes.push(h("div", { class: "sentence", role: "search", "aria-label": "필터" },
    h("select", { "aria-label": "직군", onchange: e => set({ cat: e.target.value }) }, h("option", { value: "", text: "모든 직군" }), cats.map(c => h("option", { value: c, text: c, selected: state.cat === c || null }))),
    "의 ",
    h("select", { "aria-label": "경력", onchange: e => set({ exp: e.target.value }) }, EXP.map(([v, t]) => h("option", { value: v, text: t, selected: state.exp === v || null }))),
    " · ",
    h("select", { "aria-label": "지역", onchange: e => set({ loc: e.target.value }) }, h("option", { value: "", text: "모든 지역" }), locs.map(([c, n]) => h("option", { value: c, text: `${c} (${n})`, selected: state.loc === c || null }))),
    " 공고 ", h("span", { class: "count", text: fmt(X.length) + "개" }), "를 보고 있어요",
    state.stack && [" · 기술 ", h("button", { class: "chip", type: "button", "aria-label": `${state.stack} 선택 해제`, onclick: () => set({ stack: "" }) }, state.stack, " ✕")],
    (state.cat || state.loc || state.stack || state.exp !== "all") && h("button", { class: "reset", type: "button", text: "초기화", onclick: () => set({ cat: "", exp: "all", loc: "", stack: "" }) })))

  const mins = X.map(p => p.min).filter(Number.isFinite)
  nodes.push(h("div", { class: "kpis" },
    kpi("공고", fmt(X.length), scope === "전체" ? "점핏 개발 공고 전체" : `전체 ${fmt(P.length)}개 중 ${pctTxt(X.length, P.length)}`),
    kpi("회사", fmt(companies), `회사당 평균 ${(X.length / Math.max(companies, 1)).toFixed(1)}개`),
    kpi("신입 가능", pctTxt(newN, X.length), `${fmt(newN)}개 공고`),
    kpi("평균 최소 경력", mins.length ? (mins.reduce((a, b) => a + b, 0) / mins.length).toFixed(1) + "년" : "-", "공고가 요구하는 최소 연차"),
    kpi("학력 무관", pctTxt(withD.filter(p => p.d.edu === "무관").length, withD.length), "학력 조건 없는 공고"),
    kpi("7일 내 마감", fmt(X.filter(p => p.end && Date.parse(p.end) >= Date.now() && (Date.parse(p.end) - Date.now()) / 864e5 <= 7).length), "지금 지원 가능")))

  nodes.push(section("s-insight", "1", "한눈에 보기", null, insights(X, top)))

  // 2. 인기 기술
  const metricFn = { posts: p => p.st, req: p => p.d?.req, pref: p => p.d?.pref }[state.metric]
  const mtop = count(state.metric === "posts" ? X : withD, metricFn), denom = state.metric === "posts" ? X.length : withD.length
  const mName = { posts: "기술스택에 올린", req: "자격요건(필수)에 적은", pref: "우대사항에 적은" }[state.metric]
  const reqTop = count(withD, p => p.d.req)[0], prefTop = count(withD, p => p.d.pref)[0]
  nodes.push(section("s-top", "2", "가장 많이 찾는 기술",
    [para(`${scope === "전체" ? "전체" : scope} 공고 ${fmt(X.length)}개에서 각 기술이 나온 공고 비율이에요. `, h("strong", { text: "필수" }), "와 ", h("strong", { text: "우대" }), "로 나눠 보면 회사가 꼭 원하는 기술과 있으면 좋은 기술이 갈려요."),
      reqTop && prefTop && para("필수로 가장 많이 적힌 기술은 ", act(reqTop[0], { stack: reqTop[0] }, "s-deep"), ", 우대로 가장 많이 적힌 기술은 ", act(prefTop[0], { stack: prefTop[0] }, "s-deep"), "이에요."),
      h("p", { class: "q", text: "막대를 누르면 그 기술의 상세 분석으로 이동해요." })],
    panel("인기 기술 순위", `${mName} 공고 비율 · 기준 ${fmt(denom)}개`, {
      right: seg([["posts", "전체"], ["req", "필수"], ["pref", "우대"]], state.metric, v => set({ metric: v }), "기준"),
      table: { head: ["순위", "기술", "공고 수", "비율(%)"], rows: mtop.map(([k, v], i) => [i + 1, k, v, pct(v, denom)]) },
    }, bars(mtop.slice(0, 60).map(([k, v]) => ({
      name: k, value: v, label: pctTxt(v, denom), sub: `${fmt(v)}개`, on: state.stack === k,
      onClick: () => { const on = state.stack !== k; set({ stack: on ? k : "" }); if (on) goTo("s-deep") },
      tip: tipLines(k, `${mName} 공고 ${fmt(v)}개 (${pctTxt(v, denom)})`, "누르면 상세 분석"),
    })), { key: "top", limit: 15 }))))

  nodes.push(section("s-matrix", "3", "직군별로 찾는 기술", null, heatmap(B), roleBars(B)))
  nodes.push(section("s-deep", "4", state.stack ? (state.cmp ? `${state.stack} vs ${state.cmp}` : `${state.stack} 깊게 보기`) : "기술 깊게 보기", null, deep(X)))
  nodes.push(section("s-req", "5", "지원 조건", null, h("div", { class: "cols3" }, careerPanel(X), eduPanel(withD), locPanel(X))))
  nodes.push(section("s-flow", "6", "시장 흐름", null, ...flowPanels(withD)))
  nodes.push(section("s-global", "7", "한국 vs 해외", globalStory(), globalCompare(), globalTrend()))
  const tg = count(withD, p => p.d.tags)
  nodes.push(section("s-co", "8", "회사 특징", null, panel("공고에 붙은 회사 특징·혜택", `상세 정보 공고 ${fmt(withD.length)}개 기준 · 숫자는 비율`, {
    table: { head: ["태그", "공고 수", "비율(%)"], rows: tg.map(([k, v]) => [k, v, pct(v, withD.length)]) },
  }, tagList(tg.slice(0, 30).map(([k, v]) => [k, v, pctTxt(v, withD.length)])))))
  nodes.push(section("s-jobs", "9", "공고 찾기", null, jobsPanel(X)))
  nodes.push(section("s-method", "", "데이터와 방법", null, h("ul", { class: "method" },
    h("li", { text: `점핏에 올라온 개발 공고 전체 ${fmt(P.length)}개와 각 공고의 상세 정보를 30분마다 모아요.` }),
    h("li", { text: "직군·지역이 여러 개인 공고는 각각에 한 번씩 세요. 비율의 분모는 현재 조건의 공고 수예요." }),
    h("li", { text: "‘필수’·‘우대’는 자격요건·우대사항 글에 기술 이름이 적혀 있는지로 판단해요. 단순 글자 일치라 오차가 있어요." }),
    h("li", { text: "해외는 Hacker News 월간 ‘Who is hiring?’ 글 중 기술 이름이 나온 글의 비율이에요. 커뮤니티 표본이라 시장 전체와 다를 수 있어요." }),
    h("li", { text: "국내 추이는 하루 한 번 기록을 쌓아 그려요." }))))

  main.replaceChildren(...nodes)
  buildToc()
}

// 1. 자동 인사이트 (필터에 따라 바뀜, 단어를 누르면 이동)
function insights(X, top) {
  const items = []
  if (top[0]) items.push(["가장 많이 찾는 기술", [act(top[0][0], { stack: top[0][0] }, "s-deep"), ` — 공고의 ${pctTxt(top[0][1], X.length)}`]])
  const cats = count(X, p => p.cat)
  if (cats[0] && !state.cat) {
    const ct = count(X.filter(p => p.cat.includes(cats[0][0])), p => p.st)[0]
    items.push(["공고가 가장 많은 직군", [act(cats[0][0], { cat: cats[0][0] }), ` ${fmt(cats[0][1])}개`, ct ? [" · 주로 ", act(ct[0], { cat: cats[0][0], stack: ct[0] }, "s-deep")] : ""]])
  }
  if (X.length && X.length < P.length) {
    const all = new Map(count(P, p => p.st))
    const lift = top.filter(([, v]) => v >= 5).map(([k, v]) => [k, (v / X.length) / ((all.get(k) || 1) / P.length)]).sort((a, b) => b[1] - a[1])[0]
    if (lift && lift[1] > 1.3) items.push(["이 조건에서 유독 많이 찾는 기술", [act(lift[0], { stack: lift[0] }, "s-deep"), ` — 전체 평균의 ${lift[1].toFixed(1)}배`]])
  }
  const newN = X.filter(p => p.new || p.min === 0).length
  items.push(["신입 기회", [`${pctTxt(newN, X.length)} (${fmt(newN)}개)`, state.exp !== "new" ? [" · ", act("신입 가능만 보기", { exp: "new" })] : ""]])
  const g = D.global, last = g?.hn?.at(-1)
  if (last && g.krN) {
    const gap = Object.keys(g.kr || {}).map(k => [k, pct(last.c?.[k] ?? 0, last.n) - pct(g.kr[k], g.krN)]).sort((a, b) => b[1] - a[1])[0]
    if (gap && gap[1] > 3) items.push(["해외에서 더 뜨는 기술", [h("strong", { text: gap[0] }), ` — 해외 비율이 국내보다 ${gap[1].toFixed(1)}%p 높아요`]])
  }
  const soon = X.filter(p => p.end && Date.parse(p.end) >= Date.now() && (Date.parse(p.end) - Date.now()) / 864e5 <= 3)
  if (soon.length) items.push(["3일 안에 마감", [`${fmt(soon.length)}개 · `, act("마감 임박순으로 보기", { sort: { key: "end", dir: 1 } }, "s-jobs")]])
  return h("div", { class: "kpis", style: "grid-template-columns:repeat(auto-fit,minmax(260px,1fr));background:none;border:0;gap:12px" },
    items.map(([k, v]) => h("div", { class: "kpi", style: "border:1px solid var(--line);border-radius:14px" }, h("div", { class: "k", text: k }), h("div", { style: "font-size:17px;font-weight:600;margin-top:6px;line-height:1.75" }, v))))
}

function heatmap(B) {
  const cats = count(B, p => p.cat).slice(0, 12).map(x => x[0])
  const sts = count(B, p => p.st).slice(0, 15).map(x => x[0])
  if (!cats.length || !sts.length) return panel("직군 × 기술", "", {}, h("p", { class: "empty", text: "데이터가 없어요" }))
  const cell = {}, catN = {}
  for (const c of cats) { const ps = B.filter(p => p.cat.includes(c)); catN[c] = ps.length; for (const t of sts) cell[c + "|" + t] = ps.filter(p => p.st.includes(t)).length }
  const val = (c, t) => state.heat === "share" ? pct(cell[c + "|" + t], catN[c]) : cell[c + "|" + t]
  const max = Math.max(1, ...cats.flatMap(c => sts.map(t => val(c, t))))
  const step = v => v <= 0 ? 0 : Math.min(7, 1 + Math.floor(v / max * 6.999))
  const unit = state.heat === "share" ? "%" : "개"
  const dimC = c => state.cat && state.cat !== c, dimT = t => state.stack && state.stack !== t
  const table = h("table", {},
    h("thead", {}, h("tr", {}, h("th"), sts.map(t => h("th", { scope: "col", class: dimT(t) ? "dim" : null }, h("span", { text: t }))))),
    h("tbody", {}, cats.map(c => h("tr", {}, h("th", { scope: "row", class: dimC(c) ? "dim" : null, text: c, title: `${c} (${catN[c]}개)` }), sts.map(t => {
      const v = val(c, t), k = step(v)
      const td = h("td", { class: [k >= 5 ? "hi" : "", dimC(c) || dimT(t) ? "dim" : ""].join(" ").trim() || null,
        style: `background:${RAMP[k]}`, tabindex: 0, text: v ? Math.round(v) : "", "aria-label": `${c}에서 ${t}: ${v}${unit}`,
        onclick: () => set({ cat: c, stack: t }), onkeydown: e => { if (e.key === "Enter") set({ cat: c, stack: t }) } })
      attachTip(td, () => tipLines(`${c} × ${t}`, `${c} 공고 ${fmt(catN[c])}개 중 ${fmt(cell[c + "|" + t])}개 (${pctTxt(cell[c + "|" + t], catN[c])})`, "누르면 이 조합으로 걸러 보기"))
      return td
    })))))
  return panel("직군 × 기술 히트맵", state.heat === "share" ? "각 직군 공고 중 그 기술을 요구하는 비율 — 가로줄끼리 비교하세요" : "직군·기술 조합별 공고 수", {
    right: seg([["share", "비율"], ["count", "공고 수"]], state.heat, v => set({ heat: v }), "히트맵 기준"),
    table: { head: ["직군", ...sts], rows: cats.map(c => [c, ...sts.map(t => val(c, t))]) },
    note: "칸을 누르면 그 조합으로 필터",
  }, h("div", { class: "heat" }, table),
  h("div", { class: "scale", "aria-hidden": "true" }, "적음", RAMP.slice(1).map(c => h("span", { class: "sw", style: `background:${c}` })), "많음",
    h("span", { style: "margin-left:8px", text: `· 최대 ${Math.round(max)}${unit}` })))
}
function roleBars(B) {
  const cats = count(B, p => p.cat)
  return panel("직군별 공고 수", "누르면 그 직군으로 걸러져요", {
    table: { head: ["직군", "공고 수", "비율(%)"], rows: cats.map(([k, v]) => [k, v, pct(v, B.length)]) },
  }, bars(cats.map(([k, v]) => {
    const ts = count(B.filter(p => p.cat.includes(k)), p => p.st).slice(0, 3).map(x => x[0]).join(", ")
    return { name: k, value: v, label: `${fmt(v)}개`, sub: pctTxt(v, B.length), on: state.cat === k, onClick: () => set({ cat: state.cat === k ? "" : k }), tip: tipLines(k, `공고 ${fmt(v)}개`, ts && `많이 찾는 기술: ${ts}`) }
  }), { key: "roles", limit: 10 }))
}

function profile(X, t) {
  const S = X.filter(p => p.st.includes(t)), W = X.filter(p => p.d)
  return {
    n: S.length, share: pct(S.length, X.length),
    req: pct(W.filter(p => p.d.req.includes(t)).length, W.length), pref: pct(W.filter(p => p.d.pref.includes(t)).length, W.length),
    cats: count(S, p => p.cat), co: count(S, p => p.st.filter(x => x !== t)),
    exp: [["신입", p => (p.min ?? 0) === 0], ["1~3년", p => p.min >= 1 && p.min <= 3], ["4~7년", p => p.min >= 4 && p.min <= 7], ["8년+", p => p.min >= 8]].map(([k, f]) => [k, S.filter(f).length]),
    view: S.length ? Math.round(S.reduce((a, p) => a + (p.v || 0), 0) / S.length) : 0,
    newShare: pct(S.filter(p => p.new || p.min === 0).length, S.length),
  }
}
// 한 기술이면 단일 막대, 비교면 짝 막대
function pairBars(ra, rb, denA, denB, nameA, nameB, onPick) {
  const keys = [...new Set([...ra.map(x => x[0]), ...(rb || []).map(x => x[0])])].slice(0, 8)
  const ma = new Map(ra), mb = new Map(rb || [])
  if (!rb) return bars(keys.map(k => ({ name: k, value: pct(ma.get(k) || 0, denA), label: pctTxt(ma.get(k) || 0, denA), sub: `${fmt(ma.get(k) || 0)}개`,
    onClick: onPick && (() => onPick(k)), on: onPick && state.cat === k })), { rank: false })
  const mx = Math.max(1, ...keys.flatMap(k => [pct(ma.get(k) || 0, denA), pct(mb.get(k) || 0, denB)]))
  return h("div", { class: "bars", role: "list" }, keys.map(k => {
    const a = pct(ma.get(k) || 0, denA), b = pct(mb.get(k) || 0, denB)
    const el = h("div", { class: "bar pair norank static", role: "listitem", tabindex: 0, "aria-label": `${k}: ${nameA} ${a}%, ${nameB} ${b}%` },
      h("span", { class: "name", text: k }),
      h("span", { class: "track" },
        h("span", { class: "row" }, h("span", { class: "fill", style: `width:calc(${Math.max(.4, a / mx * 100)}% - ${a / mx * 60}px)` }), h("span", { class: "val", text: a + "%" })),
        h("span", { class: "row" }, h("span", { class: "fill b", style: `width:calc(${Math.max(.4, b / mx * 100)}% - ${b / mx * 60}px)` }), h("span", { class: "val", text: b + "%" }))))
    attachTip(el, () => tipLines(k, `${nameA}: ${a}%`, `${nameB}: ${b}%`))
    return el
  }))
}
function deep(X) {
  const stacks = count(X, p => p.st)
  if (!state.stack) return panel("기술을 골라 보세요", "어느 직군·경력에서 찾는지, 함께 쓰는 기술, 다른 기술과의 비교까지 보여줘요", {},
    tagList(stacks.slice(0, 24), { onClick: k => set({ stack: k }) }),
    h("p", { class: "empty", style: "margin-top:10px" }, "또는 ", h("kbd", { text: "/" }), " 키로 바로 찾기"))
  const A = profile(X, state.stack), Bp = state.cmp ? profile(X, state.cmp) : null
  const pick = (value, onChange, label, withEmpty) => h("select", { "aria-label": label, onchange: e => onChange(e.target.value) },
    withEmpty && h("option", { value: "", text: "＋ 비교할 기술" }),
    [...new Set([value, ...stacks.slice(0, 80).map(x => x[0])].filter(Boolean))].map(k => h("option", { value: k, text: k, selected: value === k || null })))
  const head = h("div", { class: "vs" },
    h("div", { class: "side", style: "border-color:var(--s1);box-shadow:inset 4px 0 0 var(--s1)" }, h("div", { class: "t" }, pick(state.stack, v => set({ stack: v }), "기술")),
      h("div", { class: "m", text: `공고 ${fmt(A.n)}개 · 전체의 ${A.share}%` })),
    h("div", { class: "x", text: "VS" }),
    h("div", { class: "side", style: Bp ? "border-color:var(--s2);box-shadow:inset 4px 0 0 var(--s2)" : "border-style:dashed" }, h("div", { class: "t" }, pick(state.cmp, v => set({ cmp: v }), "비교할 기술", true)),
      h("div", { class: "m", text: Bp ? `공고 ${fmt(Bp.n)}개 · 전체의 ${Bp.share}%` : "골라서 나란히 비교해 보세요" })))
  const stat = (k, a, b, unit = "") => h("div", { class: "kpi" }, h("div", { class: "k", text: k }),
    h("div", { class: "v" }, h("span", { style: Bp ? "color:var(--s1)" : null, text: a + unit }), Bp && [h("span", { style: "color:var(--ink-3);font-size:16px;font-weight:600", text: "  vs  " }), h("span", { style: "color:var(--s2)", text: b + unit })]))
  const c0 = A.cats[0], co0 = A.co[0]
  const story = !Bp && h("p", { style: "color:var(--ink-2);margin:0 0 14px;font-size:16px" }, josa(state.stack, "은", "는"), " ",
    c0 ? [act(c0[0], { cat: c0[0] }), `에서 가장 많이 찾고(${pctTxt(c0[1], A.n)}), `] : "",
    co0 ? ["함께 가장 많이 쓰는 기술은 ", act(co0[0], { cmp: co0[0] }), `(${pctTxt(co0[1], A.n)})이에요. `] : "",
    `자격요건에 필수로 적은 공고는 ${A.req}%, 우대는 ${A.pref}%예요.`)
  const rowsOf = (k, fa, fb) => [k, fa, ...(Bp ? [fb] : [])]
  return panel(Bp ? `${state.stack} vs ${state.cmp}` : `${state.stack} 분석`, `${[state.cat, state.loc].filter(Boolean).join(" · ") || "전체"} 공고 기준`, {
    right: h("button", { class: "more", style: "margin:0", type: "button", text: "선택 해제", onclick: () => set({ stack: "" }) }),
    table: { head: ["항목", state.stack, ...(Bp ? [state.cmp] : [])], rows: [
      rowsOf("공고 수", A.n, Bp?.n), rowsOf("공고 비율(%)", A.share, Bp?.share), rowsOf("필수(%)", A.req, Bp?.req),
      rowsOf("우대(%)", A.pref, Bp?.pref), rowsOf("신입 가능(%)", A.newShare, Bp?.newShare), rowsOf("평균 조회수", A.view, Bp?.view)] },
  }, head, story,
  h("div", { class: "kpis", style: "margin:0 0 18px" }, stat("공고 비율", A.share, Bp?.share, "%"), stat("필수로 요구", A.req, Bp?.req, "%"), stat("우대", A.pref, Bp?.pref, "%"), stat("신입 가능", A.newShare, Bp?.newShare, "%"), stat("평균 조회수", fmt(A.view), Bp && fmt(Bp.view))),
  Bp && h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--s1)" }), state.stack), h("span", {}, h("i", { style: "background:var(--s2)" }), state.cmp)),
  h("div", { class: "cols2" },
    h("div", {}, h("h3", { style: "font-size:15px;margin:0 0 8px", text: "어느 직군에서 찾나" }), pairBars(A.cats, Bp?.cats, A.n, Bp?.n, state.stack, state.cmp, k => set({ cat: state.cat === k ? "" : k }))),
    h("div", {}, h("h3", { style: "font-size:15px;margin:0 0 8px", text: "요구 경력" }), pairBars(A.exp, Bp?.exp, A.n, Bp?.n, state.stack, state.cmp))),
  h("h3", { style: "font-size:15px;margin:20px 0 8px", text: `${josa(state.stack, "과", "와")} 함께 쓰는 기술 · 누르면 비교` }),
  tagList(A.co.slice(0, 18).map(([k, v]) => [k, v, pctTxt(v, A.n)]), { onClick: k => set({ cmp: state.cmp === k ? "" : k }), colorOf: k => k === state.cmp ? "var(--s2)" : null }))
}

function careerPanel(X) {
  const buckets = [["신입", p => (p.min ?? 0) === 0], ["1~2년", p => p.min >= 1 && p.min <= 2], ["3~4년", p => p.min >= 3 && p.min <= 4],
    ["5~6년", p => p.min >= 5 && p.min <= 6], ["7~9년", p => p.min >= 7 && p.min <= 9], ["10년+", p => p.min >= 10]]
  const rows = buckets.map(([k, f]) => [k, X.filter(f).length])
  return panel("요구 경력", "공고의 최소 경력", { table: { head: ["경력", "공고 수", "비율(%)"], rows: rows.map(([k, v]) => [k, v, pct(v, X.length)]) } },
    bars(rows.map(([k, v]) => ({ name: k, value: v, label: pctTxt(v, X.length), sub: `${fmt(v)}개` })), { rank: false }))
}
function eduPanel(W) {
  const order = ["무관", "고등학교졸업 이상", "대학졸업(2,3년) 이상", "대학교졸업(4년) 이상", "석사졸업 이상", "박사졸업"]
  const m = new Map(count(W, p => p.d.edu))
  const rows = [...order.filter(k => m.has(k)), ...[...m.keys()].filter(k => !order.includes(k))].map(k => [k.replace("졸업", "").replace(" 이상", "↑"), m.get(k)])
  return panel("학력 조건", "상세 정보 공고 기준", { table: { head: ["학력", "공고 수", "비율(%)"], rows: rows.map(([k, v]) => [k, v, pct(v, W.length)]) } },
    bars(rows.map(([k, v]) => ({ name: k, value: v, label: pctTxt(v, W.length), sub: `${fmt(v)}개` })), { rank: false }))
}
function locPanel(X) {
  const rows = count(X, p => p.loc)
  return panel("근무 지역", "누르면 그 지역만", { table: { head: ["지역", "공고 수", "비율(%)"], rows: rows.map(([k, v]) => [k, v, pct(v, X.length)]) } },
    bars(rows.map(([k, v]) => ({ name: k, value: v, label: pctTxt(v, X.length), sub: `${fmt(v)}개`, on: state.loc === k, onClick: () => set({ loc: state.loc === k ? "" : k }) })), { rank: false, key: "loc", limit: 6 }))
}
function flowPanels(W) {
  const days = count(W.filter(p => p.d.pub), p => p.d.pub).sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-30)
  const out = [panel("날짜별 새 공고 (최근 30일)", "지금 열려 있는 공고의 게시일", { table: { head: ["날짜", "새 공고"], rows: days } },
    days.length ? columns(days) : h("p", { class: "empty", text: "게시일 정보가 없어요" }))]
  const hist = D.history || []
  if (hist.length < 2) out.push(panel("국내 기술 수요 변화", "", {}, h("p", { class: "empty", text: `하루 한 번 기록을 쌓는 중이에요 (${hist.length}일째). 이틀 이상 쌓이면 기술별 공고 수 변화를 그려요.` })))
  else {
    const last = hist.at(-1)
    const picks = [...new Set([state.stack, state.cmp, ...Object.entries(last.st || {}).sort((a, b) => b[1] - a[1]).map(x => x[0])].filter(Boolean))].slice(0, 5)
    out.push(panel("국내 기술 수요 변화", `기술별 공고 수 · ${hist[0].d} ~ ${last.d}`, { table: { head: ["날짜", "전체", ...picks], rows: hist.map(x => [x.d, x.n, ...picks.map(t => x.st?.[t] ?? 0)]) } },
      lineChart(hist.map(x => x.d.slice(5).replace("-", "/")), picks.map((t, i) => ({ name: t, color: SERIES[i], points: hist.map(x => ({ y: x.st?.[t] ?? 0, label: `${x.st?.[t] ?? 0}개` })) })))))
  }
  return out
}

function globalStory() {
  const g = D.global, last = g?.hn?.at(-1)
  if (!last || !g.krN) return null
  const rows = Object.keys(g.kr || {}).map(k => [k, pct(g.kr[k], g.krN), pct(last.c?.[k] ?? 0, last.n)])
  if (!rows.length) return null
  const kr = [...rows].sort((a, b) => (b[1] - b[2]) - (a[1] - a[2]))[0], hn = [...rows].sort((a, b) => (b[2] - b[1]) - (a[2] - a[1]))[0]
  return [para("같은 기술 사전으로 국내(점핏)와 해외(Hacker News 채용 글)에서 기술이 언급된 공고 비율을 비교했어요."),
    para("국내에서 유독 많이 찾는 기술은 ", act(kr[0], { stack: kr[0] }, "s-deep"), ` (${kr[1]}% vs ${kr[2]}%), 해외에서 더 많이 찾는 기술은 `, h("strong", { text: hn[0] }), ` (${hn[2]}% vs ${hn[1]}%)이에요.`),
    h("p", { class: "q", text: "필터와 상관없이 전체 공고 기준이에요. 해외 표본은 커뮤니티 글이라 시장 전체와 다를 수 있어요." })]
}
function globalCompare() {
  const g = D.global || {}, last = (g.hn || []).at(-1)
  if (!last || !g.krN) return panel("한국 vs 해외", "", {}, h("p", { class: "empty", text: "해외 데이터가 아직 없어요" }))
  const rows = Object.keys(g.kr || {}).map(k => ({ k, kr: pct(g.kr[k], g.krN), hn: pct(last.c?.[k] ?? 0, last.n) }))
    .filter(r => r.kr || r.hn).sort((a, b) => Math.max(b.kr, b.hn) - Math.max(a.kr, a.hn))
  const shown = state.open.global ? rows : rows.slice(0, 14)
  const mx = Math.max(1, ...rows.flatMap(r => [r.kr, r.hn]))
  return panel("기술 언급 비율 비교", `한국: 점핏 ${fmt(g.krN)}개 · 해외: HN ${last.m} ${fmt(last.n)}개`, {
    table: { head: ["기술", "한국(%)", "해외(%)", "차이(%p)"], rows: rows.map(r => [r.k, r.kr, r.hn, Math.round((r.kr - r.hn) * 10) / 10]) },
  }, h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--s1)" }), "한국"), h("span", {}, h("i", { style: "background:var(--s2)" }), "해외")),
  h("div", { class: "bars" }, shown.map(r => {
    const can = P.some(p => p.st.includes(r.k))
    const el = h(can ? "button" : "div", { class: "bar pair norank" + (can ? "" : " static") + (state.stack === r.k ? " on" : ""), type: can ? "button" : null,
      onclick: can ? () => { set({ stack: r.k }); goTo("s-deep") } : null, "aria-label": `${r.k}: 한국 ${r.kr}%, 해외 ${r.hn}%` },
      h("span", { class: "name", text: r.k }),
      h("span", { class: "track" },
        h("span", { class: "row" }, h("span", { class: "fill", style: `width:calc(${Math.max(.4, r.kr / mx * 100)}% - ${r.kr / mx * 60}px)` }), h("span", { class: "val", text: r.kr + "%" })),
        h("span", { class: "row" }, h("span", { class: "fill b", style: `width:calc(${Math.max(.4, r.hn / mx * 100)}% - ${r.hn / mx * 60}px)` }), h("span", { class: "val", text: r.hn + "%" }))))
    const d = Math.round((r.kr - r.hn) * 10) / 10
    attachTip(el, () => tipLines(r.k, `한국 ${r.kr}%`, `해외 ${r.hn}%`, d > 0 ? `한국이 ${d}%p 높음` : d < 0 ? `해외가 ${-d}%p 높음` : "같음"))
    return el
  })),
  rows.length > 14 && h("button", { class: "more", type: "button", text: state.open.global ? "접기" : `전체 보기 (${rows.length - 14}개 숨김)`, onclick: () => set({ open: { ...state.open, global: !state.open.global } }) }))
}
function globalTrend() {
  const hn = (D.global?.hn || []).filter(m => m.n)
  if (hn.length < 2) return null
  const techs = Object.keys(hn.at(-1).c || {})
  if (!state.trend.some(Boolean)) state.trend = [...techs].sort((a, b) => (hn.at(-1).c[b] ?? 0) - (hn.at(-1).c[a] ?? 0)).slice(0, 4)
  // 색은 슬롯(배열 위치)에 고정: 하나를 꺼도 남은 선의 색은 그대로
  const series = state.trend.map((t, i) => t && ({ name: t, color: SERIES[i], points: hn.map(m => ({ y: pct(m.c?.[t] ?? 0, m.n), label: `${pct(m.c?.[t] ?? 0, m.n)}% (${m.c?.[t] ?? 0}/${m.n}개)` })) })).filter(Boolean)
  const toggle = t => {
    const cur = [...state.trend], i = cur.indexOf(t)
    if (i >= 0) { if (cur.filter(Boolean).length > 1) cur[i] = null }
    else { const free = cur.indexOf(null); if (free >= 0) cur[free] = t; else if (cur.length < 5) cur.push(t) }
    set({ trend: cur })
  }
  const picked = state.trend.filter(Boolean)
  return panel("해외 기술 수요 추이", `HN ‘Who is hiring?’ 최근 ${hn.length}개월 · 아래에서 최대 5개 선택`, {
    table: { head: ["월", ...picked], rows: hn.map(m => [m.m, ...picked.map(t => pct(m.c?.[t] ?? 0, m.n))]) },
  }, lineChart(hn.map(m => String(m.m).replace(/^\d{4}-/, "")), series, { yFmt: v => `${Math.round(v)}%` }),
  h("div", { style: "margin-top:10px" }, tagList([...techs].sort().map(t => [t, null]), { onClick: toggle, colorOf: t => { const i = state.trend.indexOf(t); return i >= 0 ? SERIES[i] : null } })))
}

let jobsEl
function jobsPanel(X) {
  const q = state.q.trim().toLowerCase()
  let rows = X.filter(p => !state.stack || p.st.includes(state.stack)).filter(p => !q || [p.t, p.c, ...p.st].some(x => String(x).toLowerCase().includes(q)))
  const k = state.sort.key, dir = state.sort.dir
  const val = p => k === "end" ? (p.end ? Date.parse(p.end) : Infinity) : k === "min" ? (p.min ?? 0) : k === "pub" ? Date.parse(p.d?.pub || 0) || 0 : p[k] ?? 0
  rows = [...rows].sort((a, b) => (val(a) - val(b)) * dir || 0)
  const per = 15, pages = Math.max(1, Math.ceil(rows.length / per))
  state.page = Math.min(state.page, pages - 1)
  const shown = rows.slice(state.page * per, state.page * per + per)
  const th = (key, label) => h("th", { "aria-sort": k === key ? (dir > 0 ? "ascending" : "descending") : null },
    h("button", { type: "button", onclick: () => set({ sort: { key, dir: k === key ? -dir : (key === "end" ? 1 : -1) }, page: 0 }) }, label + (k === key ? (dir > 0 ? " ▲" : " ▼") : " ↕")))
  const search = h("input", { type: "search", placeholder: "공고·회사·기술 검색", "aria-label": "공고 검색", value: state.q,
    oninput: e => { state.q = e.target.value; state.page = 0; const c = jobsPanel(filtered()); jobsEl.replaceWith(c); jobsEl = c; const i = c.querySelector("input"); i.focus(); i.setSelectionRange(i.value.length, i.value.length) } })
  const el = panel("공고 목록", `${fmt(rows.length)}개${state.stack ? ` · ${state.stack}` : ""} · 제목을 누르면 점핏 원문`, {
    right: search, table: { head: ["공고", "회사", "직군", "기술", "최소경력", "최대경력", "지역", "조회", "마감", "링크"], rows: rows.map(p => [p.t, p.c, p.cat.join("/"), p.st.join("/"), p.min ?? "", p.max ?? "", p.loc.join("/"), p.v, p.end?.slice(0, 10) ?? "상시", `https://jumpit.saramin.co.kr/position/${p.id}`]) },
  }, h("div", { class: "table-wrap" }, h("table", { class: "data" },
    h("thead", {}, h("tr", {}, h("th", { text: "공고" }), h("th", { text: "기술" }), th("min", "경력"), h("th", { text: "지역" }), th("v", "조회"), th("pub", "게시"), th("end", "마감"))),
    h("tbody", {}, shown.map(p => h("tr", {},
      h("td", {}, h("a", { href: safeUrl(`https://jumpit.saramin.co.kr/position/${encodeURIComponent(p.id)}`), target: "_blank", rel: "noopener noreferrer", text: p.t }),
        h("div", { class: "muted", text: `${p.c} · ${p.cat.join(", ")}` })),
      h("td", { class: "muted", text: p.st.slice(0, 5).join(", ") }),
      h("td", { style: "white-space:nowrap", text: p.new || p.min === 0 ? (p.max ? `신입~${p.max}년` : "신입") : `${p.min ?? "?"}~${p.max || ""}년` }),
      h("td", { text: p.loc.join(", ") }),
      h("td", { text: fmt(p.v || 0) }),
      h("td", { class: "muted", text: p.d?.pub ? p.d.pub.slice(5).replace("-", "/") : "-" }),
      h("td", { class: "muted", text: p.end ? p.end.slice(5, 10).replace("-", "/") : "상시" })))))),
  !rows.length && h("p", { class: "empty", text: "조건에 맞는 공고가 없어요" }),
  h("div", { class: "pager" },
    h("button", { type: "button", disabled: state.page === 0 || null, onclick: () => set({ page: state.page - 1 }), text: "← 이전" }),
    `${state.page + 1} / ${pages}`,
    h("button", { type: "button", disabled: state.page >= pages - 1 || null, onclick: () => set({ page: state.page + 1 }), text: "다음 →" })))
  jobsEl = el
  return el
}

// ───────── 목차 + 현재 위치 표시 ─────────
let tocObs
function buildToc() {
  const toc = $("#toc")
  const secs = [...document.querySelectorAll("section.sec")]
  toc.replaceChildren(...secs.map(sec => h("li", {}, h("a", { href: "#" + sec.id, "data-id": sec.id },
    h("span", { class: "n", text: sec.querySelector(".num")?.textContent || "·" }), h("span", { text: sec.querySelector("h2").textContent })))))
  tocObs?.disconnect()
  tocObs = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) toc.querySelectorAll("a").forEach(a => { const on = a.dataset.id === e.target.id; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current") })
  }, { rootMargin: "-25% 0px -70% 0px" })
  secs.forEach(sec => tocObs.observe(sec))
}

// ───────── 빠른 찾기 (/ 또는 Ctrl/⌘+K) ─────────
const pal = $("#palette"), palIn = $("#pal-in"), palList = $("#pal-list")
let palItems = [], palSel = 0
function palRender() {
  const q = palIn.value.trim().toLowerCase()
  const stacks = count(P, p => p.st).map(([k, v]) => ({ k, v, type: "기술", go: () => { set({ stack: k }); goTo("s-deep") } }))
  const cats = count(P, p => p.cat).map(([k, v]) => ({ k, v, type: "직군", go: () => { set({ cat: k }); goTo("s-top") } }))
  palItems = [...cats, ...stacks].filter(x => !q || x.k.toLowerCase().includes(q))
    .sort((a, b) => (b.k.toLowerCase().startsWith(q) - a.k.toLowerCase().startsWith(q)) || b.v - a.v).slice(0, 30)
  palSel = Math.min(palSel, Math.max(0, palItems.length - 1))
  palList.replaceChildren(...palItems.map((x, i) => h("li", { role: "option", "aria-selected": String(i === palSel), id: "pal-" + i,
    onclick: () => palGo(i), onpointermove: () => { if (palSel !== i) { palSel = i; palRender() } } },
    h("span", { text: x.k }), h("span", { class: "k", text: `${x.type} · ${fmt(x.v)}개` }))))
  if (!palItems.length) palList.replaceChildren(h("li", { "aria-disabled": "true" }, h("span", { class: "k", text: "찾는 항목이 없어요" })))
  palIn.setAttribute("aria-activedescendant", palItems.length ? "pal-" + palSel : "")
  palList.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" })
}
function palGo(i) { const x = palItems[i]; if (!x) return; pal.close(); x.go() }
function palOpen() { if (!P.length || pal.open) return; palIn.value = ""; palSel = 0; palRender(); pal.showModal(); palIn.focus() }
palIn.addEventListener("input", () => { palSel = 0; palRender() })
palIn.addEventListener("keydown", e => {
  if (e.key === "ArrowDown") { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); palRender() }
  else if (e.key === "ArrowUp") { e.preventDefault(); palSel = Math.max(0, palSel - 1); palRender() }
  else if (e.key === "Enter") { e.preventDefault(); palGo(palSel) }
})
pal.addEventListener("click", e => { if (e.target === pal) pal.close() })
$("#open-palette").addEventListener("click", palOpen)
document.addEventListener("keydown", e => {
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)
  if ((e.key === "/" && !typing) || (e.key?.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); palOpen() }
})

// ───────── 시작 ─────────
async function getJSON(url, ms = 15000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" })
    if (!r.ok) throw new Error("HTTP " + r.status)
    return await r.json()
  } finally { clearTimeout(t) }
}
function clean(p) {
  // 형식이 깨진 공고는 버리고, 필드는 안전한 타입으로
  if (!p || typeof p !== "object" || !Number.isFinite(+p.id)) return null
  const arr = v => Array.isArray(v) ? v.filter(x => typeof x === "string" && x) : []
  const num = v => v !== null && v !== "" && Number.isFinite(+v) ? +v : null
  const d = p.d && typeof p.d === "object" ? { pub: typeof p.d.pub === "string" ? p.d.pub : null, edu: typeof p.d.edu === "string" ? p.d.edu : null,
    tags: arr(p.d.tags), req: arr(p.d.req), pref: arr(p.d.pref) } : null
  return { id: +p.id, t: String(p.t ?? ""), c: String(p.c ?? ""), cat: arr(p.cat), st: arr(p.st), min: num(p.min), max: num(p.max),
    new: !!p.new, loc: arr(p.loc), v: num(p.v) ?? 0, end: typeof p.end === "string" && !isNaN(Date.parse(p.end)) ? p.end : null, d }
}
async function load() {
  main = $("#app")
  main.replaceChildren(h("p", { class: "msg", text: "불러오는 중…" }))
  try {
    D = await getJSON("jobs.json?t=" + Date.now())
    P = (Array.isArray(D?.positions) ? D.positions : []).map(clean).filter(Boolean)
    if (!P.length) throw new Error("공고 없음")
    if (D.global && typeof D.global !== "object") D.global = null
    if (!Array.isArray(D.history)) D.history = []
  } catch (e) {
    console.warn(e)
    main.replaceChildren(h("p", { class: "msg" }, "데이터를 불러오지 못했어요.", h("br"), h("button", { class: "more", type: "button", text: "다시 시도", onclick: load })))
    return
  }
  const hs = new URLSearchParams(location.hash.slice(1))
  for (const key of ["cat", "exp", "loc", "stack", "cmp"]) if (hs.get(key)) state[key] = hs.get(key)
  if (!EXP.some(e => e[0] === state.exp)) state.exp = "all"
  set({})
}
let rt
addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => P.length && set({ page: state.page }), 250) })
load()
