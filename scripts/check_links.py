#!/usr/bin/env python3
"""Check the linked repositories and the README links of IntuiDATHE.

    check_links.py pins     every pinned commit is on that repository's main, with green checks
    check_links.py readme   every link and image in README.md loads
    check_links.py report   print which pins are behind main
    check_links.py report --issue OWNER/REPO
                            also write that table into one open issue

Standard library only. Set GITHUB_TOKEN to raise GitHub's request limit; `--issue` needs it.
"""

import argparse
import configparser
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from itertools import islice
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = "https://api.github.com"
START, END = "<!-- pins:start -->", "<!-- pins:end -->"
ISSUE_TITLE = "Linked versions are behind main"
# GitHub counts these conclusions of a check as passed.
PASSED = {"success", "neutral", "skipped"}
# How far back to look for a main commit with green checks.
SEARCH_DEPTH = 20


def fetch(url, method="GET", body=None, headers=None, tries=3):
    """The response body. Retries network errors, 429 and 5xx; other HTTP errors are final."""
    data = None if body is None else json.dumps(body).encode()
    for attempt in range(tries):
        request = urllib.request.Request(url, data, headers or {}, method=method)
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return response.read()
        except (urllib.error.URLError, TimeoutError) as error:
            code = getattr(error, "code", None)
            final = code is not None and code != 429 and code < 500
            if final or attempt == tries - 1:
                raise
            time.sleep(2**attempt)


def api(path, method="GET", body=None):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "link-check"}
    if token := os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    return json.loads(fetch(f"{API}/{path}", method, body, headers))


def read_pins():
    """[(path, OWNER/REPO, commit)] of every submodule in the checked-out commit."""
    modules = configparser.ConfigParser()
    modules.read_string((ROOT / ".gitmodules").read_text())
    pins = []
    for section in modules.sections():
        path = modules[section]["path"]
        repo = re.fullmatch(r"https://github\.com/([^/]+/[^/]+?)(?:\.git)?", modules[section]["url"])
        entry = subprocess.run(
            ["git", "ls-tree", "HEAD", "--", path], cwd=ROOT, check=True, capture_output=True, text=True
        ).stdout.split()
        if not repo or len(entry) < 3 or entry[1] != "commit":
            sys.exit(f"{path}: not a submodule linked from github.com")
        pins.append((path, repo[1], entry[2]))
    return pins


def check_state(runs):
    """'green', or what is wrong with a commit's check runs."""
    if not runs:
        return "has no checks"
    failed = [r["name"] for r in runs if r["status"] == "completed" and r["conclusion"] not in PASSED]
    if failed:
        return "failed checks: " + ", ".join(failed)
    waiting = [r["name"] for r in runs if r["status"] != "completed"]
    if waiting:
        return "checks still running: " + ", ".join(waiting)
    return "green"


def commit_state(repo, sha):
    return check_state(api(f"repos/{repo}/commits/{sha}/check-runs?per_page=100")["check_runs"])


def pin_problem(repo, sha):
    """Why this pin is not acceptable, or None."""
    try:
        # "behind" means that main contains the pinned commit and has more on top of it.
        status = api(f"repos/{repo}/compare/main...{sha}")["status"]
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return "the commit is not on GitHub"
        raise
    if status not in ("identical", "behind"):
        return "the commit is not on main"
    state = commit_state(repo, sha)
    return None if state == "green" else state


def check_pins():
    pins = read_pins()
    with ThreadPoolExecutor() as pool:
        problems = list(pool.map(lambda pin: pin_problem(pin[1], pin[2]), pins))
    for (path, _, sha), problem in zip(pins, problems):
        print(f"{'FAIL' if problem else 'ok  '}  {path} {sha[:7]}  {problem or 'on main, checks green'}")
    return not any(problems)


def find_links(markdown):
    """Targets of the inline links, images and <img>/<a> tags outside code blocks."""
    text = re.sub(r"^(```|~~~).*?^\1", "", markdown, flags=re.M | re.S)
    text = re.sub(r"`[^`\n]*`", "", text)
    inline = re.findall(r"\]\(\s*<?([^)>\s]+)>?(?:\s+\"[^\"]*\")?\s*\)", text)
    tags = re.findall(r"<(?:img|a)\b[^>]*?\b(?:src|href)=\"([^\"]+)\"", text)
    return list(dict.fromkeys(inline + tags))


def link_problem(link):
    """Why this link does not load, or None."""
    if link.startswith(("#", "mailto:")):
        return None
    if not link.startswith(("http://", "https://")):
        return None if (ROOT / link.split("#")[0]).exists() else "no such file"
    try:
        fetch(link, headers={"User-Agent": "link-check"})
    except urllib.error.HTTPError as error:
        return f"HTTP {error.code}"
    except (urllib.error.URLError, TimeoutError) as error:
        return str(getattr(error, "reason", error))
    return None


def check_readme():
    links = find_links((ROOT / "README.md").read_text())
    with ThreadPoolExecutor() as pool:
        problems = list(pool.map(link_problem, links))
    for link, problem in zip(links, problems):
        print(f"{'FAIL' if problem else 'ok  '}  {link}{'  ' + problem if problem else ''}")
    return not any(problems)


def main_line(commits):
    """The commits that main itself pointed to, newest first: first parents, no branch commits."""
    parents = {c["sha"]: c["parents"][0]["sha"] if c["parents"] else None for c in commits}
    sha = commits[0]["sha"]
    while sha in parents:
        yield sha
        sha = parents[sha]


def newest_green(repo, pin):
    """The newest commit of main after `pin` with green checks, or None."""
    commits = api(f"repos/{repo}/commits?sha=main&per_page=100")
    for sha in islice(main_line(commits), SEARCH_DEPTH):
        if sha == pin:
            return None
        if commit_state(repo, sha) == "green":
            return sha
    return None


def pin_row(pin):
    path, repo, sha = pin
    behind = api(f"repos/{repo}/compare/{sha}...main")["ahead_by"]
    return path, repo, sha, behind, newest_green(repo, sha) if behind else None


def report_table(rows):
    """Markdown for the pins that are behind; rows are (path, repo, pin, commits behind, green commit)."""
    late = [row for row in rows if row[3]]
    if not late:
        return "Every linked version is the newest `main`."
    lines = ["| Linked | Pinned | Commits behind `main` | Newest `main` commit with green checks |", "| --- | --- | --- | --- |"]
    for path, repo, sha, behind, green in late:
        url = f"https://github.com/{repo}"
        target = f"[{green[:7]}]({url}/commit/{green})" if green else "none found"
        lines.append(f"| {path} | {sha[:7]} | [{behind}]({url}/compare/{sha[:12]}...main) | {target} |")
    current = [row[0] for row in rows if not row[3]]
    if current:
        lines += ["", "Up to date: " + ", ".join(current) + "."]
    return "\n".join(lines)


def merge_section(body, section):
    """`body` with the text between the markers replaced, or None without markers."""
    head, start, rest = body.partition(START)
    _, end, tail = rest.partition(END)
    return f"{head}{START}\n{section}\n{END}{tail}" if start and end else None


def update_issue(repo, section, behind):
    """Write the table into the one open issue that has the markers, or open that issue."""
    owner = repo.split("/")[0]
    for issue in api(f"repos/{repo}/issues?state=open&per_page=100"):
        # Anyone can open an issue here, so only the owner's and this workflow's own count.
        bot = issue["user"]["login"] == "github-actions[bot]"
        if "pull_request" in issue or not (bot or issue["user"]["login"] == owner):
            continue
        body = merge_section(issue["body"] or "", section)
        if body is None:
            continue
        change = {"body": body}
        if bot and not behind:
            change |= {"state": "closed", "state_reason": "completed"}
        api(f"repos/{repo}/issues/{issue['number']}", "PATCH", change)
        return f"updated issue {issue['number']}"
    if not behind:
        return "nothing is behind, no issue needed"
    body = (
        f"{START}\n{section}\n{END}\n\n"
        "The `links` workflow keeps the table above current and closes this issue once every "
        "linked version is the newest `main`. Text outside the table is left alone."
    )
    issue = api(f"repos/{repo}/issues", "POST", {"title": ISSUE_TITLE, "body": body})
    return f"opened issue {issue['number']}"


def report(issue_repo):
    with ThreadPoolExecutor() as pool:
        rows = list(pool.map(pin_row, read_pins()))
    section = report_table(rows)
    print(section)
    if issue_repo:
        print("\n" + update_issue(issue_repo, section, any(row[3] for row in rows)))
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["pins", "readme", "report"])
    parser.add_argument("--issue", metavar="OWNER/REPO", help="write the report into an issue of this repository")
    args = parser.parse_args()
    checks = {"pins": check_pins, "readme": check_readme, "report": lambda: report(args.issue)}
    sys.exit(0 if checks[args.what]() else 1)


if __name__ == "__main__":
    main()
