#!/usr/bin/env python3
"""Collect only public event metadata advertised on official Fudan websites."""
import argparse
import datetime as dt
import hashlib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "_data" / "events.json"
HOSTS = {"math.fudan.edu.cn", "scms.fudan.edu.cn"}
SCMS = "https://scms.fudan.edu.cn/index.htm"
MATH_SOURCES = (
    ("https://math.fudan.edu.cn/", "学术通知"),
    ("https://math.fudan.edu.cn/xsbg/list.htm", "学术报告"),
    ("https://math.fudan.edu.cn/xshy/list.htm", "学术会议"),
    ("https://math.fudan.edu.cn/sqxx/list.htm", "暑期学校"),
    ("https://math.fudan.edu.cn/tlb/list.htm", "讨论班"),
)
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
MONTHS = {m: i for i, m in enumerate(
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], 1)}

class Node:
    def __init__(self, tag="", attrs=None):
        self.tag, self.attrs, self.children = tag, dict(attrs or ()), []
    @property
    def text(self):
        if self.tag in ("style", "script"):
            return ""
        return re.sub(r"\s+", " ", "".join(
            child.text if isinstance(child, Node) else child for child in self.children)).strip()
    def has(self, name):
        return name in self.attrs.get("class", "").split()
    def find(self, tag=None, cls=None):
        for child in self.children:
            if isinstance(child, Node):
                if (tag is None or child.tag == tag) and (cls is None or child.has(cls)):
                    yield child
                yield from child.find(tag, cls)
    def first(self, tag=None, cls=None):
        return next(self.find(tag, cls), None)

class DOM(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.root = Node()
        self.stack = [self.root]
        self.feed(text)
    def handle_starttag(self, tag, attrs):
        child = Node(tag, attrs)
        self.stack[-1].children.append(child)
        if tag not in VOID:
            self.stack.append(child)
    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs))
    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                break
    def handle_data(self, data):
        self.stack[-1].children.append(data)

def official_url(base, href):
    u = urllib.parse.urlsplit(urllib.parse.urljoin(base, href))
    if u.hostname not in HOSTS or u.scheme not in ("https", "http") or not u.path:
        return None
    return urllib.parse.urlunsplit(("https", u.netloc, u.path, u.query, ""))

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "FDU-MATH academic events index (https://github.com/FDU-MATH/FDU-MATH.github.io)"})
    with urllib.request.urlopen(req, timeout=25) as response:
        if urllib.parse.urlsplit(response.geturl()).hostname not in HOSTS:
            raise ValueError("Unexpected redirect to nonpublic/nonofficial host")
        body = response.read(2_000_001)
        if len(body) > 2_000_000:
            raise ValueError("Unexpectedly large page")
        return body.decode(response.headers.get_content_charset() or "utf-8", "replace")

def make_record(source, title, url, category, start, end=None, kind="event", date_text=None, speaker=None):
    if not title or len(title) > 500 or not url or not start:
        return None
    # A source frequently reuses one list page for a talk; include title and date.
    key = hashlib.sha256((source + "|" + url + "|" + title + "|" + start).encode()).hexdigest()[:20]
    d = dt.date.fromisoformat(start)
    return {"id": key, "source": source, "title": title, "url": url, "category": category,
            "date_kind": kind, "start": start, "end": end or start,
            "date_text": date_text or start, "speaker": speaker or "",
            "month": d.strftime("%b").upper(), "day": str(d.day), "year": d.year}

def scms_date(text):
    # Exact dates published on SCMS homepage, including same-year ranges.
    match = re.search(r"\b([A-Z][a-z]{2})\s+(\d{1,2})(?:\s*[-–—]\s*(?:([A-Z][a-z]{2})\s+)?(\d{1,2}))?,\s*(\d{4})\b", text)
    if not match:
        return None
    m1, day1, m2, day2, year = match.groups()
    try:
        start = dt.date(int(year), MONTHS[m1], int(day1))
        end = dt.date(int(year), MONTHS[m2 or m1], int(day2 or day1))
        if end < start:
            start = start.replace(year=start.year - 1)
        return start.isoformat(), end.isoformat(), match.group(0)
    except (ValueError, KeyError):
        return None

def parse_scms(html):
    records = []
    root = DOM(html).root
    for block in root.find("div", "lecture"):
        heading = block.first("div", "lec-tit")
        box = block.first("div", "lec-con")
        if not heading or not box:
            continue
        for item in box.find("li"):
            date = item.first("span")
            link = item.first("a")
            if not date or not link:
                continue
            parsed = scms_date(date.text)
            if not parsed:
                continue
            start, end, label = parsed
            speaker = date.text.split("丨", 1)[1].strip() if "丨" in date.text else ""
            u = official_url(SCMS, link.attrs.get("href", ""))
            rec = make_record("SCMS", link.text, u, heading.text, start, end,
                              date_text=label, speaker=speaker)
            if rec:
                records.append(rec)
    if not records:
        raise ValueError("SCMS markup changed: no dated event records")
    return records

ACADEMIC = ("学术报告", "学术前沿", "讲座", "论坛", "暑期学校", "学术会议", "讨论班", "研讨会", "学术交流")

def parse_math(html, url, category):
    records = []
    root = DOM(html).root
    for item in root.find("li", "news"):
        title = item.first("div", "news_title")
        if not title:
            continue
        a = title.first("a")
        day = item.first("div", "days")
        year = item.first("div", "year") or item.first("div", "month")
        if not a or not day or not year:
            continue
        text = a.attrs.get("title") or a.text
        if category == "学术通知" and not any(word in text for word in ACADEMIC):
            continue
        try:
            if "." in day.text:  # home: month.day + year
                m, d = map(int, day.text.split("."))
                y = int(year.text)
            else:               # archive: day + year.month
                y, m = map(int, year.text.split("."))
                d = int(day.text)
            date = dt.date(y, m, d).isoformat()
        except ValueError:
            continue
        u = official_url(url, a.attrs.get("href", ""))
        rec = make_record("数学科学学院", text.strip(), u, category, date,
                          kind="announcement", date_text=date)
        if rec:
            records.append(rec)
    return records

def collect(fetch=get):
    result = []
    errors = []
    sources = [(SCMS, "SCMS", parse_scms)]
    for url, category in MATH_SOURCES:
        sources.append((url, category, lambda html, u=url, c=category: parse_math(html, u, c)))
    for url, category, parse in sources:
        try:
            found = parse(fetch(url))
            print(f"{category}: {len(found)} records", file=sys.stderr)
            if not found:
                print(f"Public source returned no index rows: {url}", file=sys.stderr)
            result.extend(found)
        except Exception as exc:
            errors.append(f"{url}: {exc}")
        time.sleep(0.4)
    if errors:
        # A failed source is not treated as deletion of any historical records.
        for error in errors:
            print(error, file=sys.stderr)
    if not result:
        raise SystemExit("No official records recovered; keep previous data unchanged.")
    return result

def save(records):
    prior = json.loads(DEST.read_text(encoding="utf-8")) if DEST.exists() else {"events": []}
    by_id = {item["id"]: item for item in prior["events"]}
    for item in records:
        by_id[item["id"]] = item
    content = {"events": sorted(by_id.values(), key=lambda x: (x["start"], x["id"]), reverse=True)}
    # Update collection metadata only on an actual data change.
    if content["events"] == prior["events"]:
        print("No new or revised official records.")
        return
    content["updated_on"] = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date().isoformat()
    DEST.write_text(json.dumps(content, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Stored {len(content['events'])} official records.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    save(collect())
