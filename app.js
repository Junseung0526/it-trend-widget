"use strict"
const KOREA = ["GeekNews", "요즘IT", "기업 기술블로그", "점핏 채용"]
const NO_TR = ["Product Hunt"]  // 제품 이름이라 번역하면 어색함
const isJob = n => /채용|RemoteOK/.test(n)
const $ = s => document.querySelector(s)
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))
const itemsOf = v => Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : []
// http(s) 링크만 허용 (javascript: 등 차단)
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null } catch { return null } }
const num = v => Number.isFinite(+v) ? (+v).toLocaleString() : ""

// 응답이 안 오면 끊기
async function getJSON(url, ms = 10000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store", referrerPolicy: "no-referrer" })
    if (!r.ok) throw new Error("HTTP " + r.status)
    return await r.json()
  } finally { clearTimeout(t) }
}

function ago(iso) {
  const m = (Date.now() - new Date(iso)) / 60000
  if (!(m >= 0)) return null
  return m < 60 ? `${Math.max(1, m | 0)}분 전` : m < 1440 ? `${m / 60 | 0}시간 전` : `${m / 1440 | 0}일 전`
}

async function toKo(texts) {
  if (!texts.length) return []
  try {
    const d = await getJSON("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ko&dt=t&q="
      + encodeURIComponent(texts.join("\n")), 8000)
    const out = d[0].map(s => typeof s?.[0] === "string" ? s[0] : "").join("").split("\n").map(s => s.trim())
    return out.length === texts.length ? out : []
  } catch { return [] }  // 실패하면 원문 그대로
}

let data, filter = "all"

function card(name, v) {
  const list = itemsOf(v)
  const accent = isJob(name) ? "var(--blue)" : "var(--red)"
  const right = [num(v.total) && `공고 ${num(v.total)}`, KOREA.includes(name) ? "🇰🇷" : "🌍"].filter(Boolean).join(" · ")
  const stacks = Array.isArray(v.topStacks) ? v.topStacks.filter(Array.isArray).slice(0, 8) : []
  const rows = list.map((it, i) => {
    const title = it.ko ?? it.title
    const sub = [it.meta, it.time && ago(it.time), it.ko ? it.title : (it.descKo ?? it.desc)].filter(Boolean).join(" · ")
    const url = safeUrl(it.url)
    const inner = `<span class="n">${i + 1}</span><span class="body"><span class="t">${esc(title)}</span>${sub ? `<span class="s" title="${esc(sub)}">${esc(sub)}</span>` : ""}</span>`
    return `<li class="item">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : `<a>${inner}</a>`}</li>`
  }).join("")
  return `<section class="card" style="--accent:${accent}" data-name="${esc(name)}">
    <h2><span class="dot" aria-hidden="true"></span>${esc(name)}<span class="right">${esc(right)}</span></h2>
    ${stacks.length ? `<ul class="stacks" aria-label="인기 기술스택">${stacks.map(s => `<li>${esc(s[0])}<b>${esc(num(s[1]))}</b></li>`).join("")}</ul>` : ""}
    <ol>${rows}</ol>
    ${list.length > 5 ? `<button class="more" aria-expanded="false">${list.length - 5}개 더 보기</button>` : ""}
  </section>`
}

function render() {
  const names = Object.keys(data.sources)
    .filter(k => itemsOf(data.sources[k]).length)
    .filter(k => filter === "all" || (filter === "kr") === KOREA.includes(k))
    .sort((a, b) => KOREA.includes(b) - KOREA.includes(a))
  // 카드 하나가 깨져도 나머지는 보여줌
  const html = names.map(k => { try { return card(k, data.sources[k]) } catch (e) { console.warn(k, e); return "" } }).join("")
  $("#grid").innerHTML = html || `<p class="msg">표시할 소스가 없어요</p>`
}

document.querySelector(".seg").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return
  filter = b.dataset.f
  document.querySelectorAll(".seg button").forEach(x => x.setAttribute("aria-pressed", x === b))
  render()
})
$("#grid").addEventListener("click", e => {
  const b = e.target.closest(".more"); if (!b) return
  const c = b.closest(".card"), open = c.classList.toggle("open")
  b.setAttribute("aria-expanded", open)
  b.textContent = open ? "접기" : `${c.querySelectorAll("li.item").length - 5}개 더 보기`
})

;async function load() {
  $("#grid").innerHTML = `<p class="msg">불러오는 중…</p>`
  try {
    data = await getJSON("trends.json?t=" + Date.now())
    if (!data || typeof data.sources !== "object") throw new Error("형식 오류")
  } catch (e) {
    console.warn(e)
    $("#grid").innerHTML = `<p class="msg">데이터를 불러오지 못했어요.<br><button class="more" id="retry" style="--accent:var(--blue)">다시 시도</button></p>`
    $("#retry").addEventListener("click", load)
    return
  }
  const u = new Date(data.updated)
  $("#date").textContent = isNaN(u) ? "" : u.toLocaleString("ko-KR", { month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" }) + " 업데이트"
  render()
  // 영어 제목(GitHub은 설명) 번역 후 다시 그림. 소스별로 따로 요청해 하나 실패해도 나머지는 번역
  await Promise.all(Object.entries(data.sources).filter(([n]) => !NO_TR.includes(n)).map(async ([name, v]) => {
    const key = name === "GitHub Trending" ? "desc" : "title"
    const targets = itemsOf(v).filter(it => it[key] && !/[가-힣]/.test(it[key]))
    const ko = await toKo(targets.map(it => it[key]))
    targets.forEach((it, i) => { if (ko[i] && ko[i] !== it[key]) it[key === "desc" ? "descKo" : "ko"] = ko[i] })
  }))
  const open = [...document.querySelectorAll(".card.open")].map(c => c.dataset.name)
  render()
  open.forEach(n => { const c = document.querySelector(`.card[data-name="${CSS.escape(n)}"]`); c?.classList.add("open"); const b = c?.querySelector(".more"); if (b) { b.textContent = "접기"; b.setAttribute("aria-expanded", true) } })
}
load()
