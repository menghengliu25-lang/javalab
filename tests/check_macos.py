"""Run all programming reference answers using the optional local checker."""
from pathlib import Path
import json
import sys
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "macos"))
from grader import grade_code


def check(question):
    result = grade_code(question, question["solution"])
    assert result["score"] == question["points"], (question["id"], result)
    return len(result["cases"])


data = json.loads((ROOT / "docs/app/data.json").read_text(encoding="utf-8"))
with ThreadPoolExecutor(max_workers=2) as pool:
    scores = list(pool.map(check, (q for q in data["bank"] if q["type"] == "java")))
assert len(scores) == 16
print(f"OK: {len(scores)} programs, {sum(scores)} cases.")
