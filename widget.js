// Scriptable 위젯 (iOS 기본 위젯 스타일). Scriptable에 그대로 붙여넣기.
// 위젯 편집 → Parameter: "한국" / "세계" 는 그 묶음 소스를 섞어서, 비우면 전체를 섞어서 30분마다 다른 기사,
// 소스 이름(예: GeekNews)은 그 소스 고정.
// 위젯: 기사 줄 탭 → 원문, 헤더·빈 곳 탭 → 앱에서 전체 목록(소스 변경 가능)
const URL = "https://junseung0526.github.io/it-trend-widget/trends.json"

// iOS 시스템 색상 (라이트/다크 자동)
const BG = Color.dynamic(Color.white(), new Color("#1C1C1E"))
const LABEL = Color.dynamic(Color.black(), Color.white())
const SECONDARY = Color.dynamic(new Color("#8A8A8E"), new Color("#8D8D93"))
const SEPARATOR = Color.dynamic(new Color("#3C3C43", 0.18), new Color("#545458", 0.6))
const RED = Color.dynamic(new Color("#FF3B30"), new Color("#FF453A"))
const BLUE = Color.dynamic(new Color("#007AFF"), new Color("#0A84FF"))

// 마지막으로 받은 데이터를 저장해 두고, 네트워크/서버 오류 때 대신 씀
const fm = FileManager.local()
const CACHE = fm.joinPath(fm.cacheDirectory(), "it-trend-widget.json")
let data
try {
  const req = new Request(URL); req.timeoutInterval = 15
  data = await req.loadJSON()
  if (!data?.sources) throw new Error("형식 오류")
  fm.writeString(CACHE, JSON.stringify(data))
} catch (e) {
  try { data = JSON.parse(fm.readString(CACHE)) } catch { data = null }
}
const isWeb = u => typeof u === "string" && /^https?:\/\/[^\s]+$/i.test(u)  // http(s) 링크만 열기
const itemsOf = v => Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : []
const KOREA = ["GeekNews", "요즘IT", "기업 기술블로그", "점핏 채용"]
const param = (args.widgetParameter ?? "").trim()
const ok = Object.keys(data?.sources ?? {}).filter(k => itemsOf(data.sources[k]).length)
const group = ok.filter(k => param === "한국" ? KOREA.includes(k) : param === "세계" ? !KOREA.includes(k) : true)
const names = group.length ? group : ok  // 묶음이 전부 실패하면 전체에서 보여줌
if (!names.length) return showError(data ? "모든 소스를 불러오지 못했어요" : "인터넷 연결을 확인해 주세요")
// 소스 이름을 넣으면 그 소스 고정, 아니면(한국/세계/비움) 여러 소스를 섞어서 30분마다 다른 기사
const mixed = !names.includes(param)
const name = mixed ? ({ "한국": "한국 트렌드", "세계": "세계 트렌드" }[param] ?? "IT 트렌드") : param
const src = mixed ? {} : data.sources[name]
const slot = Math.floor(Date.now() / 1800000)
const upd = isNaN(new Date(data.updated)) ? "" : new Date(data.updated).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })
const items = itemsOf(src)
const isJob = !mixed && /채용|RemoteOK/.test(name)
const accent = isJob ? BLUE : RED
const family = config.widgetFamily ?? "large"
// 크기별 줄 수: iPhone 기본 위젯 높이에 맞춤
const L = { small: { count: 2, lines: 2, sep: false }, medium: { count: 3, lines: 1, sep: false }, large: { count: 7, lines: 1, sep: true } }[family]

// 번역은 폰에서: 구글 번역이 GitHub Actions IP를 429로 막음
async function toKo(texts) {
  try {
    const d = await new Request("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ko&dt=t&q="
      + encodeURIComponent(texts.join("\n"))).loadJSON()
    const out = d[0].map(s => s[0] ?? "").join("").split("\n").map(s => s.trim())
    return out.length === texts.length ? out : []
  } catch { return [] }
}
function ago(iso) {
  const m = (Date.now() - new Date(iso)) / 60000
  if (!(m >= 0)) return null
  return m < 60 ? `${Math.max(1, m | 0)}분 전` : m < 1440 ? `${m / 60 | 0}시간 전` : `${m / 1440 | 0}일 전`
}

async function translate(list, srcName) {
  // GitHub은 저장소 이름 대신 설명을 번역
  const keyOf = it => (it._src ?? srcName) === "GitHub Trending" ? "desc" : "title"
  // Product Hunt는 제품 이름이라 번역하면 어색함
  const targets = list.filter(it => { const k = keyOf(it); return (it._src ?? srcName) !== "Product Hunt" && it[k] && !it[k + "Done"] && !/[가-힣]/.test(it[k]) })
  const ko = await toKo(targets.map(it => it[keyOf(it)]))
  targets.forEach((it, i) => {
    const k = keyOf(it)
    it[k + "Done"] = true
    if (ko[i] && ko[i] !== it[k]) it[k === "desc" ? "descKo" : "ko"] = ko[i]
  })
}
const subOf = it => [it.meta, it.time && ago(it.time), it.ko ? it.title : (it.descKo ?? it.desc)].filter(Boolean).join(" · ")
const appLink = n => URLScheme.forRunningScript() + "?source=" + encodeURIComponent(n)

// 앱에서 실행하거나 위젯을 탭하면 → 전체 목록 화면
if (!config.runsInWidget) {
  const want = args.queryParameters?.source
  await explorer(ok.includes(want) ? want : mixed ? names[slot % names.length] : name)
  return Script.complete()
}

let shown
if (mixed) {
  // 소스 순서를 30분마다 돌리고, 각 소스에서 보여줄 구간(페이지)도 바꿈
  const order = names.map((_, i) => names[(i + slot) % names.length])
  const per = Math.ceil(L.count / order.length)
  const page = slot % Math.max(1, Math.floor(10 / per))
  shown = []
  for (let r = 0; r < per && shown.length < L.count; r++)
    for (const k of order) {
      const list = itemsOf(data.sources[k])
      const it = list[page * per + r] ?? list[r]
      if (it && shown.length < L.count) shown.push({ ...it, _src: k })
    }
} else shown = items.slice(0, L.count).map(it => ({ ...it, _src: name }))
await translate(shown)
const link = appLink(shown[0]?._src ?? name)

const w = new ListWidget()
w.backgroundColor = BG
w.setPadding(14, 16, 14, 16)
w.refreshAfterDate = new Date(Date.now() + 30 * 60000)
w.url = link  // 빈 곳/small 위젯 탭 → 앱에서 전체 목록

// 헤더: 아이콘 + 소스 이름 ······ 공고 수 · 업데이트 시각
const head = w.addStack()
head.centerAlignContent()
head.url = link
const sym = isJob ? "briefcase.fill" : name === "GitHub Trending" ? "chevron.left.forwardslash.chevron.right" : "newspaper.fill"
const img = SFSymbol.named(sym)?.image
if (img) {
  const icon = head.addImage(img)
  icon.imageSize = new Size(13, 13); icon.tintColor = accent
  head.addSpacer(5)
}
const title = head.addText(name)
title.font = Font.boldSystemFont(13); title.textColor = accent; title.lineLimit = 1
head.addSpacer()
const right = head.addText(family === "small" ? "" : [src.total && `공고 ${src.total.toLocaleString()}`, upd].filter(Boolean).join(" · "))
right.font = Font.mediumSystemFont(11); right.textColor = SECONDARY

const stacks = Array.isArray(src.topStacks) ? src.topStacks.filter(Array.isArray).slice(0, 6).map(s => s[0]) : []
if (stacks.length && family === "large") {
  w.addSpacer(3)
  const t = w.addText("🔥 " + stacks.join(" · "))
  t.font = Font.mediumSystemFont(11); t.textColor = SECONDARY; t.lineLimit = 1
}
w.addSpacer(family === "small" ? 6 : 10)

shown.forEach((it, i) => {
  if (i) {
    if (L.sep) {
      w.addSpacer(5)
      const line = w.addStack(); line.size = new Size(0, 0.5); line.backgroundColor = SEPARATOR
      line.addSpacer()
      w.addSpacer(5)
    } else w.addSpacer(family === "small" ? 6 : 5)
  }
  const row = w.addStack()
  row.topAlignContent()
  if (isWeb(it.url)) row.url = it.url  // medium/large에서 줄 탭하면 열림
  if (family !== "small") {
    const n = row.addText(String(i + 1))
    n.font = Font.boldRoundedSystemFont(14); n.textColor = accent
    row.addSpacer(8)
  }
  const col = row.addStack()
  col.layoutVertically()
  const t = col.addText(String(it.ko ?? it.title ?? ""))
  t.font = Font.semiboldSystemFont(family === "small" ? 13 : 14)
  t.textColor = LABEL; t.lineLimit = L.lines
  const sub = [mixed && it._src, subOf(it)].filter(Boolean).join(" · ")
  if (sub) {
    col.addSpacer(1)
    const s = col.addText(sub)
    s.font = Font.systemFont(11); s.textColor = SECONDARY; s.lineLimit = 1
  }
  row.addSpacer()
})
w.addSpacer()

await finish(w)

async function finish(widget) {
  if (config.runsInWidget) Script.setWidget(widget); else await widget.presentLarge()
  Script.complete()
}
// 전체 목록 화면: 소스 바꾸기, 기사 탭하면 앱 안 Safari로 열기
async function explorer(start) {
  let cur = start
  const table = new UITable()
  table.showSeparators = true
  const render = async () => {
    const s = data.sources[cur]
    const list = itemsOf(s)
    await translate(list, cur)
    table.removeAllRows()

    const top = new UITableRow(); top.height = 64; top.isHeader = true
    const t = top.addText(cur, [
      KOREA.includes(cur) ? "🇰🇷 한국" : "🌍 세계",
      s.total && `공고 ${s.total.toLocaleString()}개`,
      upd && `${upd} 업데이트`,
    ].filter(Boolean).join(" · "))
    t.titleFont = Font.boldSystemFont(22); t.subtitleFont = Font.systemFont(13); t.subtitleColor = SECONDARY
    t.widthWeight = 70
    const btn = top.addButton("소스 변경 ▾"); btn.widthWeight = 30; btn.rightAligned()
    btn.onTap = async () => {
      const a = new Alert(); a.title = "어떤 소스를 볼까요?"
      const order = [...ok.filter(k => KOREA.includes(k)), ...ok.filter(k => !KOREA.includes(k))]
      order.forEach(k => a.addAction((KOREA.includes(k) ? "🇰🇷 " : "🌍 ") + k + (k === cur ? "  ✓" : "")))
      a.addCancelAction("취소")
      const i = await a.presentSheet()
      if (i >= 0) { cur = order[i]; await render() }
    }
    table.addRow(top)

    const stacks = Array.isArray(s.topStacks) ? s.topStacks.filter(Array.isArray).slice(0, 8) : []
    if (stacks.length) {
      const r = new UITableRow(); r.height = 44
      const c = r.addText("🔥 인기 기술스택", stacks.map(x => `${x[0]} ${x[1]}`).join(" · "))
      c.titleFont = Font.semiboldSystemFont(13); c.subtitleFont = Font.systemFont(12); c.subtitleColor = SECONDARY
      table.addRow(r)
    }

    list.forEach((it, i) => {
      const r = new UITableRow(); r.height = 76; r.dismissOnSelect = false
      const n = r.addText(String(i + 1)); n.widthWeight = 8
      n.titleFont = Font.boldRoundedSystemFont(17); n.titleColor = /채용|RemoteOK/.test(cur) ? BLUE : RED
      const c = r.addText(String(it.ko ?? it.title ?? ""), subOf(it))
      c.widthWeight = 92
      c.titleFont = Font.semiboldSystemFont(15); c.subtitleFont = Font.systemFont(12); c.subtitleColor = SECONDARY
      if (isWeb(it.url)) r.onSelect = () => Safari.openInApp(it.url, false)
      table.addRow(r)
    })
    if (!list.length) {
      const r = new UITableRow(); r.addText("표시할 항목이 없어요").subtitleColor = SECONDARY; table.addRow(r)
    }
    table.reload()
  }
  await render()
  await table.present(true)
}

async function showError(msg) {
  const e = new ListWidget()
  e.backgroundColor = BG
  e.refreshAfterDate = new Date(Date.now() + 15 * 60000)  // 오류면 15분 뒤 재시도
  const t = e.addText("IT 트렌드"); t.font = Font.boldSystemFont(13); t.textColor = RED
  e.addSpacer(6)
  const m = e.addText(msg); m.font = Font.systemFont(13); m.textColor = SECONDARY
  await finish(e)
}
