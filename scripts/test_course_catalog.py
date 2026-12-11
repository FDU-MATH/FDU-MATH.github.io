import unittest
from build_course_catalog import public_archive, normalized_private, validate_classes

class CatalogTests(unittest.TestCase):
    def test_public_archive(self):
        data = public_archive()
        self.assertEqual(len(data["courses"]), 69)
        self.assertEqual(len(data["classes"]), 118)
        self.assertEqual(len({c["course_code"] for c in data["classes"]}),69)
        self.assertTrue(all(c["assessment"] is None and c["textbooks"] is None for c in data["classes"]))
        self.assertFalse(data["code_relations"])

    def test_private_identity_and_parallel_classes(self):
        catalog = [{"代码":"NEW1","中文名":"同名","旧课程代码":"OLD"},
                   {"代码":"NEW2","中文名":"同名","旧课程代码":"OLD"}]
        rows = [{"课程代码":"NEW1","课程序号":"NEW1.01","学期":"A","课程名称":"同名",
                 "授课教师":"甲、乙","考核方式":"考试","审核状态":"审核通过",
                 "授课教师工号":"SECRET","实际人数":"SECRET","创建人":"SECRET"},
                {"课程代码":"NEW1","课程序号":"NEW1.02","学期":"A","课程名称":"同名",
                 "授课教师":"丙","考核方式":"论文","审核状态":"未提交"},
                {"课程代码":"NEW1","课程序号":"NEW1.01","学期":"B","课程名称":"同名"},
                {"课程代码":"MISSING","课程序号":"MISSING.01","学期":"B","课程名称":"历史"}]
        data = normalized_private(catalog,rows,{"courses":[],"classes":[]})
        self.assertEqual(len(data["classes"]),4)
        self.assertEqual(len(data["courses"]),4)
        self.assertEqual([r["status"] for r in data["code_relations"]],["ambiguous","ambiguous"])
        self.assertEqual([r["assessment"] for r in data["classes"] if r["term"]=="A"],
                         ["考试","论文"])
        self.assertNotIn("SECRET",str(data))
        self.assertEqual(next(c for c in data["courses"] if c["code"]=="MISSING")["source"],"unmatched_offering")

    def test_duplicate_class_rejected(self):
        row = {"course_code":"A","term":"B","class_number":"C"}
        with self.assertRaises(ValueError): validate_classes([row,row])

if __name__ == "__main__":
    unittest.main()
