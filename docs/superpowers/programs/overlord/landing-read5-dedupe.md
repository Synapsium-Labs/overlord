# Read 5 judges the newest run of each required name

The landing verdict's read 5 (`ccd/coordinator-skill/references/wave-lifecycle-5b-landing.md`, the `checks()` function
under "Read 5, judged name by name") listed `commits/<sha>/check-runs` with no filter and read a required name red when
any listed run of it concluded other than success, neutral or skipped. GitHub's unfiltered answer is the latest run per
check suite, not per name. A head with several suites of one workflow (a push, a close and reopen, a rerun into a new
suite) therefore listed every older suite's red beside a green newest run, and the verdict read `RED` while
`gh pr checks --required` exited 0 (measured on #4722 at c0fed209 and #4809 at d00147ac).

The plan ledger must carry the two deviations below. Two numbers were issued to this wave for them; they are given in
the wave-done mail and not here, because no plan defines them yet, and a tracked mention above the ledger's high-water
would raise the allocator's floor before the definition exists.

## Deviations found

- `read-5-newest-run-per-suite`. D-7546's sentence, that the unfiltered check-runs list "answers only the
  newest run of each name", is wrong: it answers the newest run of each name in each check suite. Read 5 now keeps, of
  the runs of a required name (and App, where the rule names one), only the newest, and judges that one. The paragraph
  **The latest attempt decides** says so and says why the list alone was not enough; the `filter=all` report line is
  unchanged. The new-head route's "judged as read 5 judges it" sentence now says it judges the newest run of the name
  only, so both texts keep one meaning.
- `admin-merge-door-any-red`. The rule is defined a second time, in `ccd/ccd`'s admin-merge door:
  `_AM_JUDGE_JQ` over `commits/<sha>/check-runs?filter=latest` (which is GitHub's default, the same per-suite answer)
  reads a name red when any listed run of it is red, so the door has the same defect. This wave leaves it alone, as the
  brief asked: no third copy was added, and changing `ccd/ccd` is outside this wave's claims. Filed as a follow-up
  ticket in the `follow-ups` epic (`admin-merge-door-newest-run`).

## Departures, by slug

- `queued-ranks-newest`. The ranking key is `[.started_at == null, .started_at // "", .id // 0]`, taken with
  `max_by`. A run with no `started_at` (queued) sorts above every started run because `true` sorts above `false`, so a
  queued rerun is the newest run and reads pending, never passing. Among runs that have started, the ISO-8601
  `started_at` strings sort by time, and an equal `started_at` falls to the higher `id`. Two queued runs fall to the
  higher `id` as well. A run with no `id` ranks as id 0; GitHub always sends one.
- `cr-projection-carries-rank-fields`. The `cr` projection now carries `id` and `started_at` beside `name`, `status`,
  `conclusion` and `app`. Commit statuses are unchanged.
- `d7495-case-replaced`. The verdict suite's old case "a required name that failed and then passed on the same head is
  still red (D-7495)" carried no start times or ids, so after the fix its outcome would depend on list order. It is
  removed; the first newest-run case (older red, newer green, passing) states the rule that replaced it.
- `fence-control-repinned`. `coordinator-skill.test.ts`'s fence control pinned the 5b verdict fence at 256 lines and
  its SHA-256. The fence now has 259 lines: two comment lines above `checks()` and the newest-run line of `runs()`. The
  control pins the new count and hash, with a comment naming this amendment.
- `prose-rewrapped`. Two of the new-head route's lines grew past the 80 columns the 5d width pin allows and were
  re-wrapped; no words changed apart from the "judged as read 5 judges it" sentence.
- `two-cases-green-on-main`. The brief asked for cases that go red on `main`. Three of the five do: older red under
  newer green, a queued run over an older red, and the same-second tie. The other two, older green under newer red and
  a queued run over an older green, cannot be red on `main`, whose any-red rule already reads them right; they are kept
  because they are what kills the reversed-order mutant. The queued-over-red case was added beside the brief's
  queued-over-green case so that the queued rule has a case red on `main`.
- `merge-queue-clause-unchanged`. The new-head route's other condition, that a passing read on `main`'s tip counts only
  when at least one check run of that name concluded success in a merge-queue run, is a test of which suite ran, not of
  which run is newest, so it was left as it is.
- `newest-run-not-attributed`. The paragraph **The latest attempt decides** called the newest-run key "GitHub's own
  merge rule". D-7546 names no key, GitHub documents its own `filter=latest` as ordering by `completed_at`, and the merge
  gate's key is unmeasured, so the sentence now says "its newest run" and attributes nothing to GitHub. The sentence is
  outside the verdict fence, so the fence control did not move; the 5d pin now also refuses the old wording.

## Known limits

- `new-head-refresh-green`. The new-head route judges a name on a `main` sha by the newest run of that name. A scheduled
  refresh run reports the required summary names green on `main`'s head without running a test leg, so on a commit that
  was `main`'s tip at a refresh, a later refresh green can outrank an earlier red full run. That fails closed: the
  route's other condition (a passing read on `main`'s tip counts only from a merge-queue run) still holds, a masked red
  leaves the stop standing for the operator, and the merge queue re-runs the whole suite before any merge. No change
  in this wave.

## Mutants

The first four were run by hand against the five newest-run cases in `server/test/coordinator-landing-verdict.test.ts`
(the mutation runner takes Python modules only), with the line restored after each run. The review's round added six
cases (two where `started_at` and `id` disagree, two listing the newest run last, two with another App's newer run
beside a pinned name) and the five mutants below them, each applied to a copy of the tree under the session's temp root
and run against the whole file (772 cases); every one failed exactly the two cases named and passed the other 770.

| Mutant | Change | Killed by |
|---|---|---|
| M1, no dedupe | `runs()` keeps every run of the name again | older red under newer green; queued over older red; the same-second tie |
| M2, flipped order | `max_by` becomes `min_by` | all five |
| M3, no tie-break | the key drops `.id // 0` | the same-second tie (each fixture lists the kept run first, and `max_by` keeps the last of equal keys) |
| M4, queued ranks oldest | the key drops `.started_at == null` | queued over older green; queued over older red |
| O2, id only | `max_by(.id // 0)` | the two cases where the lower id started later |
| O3, id before time | the key is `[.started_at == null, .id // 0]` | the two cases where the lower id started later |
| O10, id ranks above time | the key is `[.started_at == null, .id // 0, .started_at // ""]` | the two cases where the lower id started later |
| O7b, first listed | `.[0:1]` in place of the `max_by` | the newer red listed last; the queued run listed last |
| O6, filter after dedupe | the newest run is chosen over every App's runs of the name, then the App filter | the two cases with another App's newer run beside a pinned name |

## Tests run

Through `ccrc test`, vitest `--maxWorkers=2` from `server/`: `coordinator-landing-verdict.test.ts` and
`coordinator-skill.test.ts` (1061 passed), then the guards named in the brief, listed in the wave-done mail. The review
round's runs are listed in its own wave-done mail.
