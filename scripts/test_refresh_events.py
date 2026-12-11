import datetime as dt
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("refresh", Path(__file__).with_name("refresh_events.py"))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)

class MetadataTests(unittest.TestCase):
    def test_scms(self):
        html = """
          <div class="lecture"><div class="lec-tit">Seminars</div><div class="lec-con"><ul>
            <li><span>Jan 11, 2027 丨 A. Example</span><a href="/info/test/1.htm">Example</a></li>
            <li><span>Dec 5 - Dec 6, 2026</span><a href="/info/test/2.htm">Range</a></li>
            <li><span>Dec 5, 2026</span><a href="https://example.com/test">Excluded</a></li>
          </ul></div></div>"""
        rows = r.parse_scms(html)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["date_kind"], "event")
        self.assertEqual(rows[0]["start"], "2027-01-11")
        self.assertEqual(rows[1]["end"], "2026-12-06")
        self.assertEqual(rows[0]["speaker"], "A. Example")
        self.assertEqual(rows[0]["url"], "https://scms.fudan.edu.cn/info/test/1.htm")
    def test_math(self):
        html = '<li class="news"><div class="days">12.10</div><div class="month">2026</div><div class="news_title"><a href="/test/page.htm">学术讲座示例</a></div></li>'
        rows = r.parse_math(html, "https://math.fudan.edu.cn/", "学术通知")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["date_kind"], "announcement")
        self.assertEqual(rows[0]["start"], "2026-12-10")
        self.assertEqual(rows[0]["url"], "https://math.fudan.edu.cn/test/page.htm")
    def test_reject_external_urls(self):
        for url in ("https://example.com/", "javascript:alert(1)", "https://id.fudan.edu.cn/"):
            self.assertIsNone(r.official_url(r.SCMS, url))

if __name__ == "__main__":
    unittest.main()
