"""Compare independently graded native Claude and GPT lane runs offline."""
import argparse
import json
import statistics
from collections import Counter
from pathlib import Path


ARMS = ("claude", "gpt")
RESULTS = ("passed", "failed", "blocked", "unfinished")
ISSUES = ("incorrect", "incomplete", "unsupported", "constraints", "repetition", "recovery")
FIELDS = {"task", "slot", "environment", "arm", "model", "run", "result", "reviewed", "issues", "wallMs", "toolErrors"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def identifier(value):
    return isinstance(value, str) and bool(value.strip())


def load_record(line):
    """Avoid silently accepting the last of two conflicting grades or identities."""
    def unique(fields):
        result = dict(fields)
        require(len(result) == len(fields), "duplicate JSON field")
        return result

    return json.loads(line, object_pairs_hook=unique)


def late(row, deadlines):
    limit = deadlines.get(row["task"])
    return limit is not None and row["result"] != "blocked" and row["wallMs"] >= limit


def grade(row, task, deadlines):
    if task:
        if row["result"] == "blocked":
            return None
        if row["result"] in ("unfinished", "failed") or late(row, deadlines):
            return False
    if not row["reviewed"] or row["result"] == "unfinished":
        return None
    return not row["issues"]


def verdict(pair, task, deadlines):
    native, lane = (grade(pair[arm], task, deadlines) for arm in ARMS)
    if native is None or lane is None:
        return "excluded"
    if native == lane:
        return "bothPass" if lane else "bothFail"
    return "wins" if lane else "losses"


def compare(plan, rows):
    """Each immutable task and slot must have exactly one observation per arm."""
    require(isinstance(plan, dict) and set(plan) - {"deadlinesMs"} == {"tasks", "slots", "environment", "models"},
            "invalid plan")
    tasks, slots, models = plan["tasks"], plan["slots"], plan["models"]
    require(isinstance(tasks, list) and tasks and all(map(identifier, tasks)) and len(set(tasks)) == len(tasks),
            "unique task snapshots required")
    require(type(slots) is int and slots > 0 and identifier(plan["environment"]), "invalid schedule")
    require(isinstance(models, dict) and set(models) == set(ARMS) and all(map(identifier, models.values()))
            and models["claude"] != models["gpt"], "distinct pinned models required")
    tasks = set(tasks)
    deadlines = plan.get("deadlinesMs", {})
    require(isinstance(deadlines, dict) and deadlines.keys() <= tasks
            and all(type(ms) is int and ms > 0 for ms in deadlines.values()), "invalid task deadline")
    pairs, seen, totals = {}, set(), {}
    for arm in ARMS:
        totals[arm] = dict(results=dict.fromkeys(RESULTS, 0), issues=dict.fromkeys(ISSUES, 0),
                           reviewed=0, toolErrors=0, late=0)
    for row in rows:
        require(isinstance(row, dict) and set(row) == FIELDS, "invalid observation fields")
        arm, slot, task = row["arm"], row["slot"], row["task"]
        require(arm in ARMS and row["model"] == models[arm] and row["environment"] == plan["environment"],
                "foreign model or environment")
        require(identifier(task) and task in tasks and type(slot) is int and 0 <= slot < slots, "foreign task or slot")
        pair = pairs.setdefault((task, slot), {})
        require(arm not in pair and identifier(row["run"]) and row["run"] not in seen, "duplicate or invalid run")
        seen.add(row["run"])
        require(row["result"] in RESULTS and type(row["reviewed"]) is bool, "invalid result or review")
        issues = row["issues"]
        require(isinstance(issues, list) and all(issue in ISSUES for issue in issues)
                and len(set(issues)) == len(issues) and (row["reviewed"] or not issues), "invalid review findings")
        require(all(type(row[k]) is int and row[k] >= 0 for k in ("toolErrors", "wallMs")), "invalid measurement")
        pair[arm] = row
        total = totals[arm]
        total["results"][row["result"]] += 1
        total["reviewed"] += int(row["reviewed"])
        total["toolErrors"] += row["toolErrors"]
        total["late"] += int(late(row, deadlines))
        for issue in issues:
            total["issues"][issue] += 1
    require(len(seen) == len(tasks) * slots * len(ARMS), "incomplete comparison")
    report = summarize(pairs.values(), deadlines)
    report["arms"] = totals
    # Preserve plan order without exporting task identifiers or depending on arrival order.
    report["byTask"] = [summarize([pairs[task, slot] for slot in range(slots)], deadlines)
                        for task in plan["tasks"]]
    return report


def summarize(pairs, deadlines):
    report = dict(pairs=len(pairs))
    for name in ("task", "response"):
        counts = Counter(verdict(pair, name == "task", deadlines) for pair in pairs)
        report[name] = {k: counts[k] for k in ("wins", "losses", "bothPass", "bothFail", "excluded")}
    deltas = [pair["gpt"]["wallMs"] - pair["claude"]["wallMs"] for pair in pairs
              if all(row["reviewed"] and row["result"] in ("passed", "failed") for row in pair.values())]
    report["wall"] = dict(pairs=len(deltas), medianDeltaMs=statistics.median(deltas) if deltas else None,
                          maxDeltaMs=max(deltas, default=None))
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("observations", type=Path)
    args = parser.parse_args()
    try:
        with args.observations.open(encoding="utf8") as stream:
            print(json.dumps(compare(load_record(args.plan.read_text(encoding="utf8")),
                                     (load_record(line) for line in stream)), indent=2))
    except (OSError, ValueError, OverflowError, RecursionError) as exc:
        parser.error(str(exc) if type(exc) is ValueError else "cannot read comparison inputs")
