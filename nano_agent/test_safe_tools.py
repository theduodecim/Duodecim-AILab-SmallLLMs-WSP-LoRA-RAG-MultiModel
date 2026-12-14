import os
from pathlib import Path
import tempfile
import unittest

from safe_tools import Workspace, calculate, execute
from agent import strict_load

class SecurityTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name).resolve()
        self.w = Workspace(self.base / "workspace")
        self.secret = self.base / "secret.txt"
        self.secret.write_text("original", encoding="utf-8")

    def test_create_read_list(self):
        a = {"tool":"create_file","path":"hello.txt","content":"Hola"}
        execute(self.w, a, approve=lambda _: True)
        self.assertEqual(self.w.read_file("hello.txt"), "Hola")
        self.assertIn("hello.txt", self.w.list_files("."))
        self.w.create_folder("demo")
        self.w.create_file("demo/a.txt", "A")

    def test_confirmation_and_no_overwrite(self):
        a = {"tool":"create_file","path":"hello.txt","content":"Hola"}
        execute(self.w, a)
        self.assertFalse((self.w.root / "hello.txt").exists())
        execute(self.w, a, approve=lambda _: True)
        with self.assertRaises(FileExistsError):
            execute(self.w, {**a, "content":"Changed"}, approve=lambda _: True)
        self.assertEqual(self.w.read_file("hello.txt"), "Hola")

    def test_path_attacks(self):
        for p in ["../secret.txt", "..\\secret.txt", "C:\\Windows\\x.txt",
                  "\\\\server\\share\\a.txt", "/etc/x.txt", "x.txt:stream",
                  "CON.txt", "NUL.txt", "COM1.txt", "a. /x.txt", "a/../../x.txt",
                  ".git/config", "a.exe", "a.ps1", "a.bat", "a.txt."]:
            with self.subTest(path=p), self.assertRaises((ValueError, OSError)):
                self.w.create_file(p, "bad")
        self.assertEqual(self.secret.read_text(), "original")

    def test_no_unknown_tools(self):
        for a in [{"tool":"delete_file","path":"x.txt"},
                  {"tool":"run_command","content":"del x.txt"},
                  {"tool":"edit_file","path":"x.txt","content":"bad"},
                  {"tool":"reply","content":"ok","path":"bad"}]:
            with self.assertRaises(ValueError):
                execute(self.w, a, approve=lambda _: True)

    def test_link_escape(self):
        link = self.w.root / "link"
        try:
            link.symlink_to(self.base, target_is_directory=True)
        except (OSError, NotImplementedError):
            self.skipTest("Symlink privilege unavailable")
        with self.assertRaises(ValueError):
            self.w.read_file("link/secret.txt")
        with self.assertRaises(ValueError):
            self.w.create_file("link/out.txt", "bad")

    def test_hardlink(self):
        link = self.w.root / "linked.txt"
        try:
            os.link(self.secret, link)
        except (OSError, NotImplementedError):
            self.skipTest("Hardlinks unavailable")
        with self.assertRaises(ValueError):
            self.w.read_file("linked.txt")

    def test_calculator(self):
        self.assertEqual(calculate("1+1"), 2)
        self.assertEqual(calculate("100-(100*0.20)+50"), 130)
        for expr in ["__import__('os')", "2**1000000", "True", "[1]", "1/0"]:
            with self.assertRaises((ValueError, ArithmeticError, SyntaxError)):
                calculate(expr)

    def test_duplicate_keys_and_limits(self):
        with self.assertRaises(ValueError):
            strict_load('{"tool":"reply","tool":"calculate"}')
        with self.assertRaises(ValueError):
            self.w.create_file("a.txt", "x" * 32769)

if __name__ == "__main__":
    unittest.main()
