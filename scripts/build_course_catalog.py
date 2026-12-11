"""Build the public historical course index; normalize private workbooks offline.

Private output is deliberately separate from the Jekyll source tree.
"""
import argparse
import csv
import json
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "assets/docs/courses/courses_undergrad_2022_2023_Fall.csv"
PUBLIC_OUTPUT = ROOT / "assets/portal/courses-public.json"
TERM = "2022-2023学年1学期"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def text(value):
    return str(value).strip() if value is not None else ""


def instructors(value):
    return [part.strip() for part in re.split(r"[,，;；、\n]+", text(value)) if part.strip()]


def public_archive(path=ARCHIVE):
    courses, classes = {}, []
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            number = text(row["课程序号"])
            code, sep, section = number.rpartition(".")
            if not sep or not code or not section:
                raise ValueError("Invalid archived class number")
            course = courses.setdefault(code, {"code": code, "name": text(row["课程名称"]),
                                                "source": "published_2022_archive"})
            if course["name"] != text(row["课程名称"]):
                raise ValueError(f"Conflicting archived course name: {code}")
            classes.append({"course_code": code, "term": TERM, "class_number": number,
                            "section": section, "course_name": text(row["课程名称"]), "teachers": instructors(row["教师"]),
                            "credits": text(row["学分"]), "assessment": None, "textbooks": None,
                            "source": "published_2022_archive", "status": "historical"})
    validate_classes(classes)
    return {"schema_version": 1, "courses": sorted(courses.values(), key=lambda c: c["code"]),
            "classes": sorted(classes, key=class_key), "code_relations": []}


def class_key(row):
    return row["course_code"], row["term"], row["class_number"]


def validate_classes(classes):
    keys = [class_key(row) for row in classes]
    if any(not all(key) for key in keys) or len(keys) != len(set(keys)):
        raise ValueError("Missing or duplicate course/term/class key")


def read_workbook(path):
    """Read the first worksheet without formulas, executing macros or network access."""
    with zipfile.ZipFile(path) as archive:
        shared = []
        if "xl/sharedStrings.xml" in archive.namelist():
            shared = ["".join(t.text or "" for t in s.findall(".//m:t", NS))
                      for s in ET.fromstring(archive.read("xl/sharedStrings.xml")).findall("m:si", NS)]
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        rows = []
        for row in sheet.findall("m:sheetData/m:row", NS):
            values = {}
            for cell in row.findall("m:c", NS):
                column = re.match(r"[A-Z]+", cell.attrib["r"]).group()
                node = cell.find("m:v", NS)
                value = node.text if node is not None else None
                if cell.get("t") == "s" and value is not None:
                    value = shared[int(value)]
                elif cell.get("t") == "inlineStr":
                    value = "".join(t.text or "" for t in cell.findall(".//m:t", NS))
                values[column] = value
            rows.append(values)
    if not rows:
        raise ValueError("Empty workbook")
    return [{name: row.get(col) for col, name in rows[0].items() if name} for row in rows[1:]]


def normalized_private(catalog, offerings, public):
    """Allowlist only course-level and teaching-class data, never personnel IDs,
    internal comments, enrollment counts, schedules, rooms or creator data.
    Code changes are recorded as source assertions, not transitive equivalence.
    """
    courses = {row["code"]: dict(row) for row in public["courses"]}
    relations, classes = [], list(public["classes"])
    current = set()
    aliases = defaultdict(set)
    for row in catalog:
        code = text(row["代码"])
        if not code or code in current:
            raise ValueError("Missing or duplicate catalog code")
        current.add(code)
        courses[code] = {"code": code, "name": text(row["中文名"]),
                         "name_en": text(row.get("英文名")), "credits": text(row.get("学分")),
                         "level": text(row.get("学历层次")), "language": text(row.get("授课语言")),
                         "prerequisites": text(row.get("默认先修课程")), "source": "internal_catalog"}
        old = text(row.get("旧课程代码"))
        if old and old != code:
            for item in re.split(r"[,，;；、\s]+", old):
                if item:
                    aliases[item].add(code)
    for old, targets in sorted(aliases.items()):
        for new in sorted(targets):
            relations.append({"from_code": old, "to_code": new,
                              "relation": "reported_previous_code",
                              "status": "ambiguous" if len(targets) > 1 or old in current else "reported",
                              "source": "internal_catalog"})
        if old not in courses:
            courses[old] = {"code": old, "name": None, "source": "reported_historical_code"}
    for row in offerings:
        code = text(row["课程代码"])
        number = text(row["课程序号"])
        term = text(row["学期"])
        if not code or not term or not number:
            raise ValueError("Missing offering identity")
        if code not in courses:
            courses[code] = {"code": code, "name": text(row["课程名称"]),
                             "source": "unmatched_offering"}
        status = "approved" if text(row.get("审核状态")) == "审核通过" else "unconfirmed"
        classes.append({"course_code": code, "term": term, "class_number": number,
                        "section": number.removeprefix(code + ".") if number.startswith(code + ".") else number,
                        "course_name": text(row["课程名称"]), "teachers": instructors(row.get("授课教师")), "credits": text(row.get("学分")),
                        "assessment": text(row.get("考核方式")) or None, "textbooks": None,
                        "language": text(row.get("授课语言")), "source": "internal_offerings",
                        "status": status, "catalog_match": code in current})
    validate_classes(classes)
    return {"schema_version": 1, "courses": sorted(courses.values(), key=lambda x: x["code"]),
            "classes": sorted(classes, key=class_key), "code_relations": relations}


def serialize(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, indent=2) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--private-catalog", type=Path)
    parser.add_argument("--private-offerings", type=Path)
    parser.add_argument("--private-output", type=Path)
    args = parser.parse_args()
    public = public_archive()
    if any((args.private_catalog, args.private_offerings, args.private_output)):
        if not all((args.private_catalog, args.private_offerings, args.private_output)):
            parser.error("All three private arguments are required")
        target = args.private_output.resolve()
        if target.is_relative_to(ROOT):
            parser.error("Private plaintext must never be written inside the public repository")
        data = normalized_private(read_workbook(args.private_catalog), read_workbook(args.private_offerings), public)
        # Exclusive, private creation prevents accidental overwrite or world-readable output.
        import os
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as output:
            output.write(serialize(data))
        print(f"Private normalized record: {len(data['courses'])} code observations, {len(data['classes'])} classes, "
              f"{len(data['code_relations'])} reported relations. No upload.")
    elif args.check:
        if PUBLIC_OUTPUT.read_text(encoding="utf-8") != serialize(public):
            raise SystemExit("Public archive index is stale")
    else:
        PUBLIC_OUTPUT.write_text(serialize(public), encoding="utf-8")
        print(f"Published archive only: {len(public['courses'])} courses, {len(public['classes'])} classes.")


if __name__ == "__main__":
    main()
