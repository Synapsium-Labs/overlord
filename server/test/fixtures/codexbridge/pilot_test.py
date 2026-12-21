"""Offline checks for the pilot report and the bridge's bounded reader."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
sys.path[:0] = [str(ROOT / "deploy"), str(ROOT / "ccd")]
from codexbridge import server
from gpt_pilot import measure, plan, report
from gpt_quality import compare, load_record


class ClaudeComparisonTest(unittest.TestCase):
    def setUp(self):
        self.plan = dict(tasks=["private-snapshot"], slots=2, environment="private-client-and-tools",
                         models={"claude": "native-fixture", "gpt": "lane-fixture"})
        self.rows = [
            dict(task=self.plan["tasks"][0], slot=slot, environment=self.plan["environment"],
                 arm=arm, model=model, run=arm + str(slot), result="passed", reviewed=True,
                 issues=[], wallMs=wall, toolErrors=0)
            for slot, wall in enumerate((500, 900)) for arm, model in self.plan["models"].items()
        ]

    def test_quality_and_completion_are_distinct(self):
        self.rows[1].update(issues=["unsupported", "constraints"], wallMs=550, toolErrors=1)
        self.rows[2].update(result="blocked")
        result = compare(self.plan, reversed(self.rows))
        self.assertEqual(result["response"], dict(wins=0, losses=1, bothPass=1, bothFail=0, excluded=0))
        self.assertEqual(result["task"], dict(wins=0, losses=1, bothPass=0, bothFail=0, excluded=1))
        self.assertEqual(result["arms"]["gpt"]["issues"]["unsupported"], 1)
        self.assertEqual(result["arms"]["claude"]["results"]["blocked"], 1)
        self.assertEqual(result["arms"]["gpt"]["toolErrors"], 1)
        self.assertEqual(result["wall"], dict(pairs=1, medianDeltaMs=50, maxDeltaMs=50))
        self.assertNotIn("private", str(result))

    def test_checkpoint_deadline_is_exclusive_and_separate_from_answer_quality(self):
        plan = dict(self.plan, deadlinesMs={"private-snapshot": 180000})
        for row, ms in zip(self.rows, (179999, 180000, 180001, 2756000)):
            row["wallMs"] = ms
        report = compare(plan, self.rows)
        self.assertEqual(report["task"], dict(wins=0, losses=1, bothFail=1, bothPass=0, excluded=0))
        self.assertEqual(report["response"]["bothPass"], 2)
        self.assertEqual(report["arms"]["gpt"]["late"], 2)
        self.assertEqual(report["arms"]["claude"]["late"], 1)
        self.assertNotIn("private", str(report))
        self.rows[1].update(reviewed=False)
        self.rows[3].update(result="blocked")
        report = compare(plan, self.rows)
        self.assertEqual(report["task"]["losses"], 1)
        self.assertEqual(report["task"]["excluded"], 1)
        self.assertEqual(report["arms"]["gpt"]["late"], 1)

    def test_deadlines_are_pinned_to_known_tasks(self):
        key = self.plan["tasks"][0]
        for invalid in (None, [], {"foreign": 1}, {key: 0}, {key: True}, {key: 0.5}):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                compare(dict(self.plan, deadlinesMs=invalid), self.rows)
        more = [dict(row, task="untimed", run="new-" + row["run"]) for row in self.rows]
        report = compare(dict(self.plan, tasks=[key, "untimed"], deadlinesMs={key: 1}), self.rows + more)
        self.assertEqual(report["task"]["bothPass"], 2)
        self.assertEqual(report["task"]["bothFail"], 2)

    def test_slow_handover_is_visible_when_pooled_median_is_zero(self):
        key = self.plan["tasks"][0]
        plan = dict(self.plan, tasks=[key, "private-control"], deadlinesMs={key: 180000})
        controls = [dict(row, task="private-control", run="control-" + row["run"]) for row in self.rows]
        self.rows[1].update(wallMs=3650000)
        self.rows[3].update(result="unfinished", reviewed=False, wallMs=4000000)
        report = compare(plan, controls + self.rows[::-1])
        self.assertEqual(report["wall"]["medianDeltaMs"], 0)
        handover, control = report["byTask"]
        self.assertEqual(handover["task"]["losses"], 2)
        self.assertEqual(handover["response"]["excluded"], 1)
        self.assertEqual(handover["wall"]["maxDeltaMs"], 3649500)
        self.assertEqual(control["task"]["bothPass"], 2)
        self.assertEqual(control["wall"]["maxDeltaMs"], 0)
        self.assertNotIn("private", str(report))

    def test_no_answer_and_unreviewed(self):
        self.rows[0].update(result="unfinished", reviewed=False)
        self.rows[3].update(reviewed=False)
        result = compare(self.plan, self.rows)
        self.assertEqual(result["task"]["wins"], 1)
        self.assertEqual(result["task"]["excluded"], 1)
        self.assertEqual(result["response"]["excluded"], 2)
        self.assertEqual(result["wall"], dict(pairs=0, medianDeltaMs=None, maxDeltaMs=None))

    def test_match_by_task_and_slot_and_keep_failed_checks(self):
        self.rows[0].update(result="failed", issues=["incorrect"])
        self.rows[1].update(result="failed", issues=["incomplete"])
        second = [dict(row, task="other", run="other-" + row["run"], result="passed", issues=[])
                  for row in self.rows]
        second[2].update(issues=["recovery"])
        second[3].update(wallMs=800)
        schedule = dict(self.plan, tasks=self.plan["tasks"] + ["other"])
        result = compare(schedule, self.rows[::2] + second + self.rows[1::2])
        self.assertEqual(result["task"], dict(wins=1, losses=0, bothPass=2, bothFail=1, excluded=0))
        self.assertEqual(result["pairs"], 4)
        self.assertEqual(result["wall"], dict(pairs=4, medianDeltaMs=0, maxDeltaMs=0))
        for change in (dict(tasks=[]), dict(tasks=["a", "a"]), dict(slots=False), dict(models={"gpt": "one"}),
                       dict(models={"gpt": "same", "claude": "same"}), dict(environment="")):
            with self.subTest(fields=change), self.assertRaises(ValueError):
                compare(dict(self.plan, **change), self.rows)

    def test_reject_mismatched_or_missing_evidence(self):
        with self.assertRaisesRegex(ValueError, "duplicate JSON field"):
            load_record('{"result":"failed","result":"passed"}')
        with self.assertRaisesRegex(ValueError, "duplicate or invalid run"):
            compare(self.plan, [dict(self.rows[0], run=self.rows[1]["run"])] + self.rows[1:])
        for change in (dict(task="other"), dict(model="other"), dict(arm="unexpected"), dict(environment="other"),
                       dict(slot=False), dict(wallMs=-1), dict(toolErrors=False),
                       dict(issues=["free text"]), dict(issues=["repetition", "repetition"]),
                       dict(reviewed=False, issues=["unsupported"]), dict(result="unverified"), dict(prompt="private")):
            with self.subTest(fields=change), self.assertRaises(ValueError):
                compare(self.plan, [dict(self.rows[0], **change)] + self.rows[1:])
        for rows in (self.rows[:-2], self.rows + self.rows[:1], self.rows[1:]):
            with self.assertRaises(ValueError):
                compare(self.plan, rows)


class Fake:
    closed = 0

    def __init__(self, chunks):
        self.chunks = chunks

    def close(self):
        self.closed += 1


class FeedTest(unittest.TestCase):
    def test_compact_stream_failure_labels(self):
        label = server._compact_stream_failure
        self.assertEqual(label(False, False, "error", 869.99), "compact-stream:read-error")
        self.assertEqual(label(False, False, "error", 870), "compact-stream:read-error:near-900s")
        self.assertEqual(label(False, True, "eof", 900), "compact-stream:terminal-error:near-900s")
        self.assertEqual(label(False, False, "eof", 930), "compact-stream:eof:near-900s")
        self.assertEqual(label(True, False, "timeout", 930.01), "compact-stream:idle")

    def test_full_queue_cancels(self):
        up = Fake([b": ping\n\n"] * 10000)
        feed = server._Feed(up)
        try:
            with feed._cond:
                self.assertTrue(feed._cond.wait_for(lambda: feed.blocked, 2))
                self.assertEqual(feed.high_water, server.FEED_CHUNKS)
        finally:
            feed.stop()
        feed._thread.join(2)
        self.assertFalse(feed._thread.is_alive())
        self.assertEqual(up.closed, 1)

    def test_stream_does_not_retain_frames(self):
        sent = []
        stream = server.stream.AnthropicStream(sent.append, model="fixture", message_id="fixture")
        stream.commit()
        stream.ping()
        self.assertTrue(sent)
        self.assertEqual(stream.events, [])

    def test_split_and_eof(self):
        body = b'data: {"type":"event"}\n\n' * 10000 + b'data: {"type":"last"}'
        feed = server._Feed(Fake([body]))
        names = []
        for _ in range(100):
            events, end = feed.take(0.1)
            names.extend(event.type for event in events)
            if end:
                break
        self.assertEqual(names, ["event"] * 10000 + ["last"])


class ProbeTest(unittest.TestCase):
    def test_repeated_removals_and_joint_changes(self):
        probe = server.PrefixProbe()
        probe.LIMIT = 2
        body = dict(model="m", prompt_cache_key="one", input=[], tools=[], tool_choice="auto", parallel_tool_calls=True)
        a = dict(type="reasoning", encrypted_content="private", id="a")
        b = dict(a, id="b")
        outcomes = []
        def removed(item):
            return dict(type="reasoning", action="removed", reason="prefix_mismatch", id=item["id"])
        for item in (a, b):
            probe.observe(body, [item], {}, outcomes.append)
        replay = dict(body, input=[a, b], instructions="changed", tools=[dict(name="changed")])
        losses = dict(input_transformations=[removed(a), removed(b)])
        for _ in range(3):
            probe.observe(replay, [], losses, outcomes.append)
        self.assertEqual(outcomes.count("prefix-probe:instructions"), 6)
        self.assertEqual(outcomes.count("prefix-loss:both-changed"), 6)
        self.assertEqual(outcomes.count("prefix-loss:responses"), 3)
        self.assertEqual(outcomes.count("prefix-loss:first"), 2)
        self.assertEqual(outcomes.count("prefix-loss:repeat"), 4)
        # Unknown origin, unlinked id and missing transformation array must not count as first losses.
        probe.observe(dict(replay, prompt_cache_key="two"), [], losses, outcomes.append)
        probe.observe(body, [], losses, outcomes.append)
        probe.observe(replay, [], {}, outcomes.append)
        self.assertEqual(outcomes.count("prefix-loss:responses"), 5)
        self.assertEqual(outcomes.count("prefix-replay:ordinary"), 4)
        self.assertEqual(outcomes.count("prefix-replay:ordinary:affected"), 4)
        self.assertEqual(outcomes.count("prefix-loss:first"), 2)
        self.assertEqual(outcomes.count("prefix-loss:repeat"), 4)
        for item in (dict(a, id="c"), a):
            probe.observe(body, [item], {}, outcomes.append)
        probe.observe(replay, [], losses, outcomes.append)
        self.assertEqual(outcomes.count("prefix-loss:first"), 3)
        self.assertLessEqual(len(probe._lost), probe.LIMIT)

    def test_controls_isolation_and_eviction(self):
        probe = server.PrefixProbe()
        probe.LIMIT = 1
        body = dict(model="m", prompt_cache_key="one", input=[], tools=[], tool_choice="auto", parallel_tool_calls=True)
        item = dict(type="reasoning", encrypted_content="private", id="r")
        changed = dict(item, id="other")
        outcomes = []
        def observe(inputs, output, response, **options):
            probe.observe(dict(body, input=inputs, **options), output, response, outcomes.append)
        observe([], [item], {})
        observe([item], [], {})  # absent array cannot establish a control
        controls = dict(input_transformations=[])
        observe([item], [], controls)
        observe([item], [], controls, prompt_cache_key="two")
        observe([item], [], controls, model="other")
        observe([changed, item], [], controls)
        observe([], [changed], {})
        observe([item], [], controls)
        replay = "prefix-replay:ordinary"
        self.assertEqual(outcomes, ["prefix-control:stable", replay, "prefix-control:unknown", replay,
                                    "prefix-control:unknown", replay, "prefix-control:unknown",
                                    "prefix-control:reasoning", replay, "prefix-control:unknown", replay])
        self.assertEqual(len(probe._origins), 1)
        self.assertTrue(all(isinstance(d, bytes) and len(d) == 16
                            for key, values in probe._origins.items() for d in (key,) + values))


class PilotTest(unittest.TestCase):
    def setUp(self):
        manifest = dict(tasks=["abc", "xyz"], model="model-a", wrapper="fixture", seed=1, effort="high", guidance=True)
        self.jobs = plan(manifest)
        self.assertEqual(self.jobs, plan(manifest))
        self.assertEqual(len(self.jobs), 18)
        self.runs = []
        for job in self.jobs:
            if job["arm"] == "A":
                event = dict(type="turn.completed", usage=dict(input_tokens=100, cached_input_tokens=50, output_tokens=5))
            else:
                event = dict(v=1, session=job["session"], model=job["model"], message=1, post=0, outcome="2xx",
                             inputTokens=100, cachedTokens=50, outputTokens=5, served="same", effort="high")
            self.runs.append(dict(session=job["session"], model=job["model"], events=[event], passed=True,
                                  reviewed=True, wallMs=10, weeklyPoints=0.5, compactions=0, toolErrors=0))

    def test_every_bridge_message_must_finish(self):
        job = next(j for j in self.jobs if j["arm"] == "B")
        run = next(r for r in self.runs if r["session"] == job["session"])
        ok = run["events"][0]
        retry = dict(ok, outcome="absorbed", inputTokens=None, replay={"text-hit": 2})
        other = dict(ok, message=8)
        for events in ([dict(ok, post=1)], [retry, other], [ok, dict(ok, post=1)],
                       [retry, dict(ok, post=2)], [dict(ok, post=False)], [dict(ok, message=0)],
                       [retry, dict(ok, post=1, replay={"text-hit": 2})]):
            with self.subTest(events=events), self.assertRaises(ValueError):
                measure(job, dict(run, events=events))
        # Different messages can interleave and use nonconsecutive IDs on a shared bridge.
        totals = measure(job, dict(run, events=[retry, other, dict(ok, post=1)]))
        self.assertEqual(totals["accepted"], 1)
        self.assertEqual(totals["unmeasured"], 1)
        self.assertEqual(totals["text-hit"], 2)

    def test_bridge_evidence_checked_before_skipping_unmeasured_attempts(self):
        from codexbridge import reqrecord

        job = next(j for j in self.jobs if j["arm"] == "B")
        run = next(r for r in self.runs if r["session"] == job["session"])
        def event(post, outcome):
            answer = reqrecord.Answer(1, post, job["model"], 0, 0)
            answer.effort = job["effort"]
            if post:
                answer.measure(dict(model=job["model"], usage=dict(input=100, cached=50, output=5)))
            return reqrecord.row(answer, session=job["session"], subagent=False, route="backend",
                                 outcome=outcome, replay=None if post else {"call-hit": 1})
        retry, final = event(0, reqrecord.ABSORBED), event(1, "2xx")
        for patch in (dict(served="other"), dict(served="unknown"), dict(v=True), dict(v=1.0),
                      dict(cachedTokens=-1), dict(outputTokens=False), dict(replay={"call-hits": 1})):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                measure(job, dict(run, events=[dict(retry, **patch), final]))
        with self.assertRaisesRegex(ValueError, "outcome"):
            measure(job, dict(run, events=[dict(retry, outcome="unrecognized")]))
        totals = measure(job, dict(run, events=[retry, final]))
        self.assertEqual(totals["accepted"], 1)
        self.assertEqual(totals["unmeasured"], 1)
        self.assertEqual(totals["unverified"], 1)
        self.assertEqual(totals["measured"], 1)
        self.assertEqual(totals["call-hit"], 1)

    def test_pairs(self):
        result = report(self.jobs, reversed(self.runs))
        for arm in ("A", "B", "guided"):
            self.assertEqual(result[arm]["accepted"], 6)
            self.assertEqual(result[arm]["cacheShare"], 0.5)
            self.assertEqual(result[arm]["weeklyPointsPerAccepted"], 0.5)
        guided = next(j for j in self.jobs if j["arm"] == "guided")
        self.assertIn("--append-system-prompt", guided["argv"])

    def test_refusals(self):
        with self.assertRaises(ValueError):
            report(self.jobs, self.runs[:-1])
        with self.assertRaises(ValueError):
            report(self.jobs, self.runs + self.runs[:1])
        run = next(r for r in self.runs if "served" in r["events"][0])
        row = run["events"][0]
        run["events"].append(row)
        with self.assertRaises(ValueError):
            report(self.jobs, self.runs)
        run["events"].pop()
        row["served"] = "other"
        with self.assertRaises(ValueError):
            report(self.jobs, self.runs)
        row.update(served="same", outcome="continuation-cap")
        arm = next(j["arm"] for j in self.jobs if j["session"] == run["session"])
        self.assertEqual(report(self.jobs, self.runs)[arm]["losses"], 1)


if __name__ == "__main__":
    unittest.main()
