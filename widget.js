// Scriptable 위젯 (iOS 기본 위젯 스타일). Scriptable에 그대로 붙여넣기.
// 위젯 편집 → Parameter: "한국" / "세계" 는 그 묶음 안에서 1시간마다 순환,
// 소스 이름(예: GeekNews)은 고정, 비우면 전체 순환.
const URL = "https://junseung0526.github.io/it-trend-widget/trends.json"

// iOS 시스템 색상 (라이트/다크 자동)
const BG = Color.dynamic(Color.white(), new Color("#1C1C1E"))
const LABEL = Color.dynamic(Color.black(), Color.white())
const SECONDARY = Color.dynamic(new Color("#8A8A8E"), new Color("#8D8D93"))
const RED = Color.dynamic(new Color("#FF3B30"), new Color("#FF453A"))
const BLUE = Color.dynamic(new Color("#007AFF"), new Color("#0A84FF"))

const data = await new Request(URL).loadJSON()
const KOREA = ["GeekNews", "요즘IT", "점핏 채용"]
const param = (args.widgetParameter ?? "").trim()
const names = Object.keys(data.sources).filter(k => !data.sources[k].error)
  .filter(k => param === "한국" ? KOREA.includes(k) : param === "세계" ? !KOREA.includes(k) : true)
const name = names.includes(param) ? param
  : names[Math.floor(Date.now() / 3600000) % names.length]
const src = data.sources[name]
const items = Array.isArray(src) ? src : src.items
const isJob = /채용|RemoteOK/.test(name)
const accent = isJob ? BLUE : RED
const family = config.widgetFamily ?? "large"
const { count, lines } = { small: { count: 2, lines: 3 }, medium: { count: 3, lines: 1 }, large: { count: 5, lines: 2 } }[family]

const w = new ListWidget()
w.backgroundColor = BG
w.setPadding(16, 16, 16, 16)
w.refreshAfterDate = new Date(Date.now() + 60 * 60000)

// 헤더: 아이콘 + 소스 이름 (Apple 뉴스 위젯처럼 강조색)
const head = w.addStack()
head.centerAlignContent()
const icon = head.addImage(SFSymbol.named(isJob ? "briefcase.fill" : name === "GitHub Trending" ? "chevron.left.forwardslash.chevron.right" : "newspaper.fill").image)
icon.imageSize = new Size(12, 12); icon.tintColor = accent
head.addSpacer(4)
const title = head.addText(name)
title.font = Font.boldSystemFont(12); title.textColor = accent; title.lineLimit = 1
head.addSpacer()
if (src.total && family !== "small") {
  const c = head.addText(`공고 ${src.total.toLocaleString()}`)
  c.font = Font.mediumSystemFont(11); c.textColor = SECONDARY
}

if (src.topStacks && family === "large") {
  w.addSpacer(2)
  const t = w.addText(src.topStacks.slice(0, 5).map(s => s[0]).join(" · "))
  t.font = Font.systemFont(11); t.textColor = SECONDARY; t.lineLimit = 1
}

// 번역은 폰에서: 구글 번역이 GitHub Actions IP를 429로 막음
async function toKo(titles) {
  try {
    const d = await new Request("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ko&dt=t&q="
      + encodeURIComponent(titles.join("\n"))).loadJSON()
    const out = d[0].map(s => s[0] ?? "").join("").split("\n").map(s => s.trim())
    return out.length === titles.length ? out : []
  } catch { return [] }
}
const shown = items.slice(0, count)
if (!KOREA.includes(name) && name !== "GitHub Trending") {  // 저장소 이름은 번역 안 함
  const ko = await toKo(shown.map(it => it.title))
  shown.forEach((it, i) => { if (ko[i] && ko[i] !== it.title) it.ko = ko[i] })
}

w.addSpacer(8)
shown.forEach((it, i) => {
  if (i) w.addSpacer(family === "medium" ? 6 : 8)
  const t = w.addText(it.ko ?? it.title)
  t.font = Font.semiboldSystemFont(family === "small" ? 13 : 14)
  t.textColor = LABEL; t.lineLimit = lines
  if (it.url) t.url = it.url  // medium/large에서 탭하면 열림
  if (it.ko && family !== "small") {  // 번역된 경우 원문을 작게
    const o = w.addText(it.title)
    o.font = Font.systemFont(11); o.textColor = SECONDARY; o.lineLimit = 1
    if (it.url) o.url = it.url
  }
})

w.addSpacer()
const u = w.addText(new Date(data.updated).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) + " 업데이트")
u.font = Font.systemFont(10); u.textColor = SECONDARY

if (config.runsInWidget) Script.setWidget(w); else await w.presentLarge()
Script.complete()
