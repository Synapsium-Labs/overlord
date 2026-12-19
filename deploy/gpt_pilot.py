"""Offline GPT pilot. Generate paired jobs and score their exported events without launching a client."""
import argparse
import json
import math
import random
import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

REPLAY_FIELDS = ("text-hit", "call-hit", "text-empty", "text-absent", "call-absent")
RETRY_OUTCOMES = ("absorbed", "fallback", "refresh-after-401", "continuations")
FINAL_OUTCOMES = ("2xx", "4xx", "5xx", "client-gone", "drain-cut", "continuation-cap")

GUIDANCE = (
    "Follow the repository and session instructions. Inspect relevant files before editing. "
    "Group independent reads when supported. Use the supplied editing tools and check each result. "
    "Run the relevant tests, report failures and identify any work still incomplete. "
    "Before a context handoff, record changed files, verified results and the next unresolved step."
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def number(value):
    require(type(value) in (int, float) and math.isfinite(value) and value >= 0, "invalid measurement")
    return value


def tokens(value):
    require(type(value) is int, "missing or fractional tokens")
    return number(value)


@dataclass(frozen=True)
class Provider:
    arm: str
    executable: str
    effort: str = ""
    guidance: str = ""

    def job(self, model, session):
        if self.arm == "A":
            args = ["exec", "--json", "-m", model, "--sandbox", "workspace-write", "-"]
        else:
            args = ["-p", "--output-format", "stream-json", "--verbose", "--model", model,
                    "--effort", self.effort, "--session-id", session, "--no-session-persistence",
                    "--strict-mcp-config", "--disallowedTools", "WebFetch,WebSearch"]
            if self.guidance:
                args.extend(["--append-system-prompt", self.guidance])
        return {"arm": self.arm, "argv": [self.executable] + args, "model": model,
                "session": session, "effort": self.effort or "catalogue-default"}


def plan(manifest):
    """Balance starting position across three slots per task. No shell execution or access to a live lane."""
    model, wrapper, effort = (manifest[k] for k in ("model", "wrapper", "effort"))
    require(all(isinstance(x, str) and x and not x.startswith("-") for x in (model, wrapper, effort)),
            "missing client configuration")
    providers = [Provider("A", "codex"), Provider("B", wrapper, effort)]
    if manifest.get("guidance") is True:
        providers.append(Provider("guided", wrapper, effort, GUIDANCE))
    tasks = manifest["tasks"]
    require(tasks and len(set(tasks)) == len(tasks) and all(isinstance(t, str) and t for t in tasks),
            "unique task snapshot IDs required")
    rng = random.Random(manifest["seed"])
    namespace = uuid.uuid5(uuid.NAMESPACE_URL, json.dumps(manifest, sort_keys=True))
    jobs = []
    for slot in range(3):
        order = list(tasks)
        rng.shuffle(order)
        for task in order:
            offset = (slot + tasks.index(task)) % len(providers)
            for provider in providers[offset:] + providers[:offset]:
                key = json.dumps([task, slot, provider.arm, provider.guidance])
                session = str(uuid.UUID(int=uuid.uuid5(namespace, key).int, version=4))
                jobs.append(dict(provider.job(model, session), task=task, slot=slot))
    return jobs


def measure(job, run):
    """Consume one native exec JSONL stream or a single session's bridge request records."""
    require(run["session"] == job["session"] and run["model"] == job["model"], "run identity mismatch")
    require(type(run["passed"]) is bool and type(run["reviewed"]) is bool, "external grade required")
    totals = Counter(runs=1, wallMs=number(run["wallMs"]), weeklyPoints=number(run["weeklyPoints"]),
                     toolErrors=tokens(run["toolErrors"]), compactions=tokens(run["compactions"]))
    next_post = {}  # One sequence per message. None closes it, even when other messages interleave.
    finished = False
    failed = False
    for row in run["events"]:
        if job["arm"] == "A":
            if row["type"] in ("turn.failed", "error"):
                failed = True
            if row["type"] != "turn.completed":
                continue
            usage = row["usage"]
            inp, cached, out = (tokens(usage[k]) for k in ("input_tokens", "cached_input_tokens", "output_tokens"))
            finished = True
        else:
            require(type(row["v"]) is int and row["v"] == 1
                    and row["session"] == job["session"] and row["model"] == job["model"],
                    "foreign bridge record")
            message, post = tokens(row["message"]), tokens(row["post"])
            require(message > 0 and post == next_post.get(message, 0), "invalid bridge answer sequence")
            outcome = row["outcome"]
            require(outcome in RETRY_OUTCOMES + FINAL_OUTCOMES, "invalid bridge outcome")
            if outcome in RETRY_OUTCOMES:
                next_post[message] = post + 1
                totals["retries" if outcome != "continuations" else "continuations"] += 1
            else:
                next_post[message] = None
                if outcome != "2xx":
                    failed = True
            if outcome == "continuation-cap":
                totals["unfinished"] += 1
            finished = outcome == "2xx"
            # The first POST owns replay counts even if its failure supplied no usage.
            replay = row.get("replay", {})
            require(isinstance(replay, dict) and all(k in REPLAY_FIELDS for k in replay)
                    and (post == 0 or not replay), "invalid bridge replay counts")
            for name in REPLAY_FIELDS:
                totals[name] += tokens(replay.get(name, 0))
            # Model identity and effort are independent of the availability of usage.
            require(row["served"] != "other", "model substitution")
            require(row["served"] in (None, "same", "absent"), "invalid served model indicator")
            if row["served"] != "same" or row["effort"] != job["effort"]:
                totals["unverified"] += 1
            if row["inputTokens"] is None and outcome not in ("continuations", "2xx"):
                for field in ("cachedTokens", "outputTokens"):
                    if row.get(field) is not None:
                        tokens(row[field])
                totals["unmeasured"] += 1
                continue
            inp, cached, out = (tokens(row[k]) for k in ("inputTokens", "cachedTokens", "outputTokens"))
        require(cached <= inp, "cached exceeds input")
        totals.update(input=inp, cached=cached, output=out, measured=1)
    require((finished or failed) and all(post is None for post in next_post.values()), "truncated run")
    totals["passed"] = int(finished and not failed and run["passed"])
    totals["accepted"] = int(totals["passed"] and run["reviewed"])
    return totals


def report(jobs, runs):
    remaining = {j["session"]: j for j in jobs}
    totals = defaultdict(Counter)
    pairs = defaultdict(dict)
    for run in runs:
        job = remaining.pop(run["session"], None)
        require(job is not None, "duplicate or unexpected run")
        values = measure(job, run)
        totals[job["arm"]].update(values)
        pairs[job["task"], job["slot"]][job["arm"]] = values["accepted"]
    require(not remaining and pairs, "incomplete comparison")
    result = {}
    for arm, t in totals.items():
        differences = [pair[arm] - pair["A"] for pair in pairs.values()]
        result[arm] = dict(t, wins=differences.count(1), losses=differences.count(-1),
                           acceptance=t["accepted"] / t["runs"],
                           cacheShare=t["cached"] / t["input"] if t["input"] else None,
                           weeklyPointsPerAccepted=t["weeklyPoints"] / t["accepted"] if t["accepted"] else None)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--runs", type=Path, help="JSONL, one externally graded run per scheduled job")
    args = parser.parse_args()
    schedule = plan(json.loads(args.manifest.read_text(encoding="utf8")))
    if args.runs:
        with args.runs.open(encoding="utf8") as stream:
            print(json.dumps(report(schedule, (json.loads(line) for line in stream)), indent=2))
    else:
        for item in schedule:
            print(json.dumps(item))
