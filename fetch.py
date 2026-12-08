"""IT/개발/취업 트렌드를 모아 public/trends.json 으로 저장. 표준 라이브러리만 사용.

항목 형식: {title, url, meta?(점수·회사 등 짧은 정보), time?(ISO), desc?(설명)}
"""
import json, re, html, os, xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.request import Request, urlopen
from urllib.parse import quote

N = 10  # 소스당 항목 수
UA = {"User-Agent": "Mozilla/5.0 (trend-widget)"}


MAX_BYTES = 5_000_000  # 비정상적으로 큰 응답 차단


def get(url):
    with urlopen(Request(url, headers=UA), timeout=20) as r:
        body = r.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise ValueError(f"응답이 너무 큼: {url}")
    return body


def clean(items):
    """외부 데이터 정리: http(s) 링크만, 제목은 문자열로, 길이 제한."""
    out = []
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict) or not it.get("title"):
            continue
        it = {k: v for k, v in it.items() if v is not None}
        it["title"] = str(it["title"])[:300]
        if not re.match(r"^https?://\S+$", str(it.get("url", ""))):
            it.pop("url", None)
        out.append(it)
    return out


def iso(text):
    """RSS(RFC822)/Atom(ISO) 날짜 → ISO. 못 읽으면 None."""
    text = (text or "").strip()
    for parse in (parsedate_to_datetime, datetime.fromisoformat):
        try:
            return parse(text).isoformat()
        except Exception:
            pass
    return None


def feed(url):
    """RSS/Atom 공통 파서."""
    root = ET.fromstring(get(url))
    out = []
    for el in root.iter():
        if el.tag.split("}")[-1] not in ("item", "entry"):
            continue
        it = {}
        for c in el:
            ct = c.tag.split("}")[-1]
            if ct == "title":
                it["title"] = html.unescape((c.text or "").strip())
            elif ct == "link" and "url" not in it:
                it["url"] = c.get("href") or (c.text or "").strip()
            elif ct in ("pubDate", "published", "updated", "date") and "time" not in it:
                it["time"] = iso(c.text)
        if it.get("title"):
            out.append(it)
        if len(out) >= N:
            break
    return out


def hn_jobs():
    """HN 'Who is hiring' 댓글: 제목이 'New comment by…'라 본문 첫 줄(회사 | 직무 | 위치)을 제목으로."""
    out = []
    for el in list(ET.fromstring(get("https://hnrss.org/whoishiring/jobs")).iter("item"))[:N]:
        text = html.unescape(re.sub(r"<[^>]+>", "\n", el.findtext("description") or ""))
        first = next((l.strip() for l in text.splitlines() if l.strip()), el.findtext("title"))
        out.append({"title": first[:140], "url": el.findtext("link"), "time": iso(el.findtext("pubDate"))})
    return out


def yozm():
    url = "https://yozm.wishket.com/magazine/feed/"
    try:
        return feed(url)
    except Exception:
        # GitHub Actions IP는 AWS WAF가 막음(405) → 공개 RSS 변환 서비스 경유
        d = json.loads(get("https://api.rss2json.com/v1/api.json?rss_url=" + quote(url, safe="")))
        assert d["status"] == "ok", d
        return [{"title": html.unescape(i["title"]), "url": i["link"],
                 "time": iso((i.get("pubDate") or "").replace(" ", "T") + "+00:00")} for i in d["items"][:N]]


def hn():
    ids = json.loads(get("https://hacker-news.firebaseio.com/v0/topstories.json"))[:N]
    with ThreadPoolExecutor(N) as ex:
        items = ex.map(lambda i: json.loads(get(f"https://hacker-news.firebaseio.com/v0/item/{i}.json")), ids)
    return [{"title": it["title"], "url": f"https://news.ycombinator.com/item?id={it['id']}",
             "meta": f"▲{it.get('score', 0)} · 💬{it.get('descendants', 0)}",
             "time": datetime.fromtimestamp(it["time"], timezone.utc).isoformat()} for it in items if it]


def lobsters():
    return [{"title": s["title"], "url": s["comments_url"], "meta": f"▲{s['score']} · 💬{s['comment_count']}",
             "time": s["created_at"]} for s in json.loads(get("https://lobste.rs/hottest.json"))[:N]]


def gh_trending():
    out = []
    for art in get("https://github.com/trending").decode().split("<article")[1:N + 1]:
        repo = re.search(r'<h2 class="h3 lh-condensed">\s*<a [^>]*href="/([^"]+)"', art)
        if not repo:
            continue
        desc = re.search(r'<p class="col-9[^"]*">\s*(.*?)\s*</p>', art, re.S)
        lang = re.search(r'itemprop="programmingLanguage">([^<]+)', art)
        today = re.search(r"([\d,]+) stars today", art)
        out.append({"title": repo.group(1), "url": f"https://github.com/{repo.group(1)}",
                     "desc": html.unescape(re.sub(r"<[^>]+>", "", desc.group(1))).strip() if desc else None,
                     "meta": " · ".join(x for x in (today and f"★{today.group(1)} today", lang and lang.group(1)) if x)})
    return out


def jumpit():
    """점핏 개발자 채용: 전체 공고 수 + 상위 페이지의 인기 기술스택."""
    stacks, newcomer, total, items = Counter(), 0, 0, []
    for p in (1, 2, 3):
        res = json.loads(get(f"https://jumpit-api.saramin.co.kr/api/positions?sort=rsp_rate&page={p}"))["result"]
        total = res["totalCount"]
        for pos in res["positions"]:
            stacks.update(pos.get("techStacks") or [])
            newcomer += bool(pos.get("newcomer"))
            if len(items) < N:
                items.append({"title": pos["title"], "url": f"https://jumpit.saramin.co.kr/position/{pos['id']}",
                              "meta": " · ".join([pos["companyName"], *(pos.get("techStacks") or [])[:3]])})
    return {"total": total, "newcomerInSample": newcomer, "topStacks": stacks.most_common(10), "items": items}


def remoteok():
    jobs = [j for j in json.loads(get("https://remoteok.com/api")) if "position" in j][:N]
    # RemoteOK 약관: 출처 링크 표기 필요 → url 유지
    return [{"title": j["position"], "url": j["url"], "time": j.get("date"),
             "meta": " · ".join(x for x in (j["company"], j.get("location")) if x)} for j in jobs]


SOURCES = {
    "GeekNews": lambda: feed("https://news.hada.io/rss/news"),
    "Hacker News": hn,
    "Lobsters": lobsters,
    "요즘IT": yozm,
    "DEV.to": lambda: feed("https://dev.to/feed"),
    "Techmeme": lambda: feed("https://www.techmeme.com/feed.xml"),
    "Product Hunt": lambda: feed("https://www.producthunt.com/feed"),
    "GitHub Trending": gh_trending,
    "점핏 채용": jumpit,
    "RemoteOK": remoteok,
    "HN 채용": hn_jobs,
}


def run(fn):
    try:
        v = fn()
        if isinstance(v, dict) and "items" in v:
            v["items"] = clean(v["items"])
            return v
        return clean(v)
    except Exception as e:  # 한 소스가 죽어도 나머지는 살림
        return {"error": f"{type(e).__name__}: {e}"}


def previous():
    """직전에 배포된 데이터. 실패한 소스는 이걸로 채워 위젯이 비지 않게."""
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    if "/" not in repo:
        return {}
    owner, name = repo.split("/")
    try:
        return json.loads(get(f"https://{owner.lower()}.github.io/{name}/trends.json")).get("sources", {})
    except Exception as e:
        print("previous fail:", e)
        return {}


def ok(v):
    return isinstance(v, list) and len(v) > 0 or isinstance(v, dict) and bool(v.get("items"))


if __name__ == "__main__":
    with ThreadPoolExecutor(len(SOURCES)) as ex:
        data = dict(zip(SOURCES, ex.map(run, SOURCES.values())))
    failed = [k for k, v in data.items() if not ok(v)]
    prev = previous() if failed else {}
    for k in failed:
        print(f"{k} 실패: {data[k]}")
        if ok(prev.get(k)):
            data[k] = prev[k]  # 직전 데이터 유지
    if all(not ok(v) for v in data.values()):
        raise SystemExit("모든 소스 실패 → 배포 안 함 (기존 데이터 유지)")
    os.makedirs("public", exist_ok=True)
    with open("public/trends.json", "w", encoding="utf-8") as f:
        json.dump({"updated": datetime.now(timezone.utc).isoformat(), "sources": data}, f, ensure_ascii=False)
    print("ok", len(SOURCES) - len(failed), "failed:", failed)
