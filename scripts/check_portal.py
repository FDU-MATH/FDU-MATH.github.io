"""Smoke-check the actual Jekyll output without downloading external pages."""
import pathlib
import sys
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote

site = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
routes = ("", "learn", "learn/courses", "events", "resources", "community", "about", "members")
archives = ("archive/2022-home", "archive/2022-about", "courses", "activities", "posts")

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.ids = set()
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.add(attrs["id"])
        for key in ("href", "src"):
            if key in attrs:
                self.links.append(attrs[key])

for route in routes:
    path = site / route / "index.html"
    assert path.is_file(), f"Missing {path}"
    page = Links()
    page.feed(path.read_text(encoding="utf-8"))
    assert "main" in page.ids, f"Missing main content for {route}"
    for link in page.links:
        parts = urlsplit(link)
        if parts.scheme or parts.netloc or not parts.path.startswith("/"):
            continue
        target = site / unquote(parts.path.lstrip("/"))
        assert target.is_file() or (target / "index.html").is_file(), f"{route}: missing {link}"

for route in archives:
    assert (site / route / "index.html").is_file(), f"Missing preserved route {route}"

home = (site / "index.html").read_text(encoding="utf-8")
assert 'id="surface"' in home and 'id="motion-toggle"' in home
assert "官网原文" in home
assert "scms.fudan.edu.cn" in home
assert "math.fudan.edu.cn" in home
print(f"Verified {len(routes)} portal routes and {len(archives)} historical paths.")

course_page = (site / "learn/courses/index.html").read_text(encoding="utf-8")
assert 'id="course-catalog"' in course_page
assert (site / "assets/portal/courses-public.json").is_file()

assert not (site / "_backend").exists()
