// IT 트렌드 위젯 시작 코드: 실행할 때마다 GitHub에서 최신 widget.js를 받아 실행.
// 이 파일만 Scriptable에 한 번 붙여넣으면, 이후 업데이트는 자동 반영돼요.
const RAW = "https://raw.githubusercontent.com/Junseung0526/it-trend-widget/main/widget.js"
const fm = FileManager.local()
const PATH = fm.joinPath(fm.cacheDirectory(), "it-trend-widget.code.js")
let code = null
try {
  const req = new Request(RAW + "?t=" + Date.now()); req.timeoutInterval = 10
  code = await req.loadString()
  if (!code.includes("ListWidget")) throw new Error("bad code")
  fm.writeString(PATH, code)
} catch {
  if (fm.fileExists(PATH)) code = fm.readString(PATH)  // 오프라인이면 마지막으로 받은 코드
}
if (code) {
  await eval(`(async () => {\n${code}\n})()`)
} else {
  const w = new ListWidget()
  w.addText("위젯 코드를 불러오지 못했어요. 인터넷 연결 후 다시 실행해 주세요.")
  if (config.runsInWidget) Script.setWidget(w); else await w.presentSmall()
  Script.complete()
}
