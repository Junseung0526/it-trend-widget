// Scriptable 위젯 (iOS 기본 위젯 스타일). Scriptable에 그대로 붙여넣기.
// 위젯 편집 → Parameter: "한국" / "세계" 는 그 묶음 안에서 1시간마다 순환,
// 소스 이름(예: GeekNews)은 고정, 비우면 전체 순환.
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
const itemsOf = v => Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : []
const KOREA = ["GeekNews", "요즘IT", "점핏 채용"]
const param = (args.widgetParameter ?? "").trim()
const ok = Object.keys(data?.sources ?? {}).filter(k => itemsOf(data.sources[k]).length)
const group = ok.filter(k => param === "한국" ? KOREA.includes(k) : param === "세계" ? !KOREA.includes(k) : true)
const names = group.length ? group : ok  // 묶음이 전부 실패하면 전체에서 보여줌
if (!names.length) return showError(data ? "모든 소스를 불러오지 못했어요" : "인터넷 연결을 확인해 주세요")
const name = names.includes(param) ? param
  : names[Math.floor(Date.now() / 3600000) % names.length]
const src = data.sources[name]
const items = itemsOf(src)
const isJob = /채용|RemoteOK/.test(name)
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

const shown = items.slice(0, L.count)
const key = name === "GitHub Trending" ? "desc" : "title"  // 저장소 이름 대신 설명을 번역
const targets = shown.filter(it => it[key] && !/[가-힣]/.test(it[key]))
const ko = await toKo(targets.map(it => it[key]))
targets.forEach((it, i) => { if (ko[i] && ko[i] !== it[key]) it[key === "desc" ? "descKo" : "ko"] = ko[i] })

const w = new ListWidget()
w.backgroundColor = BG
w.setPadding(14, 16, 14, 16)
w.refreshAfterDate = new Date(Date.now() + 60 * 60000)
if (shown[0]?.url) w.url = shown[0].url  // small 위젯은 전체 탭만 가능

// 헤더: 아이콘 + 소스 이름 ······ 공고 수 · 업데이트 시각
const head = w.addStack()
head.centerAlignContent()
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
const upd = isNaN(new Date(data.updated)) ? "" : new Date(data.updated).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })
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
  if (it.url) row.url = it.url  // medium/large에서 줄 탭하면 열림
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
  const sub = [it.meta, it.time && ago(it.time), it.ko ? it.title : (it.descKo ?? it.desc)].filter(Boolean).join(" · ")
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
async function showError(msg) {
  const e = new ListWidget()
  e.backgroundColor = BG
  e.refreshAfterDate = new Date(Date.now() + 15 * 60000)  // 오류면 15분 뒤 재시도
  const t = e.addText("IT 트렌드"); t.font = Font.boldSystemFont(13); t.textColor = RED
  e.addSpacer(6)
  const m = e.addText(msg); m.font = Font.systemFont(13); m.textColor = SECONDARY
  await finish(e)
}
