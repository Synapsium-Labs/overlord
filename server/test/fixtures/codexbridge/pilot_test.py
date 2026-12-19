"""Offline checks for the pilot report and the bridge's bounded reader."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
sys.path[:0] = [str(ROOT / "deploy"), str(ROOT / "ccd")]
from codexbridge import server
from gpt_pilot import plan, report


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
