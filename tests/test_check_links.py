import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import check_links as cl


def run(name, status="completed", conclusion="success"):
    return {"name": name, "status": status, "conclusion": conclusion}


class CheckState(unittest.TestCase):
    # Reference: GitHub Docs, "About protected branches", require status checks:
    # a check passes with the conclusion successful, skipped or neutral.
    def test_passed_conclusions(self):
        runs = [run("a"), run("b", conclusion="skipped"), run("c", conclusion="neutral")]
        self.assertEqual(cl.check_state(runs), "green")

    def test_other_conclusions_are_named(self):
        for conclusion in ("failure", "cancelled", "timed_out", "action_required", "stale"):
            self.assertEqual(cl.check_state([run("a"), run("b", conclusion=conclusion)]), "failed checks: b")

    def test_running_and_missing_checks_are_not_green(self):
        self.assertEqual(cl.check_state([run("a", "in_progress", None)]), "checks still running: a")
        self.assertEqual(cl.check_state([]), "has no checks")


class FindLinks(unittest.TestCase):
    # Reference: CommonMark 0.31.2, sections 6.3 (links), 6.4 (images), 6.1 (code spans)
    # and 4.5 (fenced code blocks: their content is not parsed as links).
    def test_inline_links_and_images(self):
        text = '[link](/uri "title") ![foo](/url) [a](<b>) [![moon](moon.jpg)](/uri2)'
        self.assertEqual(cl.find_links(text), ["/uri", "/url", "b", "moon.jpg", "/uri2"])

    def test_code_is_not_a_link(self):
        self.assertEqual(cl.find_links("`[a](b)`\n\n```\n[c](d)\n```\n\n[e](f)"), ["f"])

    # Regression test, no outside reference: raw HTML and repeated targets.
    def test_html_and_repeats(self):
        self.assertEqual(cl.find_links('<img width="9" src="x.png"> [a](u) [b](u)'), ["u", "x.png"])


class MainLine(unittest.TestCase):
    # Reference: git's own `git log --first-parent`, on a history with one merged branch.
    def test_same_as_git(self):
        with tempfile.TemporaryDirectory() as folder:

            def git(*args):
                config = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]
                done = subprocess.run(["git", *config, *args], cwd=folder, check=True, capture_output=True, text=True)
                return done.stdout.split("\n")[:-1]

            git("init", "-q", "-b", "main")
            git("commit", "-q", "--allow-empty", "-m", "first")
            git("checkout", "-q", "-b", "side")
            git("commit", "-q", "--allow-empty", "-m", "side")
            git("checkout", "-q", "main")
            git("commit", "-q", "--allow-empty", "-m", "second")
            git("merge", "-q", "--no-ff", "-m", "merge", "side")
            commits = []
            for line in git("log", "--format=%H %P"):
                sha, *parents = line.split()
                commits.append({"sha": sha, "parents": [{"sha": p} for p in parents]})
            self.assertEqual(len(commits), 4)
            self.assertEqual(list(cl.main_line(commits)), git("log", "--first-parent", "--format=%H"))


class Report(unittest.TestCase):
    # Regression tests of our own format, no outside reference.
    def test_section_replaced_and_rest_kept(self):
        body = f"before\n{cl.START}\nold\n{cl.END}\nafter"
        self.assertEqual(cl.merge_section(body, "new"), f"before\n{cl.START}\nnew\n{cl.END}\nafter")
        self.assertIsNone(cl.merge_section("no markers", "new"))

    def test_table_lists_only_late_pins(self):
        table = cl.report_table([("A", "o/A", "a" * 40, 3, "b" * 40), ("B", "o/B", "c" * 40, 0, None)])
        self.assertIn("| A | aaaaaaa | [3](https://github.com/o/A/compare/aaaaaaaaaaaa...main) |", table)
        self.assertNotIn("| B |", table)
        self.assertIn("Up to date: B.", table)


if __name__ == "__main__":
    unittest.main()
