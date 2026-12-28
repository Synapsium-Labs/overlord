# Interrupted text handoffs

**Plan** · 2026-12-21 · [Spec](../specs/2026-12-21-resumed-handoff-design.md) · [#5390](https://github.com/Synapsium-Labs/overlord/issues/5390)

## Slices

```horkos-slices
slice: resume-summary
  scenarios: TBD-resume, TBD-notice, TBD-guard
```

## 1. Recognise the resumed summary

- [ ] After spec merge, add failing inbound regression tests with a synthetic template digest substituted in the harness. Cover both trailer states, altered and quoted prompts, unmatched calls, invalid additions, unrelated system text and unchanged ordinary paths. Pin only this delta.
- [ ] After tests merge, validate the source and translated text in ccd/codexbridge/inbound.py. Pin the observed full template and notice without retaining client text. Sync the Promise from refreshed main. Run all bridge tests and four isolated client trials.
- [ ] Preflight each head and check live gates. Verify signed delivery on idle hosts. Measure guidance, duration, summary length and successful continuation separately. Revert by PR if unrelated prompts change.
