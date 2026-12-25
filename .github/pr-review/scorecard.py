"""Builds the review schema, then turns Claude's grades into a PR scorecard.

  python scorecard.py schema   print the JSON schema Claude must follow
  python scorecard.py post     post or update the comment; exit 1 if the PR fails
"""
import json
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote

MARKER = "<!-- pr-review-scorecard -->"
CONFIG = json.loads(Path(__file__).with_name("config.json").read_text(encoding="utf-8"))
WEIGHTS = CONFIG["weights"]
LEVELS = ["blocker", "major", "minor"]
ICON = {"blocker": "🔴", "major": "🟠", "minor": "🟡"}


def obj(props):
    return {"type": "object", "properties": props, "required": list(props),
            "additionalProperties": False}


def schema():
    text = {"type": "string"}
    category = obj({"score": {"type": ["number", "null"]}, "reason": text})
    finding = obj({
        "severity": {"type": "string", "enum": LEVELS},
        "category": {"type": "string", "enum": list(WEIGHTS)},
        "file": text, "line": {"type": "integer"},
        "title": text, "problem": text, "fix": text,
    })
    return obj({"summary": text, "categories": obj({c: category for c in WEIGHTS}),
                "findings": {"type": "array", "items": finding}})


def total(categories):
    """Weighted score out of 100. Categories that do not apply are left out."""
    used = [(w, min(10, max(0, categories[c]["score"])))
            for c, w in WEIGHTS.items() if categories[c]["score"] is not None]
    weight = sum(w for w, _ in used)
    return round(sum(w * s for w, s in used) * 10 / weight) if weight else None


def verdict(review):
    score = total(review["categories"])
    blockers = sum(f["severity"] == "blocker" for f in review["findings"])
    passed = (score is None or score >= CONFIG["pass_score"]) and not (
        blockers and CONFIG["fail_on_blocker"])
    return score, blockers, passed


def clean(value):
    """Keep model text on one line, out of HTML, and unable to ping people."""
    value = " ".join(str(value).split())
    for old, new in (("&", "&amp;"), ("<", "&lt;"), ("|", "\\|"), ("@", "@\u200b")):
        value = value.replace(old, new)
    return value


def render(review, repo, sha):
    score, blockers, passed = verdict(review)
    shown = "Not scored" if score is None else f"{score}/100"
    out = [MARKER, f"## {'✅' if passed else '❌'} PR scorecard: {shown}", "",
           clean(review["summary"]), "",
           f"Needs {CONFIG['pass_score']}/100"
           + (" and no blockers" if CONFIG["fail_on_blocker"] else "")
           + f". Blockers found: {blockers}.", "",
           "| Category | Score | Weight | Why |", "|---|---|---|---|"]
    for name, weight in WEIGHTS.items():
        item = review["categories"][name]
        s = item["score"]
        s = "N/A" if s is None else (
            f"{'🟢' if s >= 7 else '🟠' if s >= 4 else '🔴'} {s:g}/10")
        label = name.replace("_", " ").capitalize().replace("Api", "API")
        out.append(f"| {label} | {s} | {weight}% | {clean(item['reason'])} |")
    findings = sorted(review["findings"], key=lambda f: LEVELS.index(f["severity"]))
    out += ["", f"### Findings ({len(findings)})", ""]
    if not findings:
        out.append("No issues found.")
    for f in findings[:40]:
        path = f["file"].strip().removeprefix("./")
        link = f"https://github.com/{repo}/blob/{sha}/{quote(path)}#L{f['line']}"
        out.append(f"- {ICON[f['severity']]} **{f['severity'].capitalize()}: {clean(f['title'])}** "
                   f"([{clean(path)}:{f['line']}]({link}))<br>{clean(f['problem'])}"
                   f"<br>**Fix:** {clean(f['fix'])}")
    if len(findings) > 40:
        out.append(f"- {len(findings) - 40} more not shown.")
    out += ["", f"<sub>Reviewed commit {sha[:7]}. AI review from reading the code; "
                "it does not run tests or load tests.</sub>"]
    return "\n".join(out)[:65000]


def gh(*args, body=None):
    if body is not None:
        args += ("--input", "-")
    return subprocess.run(["gh", "api", *args], check=True, text=True, encoding="utf-8",
                          stdout=subprocess.PIPE,
                          input=None if body is None else json.dumps({"body": body})).stdout


def post(body, repo, pr):
    query = (f'.[] | select(.user.login == "github-actions[bot]") '
             f'| select(.body | startswith("{MARKER}")) | .id')
    ids = gh(f"repos/{repo}/issues/{pr}/comments?per_page=100", "--paginate", "--jq", query).split()
    if ids:
        gh("-X", "PATCH", f"repos/{repo}/issues/comments/{ids[0]}", body=body)
    else:
        gh("-X", "POST", f"repos/{repo}/issues/{pr}/comments", body=body)


def main():
    if sys.argv[1:] == ["schema"]:
        print(json.dumps(schema(), separators=(",", ":")))
        return 0
    repo, pr, sha = (os.environ[k] for k in ("REPO", "PR", "SHA"))
    raw = os.environ.get("REVIEW", "").strip()
    if not raw:
        post(f"{MARKER}\n## ⚠️ PR scorecard: review did not finish\n\n"
             f"Commit {sha[:7]} was not graded. Open the Actions log for the reason, "
             "then re-run the job.", repo, pr)
        return 1
    review = json.loads(raw)
    body = render(review, repo, sha)
    post(body, repo, pr)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(body + "\n")
    return 0 if verdict(review)[2] else 1


if __name__ == "__main__":
    sys.exit(main())
