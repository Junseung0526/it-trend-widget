"""IT/개발/취업 트렌드를 모아 public/trends.json 으로 저장. 표준 라이브러리만 사용."""
import json, re, html, os, xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.request import Request, urlopen

N = 10  # 소스당 항목 수
UA = {"User-Agent": "Mozilla/5.0 (trend-widget)"}


def translate(texts):
    """구글 번역 비공식 엔드포인트, 소스당 1번 요청(줄바꿈으로 묶음). 실패하면 None → 원문만 표시."""
    from urllib.parse import urlencode
    try:
        body = urlencode({"q": "\n".join(texts)}).encode()
        req = Request("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ko&dt=t", body, UA)
        with urlopen(req, timeout=20) as r:
            d = json.loads(r.read())
        out = "".join(seg[0] for seg in d[0] if seg[0]).split("\n")
        return [o.strip() for o in out] if len(out) == len(texts) else None
    except Exception as e:
        print("translate fail:", type(e).__name__, e)
        return None


def add_ko(items):
    todo = [it for it in items if not re.search("[가-힣]", it["title"])]
    for it, ko in zip(todo, translate([it["title"] for it in todo]) or []):
        if ko and ko != it["title"]:
            it["ko"] = ko


def get(url):
    with urlopen(Request(url, headers=UA), timeout=20) as r:
        return r.read()


def feed(url):
    """RSS/Atom 공통 파서."""
    root = ET.fromstring(get(url))
    out = []
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag not in ("item", "entry"):
            continue
        t = l = None
        for c in el:
            ct = c.tag.split("}")[-1]
            if ct == "title":
                t = (c.text or "").strip()
            elif ct == "link":
                l = c.get("href") or (c.text or "").strip()
        if t:
            out.append({"title": html.unescape(t), "url": l})
        if len(out) >= N:
            break
    return out


def yozm():
    url = "https://yozm.wishket.com/magazine/feed/"
    try:
        return feed(url)
    except Exception:
        # GitHub Actions IP는 AWS WAF가 막음(405) → 공개 RSS 변환 서비스 경유
        from urllib.parse import quote
        d = json.loads(get("https://api.rss2json.com/v1/api.json?rss_url=" + quote(url, safe="")))
        assert d["status"] == "ok", d
        return [{"title": html.unescape(i["title"]), "url": i["link"]} for i in d["items"][:N]]


def hn():
    ids = json.loads(get("https://hacker-news.firebaseio.com/v0/topstories.json"))[:N]
    with ThreadPoolExecutor(N) as ex:
        items = ex.map(lambda i: json.loads(get(f"https://hacker-news.firebaseio.com/v0/item/{i}.json")), ids)
    return [{"title": it["title"], "url": f"https://news.ycombinator.com/item?id={it['id']}", "score": it.get("score")} for it in items if it]


def lobsters():
    return [{"title": s["title"], "url": s["comments_url"], "score": s["score"]} for s in json.loads(get("https://lobste.rs/hottest.json"))[:N]]


def gh_trending():
    page = get("https://github.com/trending").decode()
    repos = re.findall(r'<h2 class="h3 lh-condensed">\s*<a [^>]*href="/([^"]+)"', page)[:N]
    return [{"title": r, "url": f"https://github.com/{r}"} for r in repos]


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
                items.append({"title": f"{pos['companyName']} · {pos['title']}", "url": f"https://jumpit.saramin.co.kr/position/{pos['id']}"})
    return {"total": total, "newcomerInSample": newcomer, "topStacks": stacks.most_common(10), "items": items}


def remoteok():
    jobs = [j for j in json.loads(get("https://remoteok.com/api")) if "position" in j][:N]
    # RemoteOK 약관: 출처 링크 표기 필요 → url 유지
    return [{"title": f"{j['company']} · {j['position']}", "url": j["url"]} for j in jobs]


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
    "HN 채용": lambda: feed("https://hnrss.org/whoishiring/jobs"),
}


def run(fn):
    try:
        return fn()
    except Exception as e:  # 한 소스가 죽어도 나머지는 살림
        return {"error": f"{type(e).__name__}: {e}"}


if __name__ == "__main__":
    with ThreadPoolExecutor(len(SOURCES)) as ex:
        data = dict(zip(SOURCES, ex.map(run, SOURCES.values())))
    for k, v in data.items():
        if k != "GitHub Trending" and (isinstance(v, list) or "items" in v):  # 저장소 이름은 번역 안 함
            add_ko(v if isinstance(v, list) else v["items"])
    failed = [k for k, v in data.items() if isinstance(v, dict) and "error" in v]
    assert len(failed) < len(SOURCES), "모든 소스 실패"
    os.makedirs("public", exist_ok=True)
    with open("public/trends.json", "w", encoding="utf-8") as f:
        json.dump({"updated": datetime.now(timezone.utc).isoformat(), "sources": data}, f, ensure_ascii=False)
    print("ok", len(SOURCES) - len(failed), "failed:", failed)
