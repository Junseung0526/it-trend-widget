"""IT/개발/취업 트렌드를 모아 public/trends.json 으로 저장. 표준 라이브러리만 사용.

항목 형식: {title, url, meta?(점수·회사 등 짧은 정보), time?(ISO), desc?(설명)}
"""
import json, re, html, os, xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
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


def feed(url, n=N, desc=False):
    """RSS/Atom 공통 파서. desc=True면 요약 첫 120자도."""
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
            elif desc and ct in ("description", "summary") and c.text:
                text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", c.text))).strip()
                it["desc"] = text[:120]
        if it.get("title"):
            out.append(it)
        if len(out) >= n:
            break
    return out


def yozm():
    url = "https://yozm.wishket.com/magazine/feed/"
    try:
        return feed(url, desc=True)
    except Exception:
        # GitHub Actions IP는 AWS WAF가 막음(405) → 공개 RSS 변환 서비스 경유
        d = json.loads(get("https://api.rss2json.com/v1/api.json?rss_url=" + quote(url, safe="")))
        assert d["status"] == "ok", d
        return [{"title": html.unescape(i["title"]), "url": i["link"],
                 "desc": re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", i.get("description") or ""))).strip()[:120],
                 "time": iso((i.get("pubDate") or "").replace(" ", "T") + "+00:00")} for i in d["items"][:N]]


def devto():
    """DEV.to 공식 API: 최근 하루 인기 글, 영어만."""
    arts = [a for a in json.loads(get("https://dev.to/api/articles?top=1&per_page=30")) if a.get("language", "en") == "en"]
    arts.sort(key=lambda a: a.get("public_reactions_count", 0), reverse=True)
    return [{"title": a["title"], "url": a["url"], "time": a.get("published_at"),
             "meta": f"❤️{a.get('public_reactions_count', 0)} · 💬{a.get('comments_count', 0)}"} for a in arts[:N]]


# 3) 국내 기업 기술블로그 (RSS)
BLOGS = {
    "토스": "https://toss.tech/rss.xml",
    "카카오": "https://tech.kakao.com/feed/",
    "우아한형제들": "https://techblog.woowahan.com/feed/",
    "네이버 D2": "https://d2.naver.com/d2.atom",
    "당근": "https://medium.com/feed/daangn",
    "카카오페이": "https://tech.kakaopay.com/rss",
    "LY": "https://techblog.lycorp.co.jp/ko/feed/index.xml",
    "뱅크샐러드": "https://blog.banksalad.com/rss.xml",
}


def tech_blogs():
    """여러 회사 블로그 최신 글을 합쳐 최신순. 일부 블로그가 실패해도 나머지로."""
    def one(item):
        company, url = item
        try:
            return [{**it, "meta": company} for it in feed(url, n=5)]
        except Exception as e:
            print(f"블로그 {company} 실패: {e}")
            return []
    with ThreadPoolExecutor(len(BLOGS)) as ex:
        posts = [p for ps in ex.map(one, BLOGS.items()) for p in ps]
    if not posts:
        raise RuntimeError("모든 기술블로그 실패")
    posts.sort(key=lambda p: p.get("time") or "", reverse=True)
    return posts[:N]


def hn():
    ids = json.loads(get("https://hacker-news.firebaseio.com/v0/topstories.json"))[:N]
    with ThreadPoolExecutor(N) as ex:
        items = ex.map(lambda i: json.loads(get(f"https://hacker-news.firebaseio.com/v0/item/{i}.json")), ids)
    return [{"title": it["title"], "url": f"https://news.ycombinator.com/item?id={it['id']}",
             "meta": f"▲{it.get('score', 0)} · 💬{it.get('descendants', 0)}", "orig": it.get("url"),
             "time": datetime.fromtimestamp(it["time"], timezone.utc).isoformat()} for it in items if it]


def lobsters():
    return [{"title": s["title"], "url": s["comments_url"], "meta": f"▲{s['score']} · 💬{s['comment_count']}", "orig": s.get("url"),
             "time": s["created_at"]} for s in json.loads(get("https://lobste.rs/hottest.json"))[:N]]


def gh_trending():
    out = []
    for art in get("https://github.com/trending").decode().split("<article")[1:]:
        repo = re.search(r'<h2 class="h3 lh-condensed">\s*<a [^>]*href="/([^"]+)"', art)
        if not repo:
            continue
        desc = re.search(r'<p class="col-9[^"]*">\s*(.*?)\s*</p>', art, re.S)
        lang = re.search(r'itemprop="programmingLanguage">([^<]+)', art)
        today = re.search(r"([\d,]+) stars today", art)
        stars = int(today.group(1).replace(",", "")) if today else 0
        if stars < 50:  # 오래된 대형 저장소가 별 몇 개로 끼는 것 제외
            continue
        out.append({"title": repo.group(1), "url": f"https://github.com/{repo.group(1)}", "_stars": stars,
                     "desc": html.unescape(re.sub(r"<[^>]+>", "", desc.group(1))).strip() if desc else None,
                     "meta": " · ".join(x for x in (today and f"★{today.group(1)} today", lang and lang.group(1)) if x)})
    out.sort(key=lambda r: r["_stars"], reverse=True)
    for r in out:
        del r["_stars"]
    return out[:N]


JOBS = {}  # 점핏 전체 공고 (jobs.json 용)


def jumpit_all():
    """점핏 전체 공고를 모두 수집. 일부 페이지 실패는 건너뜀."""
    def page(p):
        return json.loads(get(f"https://jumpit-api.saramin.co.kr/api/positions?sort=popular&page={p}"))["result"]
    first = page(1)
    size = max(1, len(first.get("positions") or []))
    pages = min(100, -(-first["totalCount"] // size))  # 안전 상한 100페이지

    def safe(p):
        try:
            return page(p).get("positions") or []
        except Exception as e:
            print(f"점핏 {p}페이지 실패: {e}")
            return []
    with ThreadPoolExecutor(5) as ex:
        rest = [x for ps in ex.map(safe, range(2, pages + 1)) for x in ps]
    seen, out = set(), []
    for pos in (first.get("positions") or []) + rest:
        if pos.get("id") in seen:  # 인기순이 수집 중 바뀌어 겹칠 수 있음
            continue
        seen.add(pos.get("id"))
        out.append(pos)
    return first["totalCount"], out


def jumpit():
    """점핏 개발자 채용(인기순): 전체 공고 수, 회사당 1개 공고, 회사 기준 인기 기술스택."""
    total, positions = jumpit_all()
    JOBS.update(total=total, positions=positions)
    company_stacks, items, seen = {}, [], set()
    for pos in positions:
        co = pos.get("companyName") or "?"
        company_stacks.setdefault(co, set()).update(pos.get("techStacks") or [])
        if co not in seen and len(items) < N:
            seen.add(co)
            items.append({"title": pos["title"], "url": f"https://jumpit.saramin.co.kr/position/{pos['id']}",
                          "meta": " · ".join([co, *(pos.get("techStacks") or [])[:3]])})
    stacks = Counter(t for ts in company_stacks.values() for t in ts)
    return {"total": total, "companies": len(company_stacks),
            "newcomer": sum(bool(p.get("newcomer")) for p in positions),
            "topStacks": stacks.most_common(10), "items": items}


def jumpit_details(ids, cache, limit=900):
    """공고 상세(학력·업력·혜택·필수/우대 기술·게시일). 이미 받은 id는 cache 재사용, 새 공고만 요청."""
    vocab = {}  # 소문자 → 원래 이름 (전체 공고의 기술스택 사전)
    for p in JOBS.get("positions", []):
        for t in p.get("techStacks") or []:
            vocab.setdefault(str(t).lower(), str(t))
    pats = [(name, re.compile(r"(?<![0-9a-z가-힣])" + re.escape(low) + r"(?![0-9a-z가-힣+#])", re.I))
            for low, name in vocab.items() if len(low) >= 2]

    def mentioned(text):
        return sorted({name for name, rx in pats if rx.search(text or "")})[:20]

    def one(pid):
        try:
            r = json.loads(get(f"https://jumpit-api.saramin.co.kr/api/position/{pid}")).get("result") or {}
        except Exception as e:
            print(f"점핏 상세 {pid} 실패: {e}")
            return pid, None
        age = r.get("establishPeriod")
        return pid, {
            "pub": str(r.get("publishedAt") or "")[:10] or None,
            "edu": str(r.get("educationName") or "")[:20] or None,
            "age": age if isinstance(age, int) else None,
            "tags": [str(t.get("name"))[:30] for t in r.get("tags") or [] if isinstance(t, dict) and t.get("name")][:10],
            "req": mentioned(r.get("qualifications")),
            "pref": mentioned(r.get("preferredRequirements")),
        }
    todo = [i for i in ids if i not in cache][:limit]
    with ThreadPoolExecutor(5) as ex:
        got = dict(ex.map(one, todo))
    print(f"점핏 상세: 새로 {len(todo)}개 요청, 성공 {sum(v is not None for v in got.values())}개")
    return {**{i: cache[i] for i in ids if i in cache}, **{k: v for k, v in got.items() if v}}


# 한국(점핏) vs 해외(HN Who is hiring) 비교용 기술 사전: 이름 → (HN 정규식, 점핏 기술스택 별칭)
TECH = {
    "Python": (r"\bPython\b", ["python"]),
    "Java": (r"\bJava\b(?!Script)", ["java"]),
    "JavaScript": (r"\bJavaScript\b|\bJS\b", ["javascript"]),
    "TypeScript": (r"\bTypeScript\b|\bTS\b", ["typescript"]),
    "Go": (r"\bGolang\b|\bGo\b(?= *[,/|)]| developer| engineer)", ["go", "golang"]),
    "Rust": (r"\bRust\b", ["rust"]),
    "C++": (r"\bC\+\+", ["c++"]),
    "C#": (r"\bC#", ["c#"]),
    "Kotlin": (r"\bKotlin\b", ["kotlin"]),
    "Swift": (r"\bSwift\b", ["swift"]),
    "Ruby": (r"\bRuby\b|\bRails\b", ["ruby", "ruby on rails"]),
    "PHP": (r"\bPHP\b", ["php"]),
    "Elixir": (r"\bElixir\b", ["elixir"]),
    "React": (r"\bReact\b(?! Native)", ["react", "react.js"]),
    "Vue.js": (r"\bVue", ["vue.js", "vue"]),
    "Next.js": (r"\bNext\.?js\b", ["next.js"]),
    "Node.js": (r"\bNode(\.?js)?\b", ["node.js", "nodejs"]),
    "Spring": (r"\bSpring\b", ["spring", "spring boot", "springboot"]),
    "Django": (r"\bDjango\b", ["django"]),
    "FastAPI": (r"\bFastAPI\b", ["fastapi"]),
    ".NET": (r"\.NET\b", [".net", "asp.net"]),
    "React Native": (r"\bReact Native\b", ["react native"]),
    "Flutter": (r"\bFlutter\b", ["flutter"]),
    "AWS": (r"\bAWS\b", ["aws"]),
    "GCP": (r"\bGCP\b|Google Cloud", ["gcp", "google cloud platform"]),
    "Azure": (r"\bAzure\b", ["azure"]),
    "Kubernetes": (r"\bKubernetes\b|\bk8s\b", ["kubernetes", "k8s"]),
    "Docker": (r"\bDocker\b", ["docker"]),
    "Terraform": (r"\bTerraform\b", ["terraform"]),
    "PostgreSQL": (r"\bPostgres(QL)?\b", ["postgresql", "postgres"]),
    "MySQL": (r"\bMySQL\b", ["mysql"]),
    "MongoDB": (r"\bMongo(DB)?\b", ["mongodb"]),
    "Redis": (r"\bRedis\b", ["redis"]),
    "Kafka": (r"\bKafka\b", ["kafka", "apache kafka"]),
    "Spark": (r"\bSpark\b", ["spark", "apache spark"]),
    "Linux": (r"\bLinux\b", ["linux"]),
    "GraphQL": (r"\bGraphQL\b", ["graphql"]),
    "PyTorch": (r"\bPyTorch\b", ["pytorch"]),
    "TensorFlow": (r"\bTensorFlow\b", ["tensorflow"]),
    "LLM": (r"\bLLMs?\b", ["llm"]),
}


def hn_hiring(months=6):
    """HN 'Who is hiring?' 최근 몇 달: 달마다 글 수와 기술 언급 글 수(글당 1번)."""
    hits = json.loads(get("https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring"
                          "&query=who%20is%20hiring&hitsPerPage=20"))["hits"]
    threads = [h for h in hits if str(h.get("title", "")).startswith("Ask HN: Who is hiring?")][:months]
    rx = {k: re.compile(v[0]) for k, v in TECH.items()}

    def one(h):
        try:
            d = json.loads(get(f"https://hn.algolia.com/api/v1/items/{h['objectID']}"))
        except Exception as e:
            print("HN hiring 실패:", e)
            return None
        posts = [html.unescape(re.sub(r"<[^>]+>", " ", c.get("text") or "")) for c in d.get("children") or [] if c.get("text")]
        m = re.search(r"\((\w+) (\d{4})\)", h["title"])
        return {"m": f"{m.group(2)}-{m.group(1)[:3]}" if m else h["title"], "date": str(h.get("created_at", ""))[:10],
                "n": len(posts), "c": {k: sum(bool(r.search(t)) for t in posts) for k, r in rx.items()}}
    with ThreadPoolExecutor(3) as ex:
        out = [x for x in ex.map(one, threads) if x]
    return sorted(out, key=lambda x: x["date"])


def saramin(key, max_calls=20):
    """사람인 공식 Open API (IT개발·데이터, job_mid_cd=2). 키는 GitHub Secret SARAMIN_KEY.
    공고별이 아니라 집계만 저장: 키워드(직무·기술)·경력·지역·학력·연봉·고용형태."""
    from urllib.parse import urlencode
    kw, exp, loc, edu, sal, typ = Counter(), Counter(), Counter(), Counter(), Counter(), Counter()
    total, seen, start = None, 0, 0
    for _ in range(max_calls):  # 하루 호출 한도(500) 안쪽으로
        q = urlencode({"access-key": key, "job_mid_cd": 2, "count": 110, "start": start, "fields": "count"})
        d = json.loads(get(f"https://oapi.saramin.co.kr/job-search?{q}"))
        jobs = (d.get("jobs") or {})
        total = int(jobs.get("total") or 0) if total is None else total
        items = jobs.get("job") or []
        if not items:
            break
        for j in items:
            pos = j.get("position") or {}
            name = lambda k: str((pos.get(k) or {}).get("name") or "")
            kw.update({x.strip() for x in name("job-code").split(",") if x.strip()})
            exp[name("experience-level") or "?"] += 1
            loc.update({x.split()[0] for x in name("location").replace("&gt;", " ").split(",") if x.strip()})
            edu[name("required-education-level") or "?"] += 1
            typ.update({x.strip() for x in name("job-type").split(",") if x.strip()})
            sal[str((j.get("salary") or {}).get("name") or "?")] += 1
        seen += len(items)
        start += 1
        if seen >= total:
            break
    return {"total": total or 0, "sample": seen, "kw": kw.most_common(80), "exp": exp.most_common(),
            "loc": loc.most_common(20), "edu": edu.most_common(), "type": typ.most_common(), "salary": sal.most_common(15)}


def jobs_json(prev_history):
    """기술 트렌드 페이지용: 공고별 핵심 필드 + 날짜별 기술 수요 기록(최대 365일)."""
    prev = previous("jobs.json")
    cache = {p["id"]: p["d"] for p in prev.get("positions") or [] if isinstance(p, dict) and isinstance(p.get("d"), dict)}
    if os.path.exists("public/jobs.json") and not cache:  # 로컬 실행 시 직전 파일 재사용
        try:
            cache = {p["id"]: p["d"] for p in json.load(open("public/jobs.json"))["positions"] if isinstance(p.get("d"), dict)}
        except Exception:
            pass
    details = jumpit_details([p.get("id") for p in JOBS.get("positions", []) if isinstance(p.get("id"), int)], cache)
    # 같은 기술의 대소문자 표기 통일 (AZURE/Azure → 더 많이 쓰인 표기)
    spell = Counter(str(t) for p in JOBS.get("positions", []) for t in p.get("techStacks") or [])
    canon = {}
    for name, n in spell.most_common():
        canon.setdefault(name.lower(), name)
    fix = lambda xs: list(dict.fromkeys(canon.get(str(x).lower(), str(x)) for x in xs))
    for d in details.values():
        d["req"], d["pref"] = fix(d.get("req") or []), fix(d.get("pref") or [])
    pos = []
    for p in JOBS.get("positions", []):
        if not isinstance(p.get("id"), int):
            continue
        locs = [l.split()[0] for l in p.get("locations") or [] if isinstance(l, str) and l.strip()]
        pos.append({
            "id": p["id"], "t": str(p.get("title", ""))[:200], "c": str(p.get("companyName", ""))[:80],
            "cat": [c.strip() for c in str(p.get("jobCategory") or "").split(",") if c.strip()][:6],
            "st": [x[:40] for x in fix(p.get("techStacks") or [])][:20],
            "min": p.get("minCareer") if isinstance(p.get("minCareer"), int) else None,
            "max": p.get("maxCareer") if isinstance(p.get("maxCareer"), int) else None,
            "new": bool(p.get("newcomer")), "loc": sorted(set(locs))[:5],
            "v": p.get("viewCount") or 0, "s": p.get("scrapCount") or 0,
            "end": None if p.get("alwaysOpen") else p.get("closedAt"),
        })
        if p["id"] in details:
            pos[-1]["d"] = details[p["id"]]
    today = datetime.now(timezone(timedelta(hours=9))).date().isoformat()
    st, cat = Counter(), Counter()
    for p in pos:
        st.update(set(p["st"])); cat.update(set(p["cat"]))
    snap = {"d": today, "n": len(pos), "st": dict(st.most_common(60)), "cat": dict(cat)}
    hist = [h for h in prev_history if isinstance(h, dict) and h.get("d") != today][-364:] + [snap]
    kr = {k: sum(any(s.lower() in v[1] for s in p["st"]) for p in pos) for k, v in TECH.items()}
    try:
        hn_months = hn_hiring()
    except Exception as e:
        print("HN hiring 실패:", e)
        hn_months = prev.get("global", {}).get("hn") or []
    sar = None
    if os.environ.get("SARAMIN_KEY"):
        try:
            sar = saramin(os.environ["SARAMIN_KEY"])
        except Exception as e:  # 키 오류 메시지에 키가 섞이지 않게 종류만 출력
            print("사람인 실패:", type(e).__name__)
            sar = prev.get("saramin")
    return {"updated": datetime.now(timezone.utc).isoformat(), "total": JOBS.get("total", len(pos)),
            "positions": pos, "history": hist, "global": {"kr": kr, "krN": len(pos), "hn": hn_months},
            "saramin": sar}


SOURCES = {
    "GeekNews": lambda: feed("https://news.hada.io/rss/news"),
    "Hacker News": hn,
    "Lobsters": lobsters,
    "요즘IT": yozm,
    "기업 기술블로그": tech_blogs,
    "DEV.to": devto,
    "Techmeme": lambda: feed("https://www.techmeme.com/feed.xml"),
    "Product Hunt": lambda: feed("https://www.producthunt.com/feed"),
    "GitHub Trending": gh_trending,
    "점핏 채용": jumpit,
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


def previous(file="trends.json"):
    """직전에 배포된 데이터. 실패한 소스는 이걸로 채워 위젯이 비지 않게."""
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    if "/" not in repo:
        return {}
    owner, name = repo.split("/")
    try:
        d = json.loads(get(f"https://{owner.lower()}.github.io/{name}/{file}"))
        return d if isinstance(d, dict) else {}
    except Exception as e:
        print(f"previous {file} fail:", e)
        return {}


def norm_url(u):
    u = re.sub(r"^https?://(www\.)?", "", str(u or "").lower()).split("#")[0]
    return re.sub(r"[?/]+$", "", u)


def norm_title(t):
    return re.sub(r"[^0-9a-z가-힣]", "", str(t or "").lower())


def dedupe(data):
    """SOURCES 순서가 우선순위. 앞 소스에 이미 나온 기사(원문 링크나 제목 같음)는 뒤에서 뺌."""
    seen = set()
    for k, v in data.items():
        items = v if isinstance(v, list) else v.get("items") if isinstance(v, dict) else None
        if not items:
            continue
        keep = []
        for it in items:
            keys = {("u", norm_url(it.get(f))) for f in ("orig", "url") if it.get(f)} | {("t", norm_title(it.get("title")))}
            if keys & seen:
                continue
            seen |= keys
            keep.append(it)
        items[:] = keep


def stamp_first_seen(items, prev_items):
    """날짜 없는 피드(요즘IT): 처음 수집한 시각을 time으로."""
    known = {it.get("url"): it.get("time") for it in prev_items if isinstance(it, dict)}
    now = datetime.now(timezone.utc).isoformat()
    for it in items:
        if not it.get("time"):
            it["time"] = known.get(it.get("url")) or now


def ok(v):
    return isinstance(v, list) and len(v) > 0 or isinstance(v, dict) and bool(v.get("items"))


if __name__ == "__main__":
    with ThreadPoolExecutor(len(SOURCES)) as ex:
        data = dict(zip(SOURCES, ex.map(run, SOURCES.values())))
    failed = [k for k, v in data.items() if not ok(v)]
    prev = previous().get("sources", {})
    for k in failed:
        print(f"{k} 실패: {data[k]}")
        if ok(prev.get(k)):
            data[k] = prev[k]  # 직전 데이터 유지
    if all(not ok(v) for v in data.values()):
        raise SystemExit("모든 소스 실패 → 배포 안 함 (기존 데이터 유지)")
    if isinstance(data.get("요즘IT"), list):
        stamp_first_seen(data["요즘IT"], prev.get("요즘IT") if isinstance(prev.get("요즘IT"), list) else [])
    dedupe(data)
    os.makedirs("public", exist_ok=True)
    with open("public/trends.json", "w", encoding="utf-8") as f:
        json.dump({"updated": datetime.now(timezone.utc).isoformat(), "sources": data}, f, ensure_ascii=False)
    print("ok", len(SOURCES) - len(failed), "failed:", failed)
    prev_jobs = previous("jobs.json")
    if JOBS.get("positions"):
        jobs = jobs_json(prev_jobs.get("history") or [])
    elif prev_jobs.get("positions"):
        jobs = prev_jobs  # 점핏 실패 → 직전 데이터 유지
        print("점핏 실패: jobs.json 직전 데이터 유지")
    else:
        jobs = None
    if jobs:
        with open("public/jobs.json", "w", encoding="utf-8") as f:
            json.dump(jobs, f, ensure_ascii=False, separators=(",", ":"))
        print("jobs", len(jobs["positions"]), "history", len(jobs["history"]))
