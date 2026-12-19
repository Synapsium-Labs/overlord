# Provider endpoint validation

Overlord accepts custom provider endpoints. A user can paste a URL with a
credential or choose a local proxy. The endpoint check gives the caller
either a normalized URL or a specific refusal. This starting Promise records
the existing decision in [the shared validator](../../../shared/base-url.mjs).

The check trims the input and parses it as a URL. It checks credentials
before transport, so the user learns about a pasted secret even if the same
URL also uses plain HTTP. A bare query or fragment delimiter counts even
when the parsed component is empty. The HTTP exception uses the parsed
hostname. In particular, 127.0.0.2 falls outside the three accepted names.

This scope ends at the return value. Provider selection, whether a URL is
required, network reachability and storage are separate decisions. The
[case table](../../../server/test/fixtures/baseUrlCases.ts) supplies the
examples for the [test suite](../../../server/test/base-url.test.ts).

## Promise

```promise-delta
item: none
cause: starting
per-slice
capabilities: provider-endpoints

capability: provider-endpoints
title: Provider endpoints
id prefix: ENDPT
workspaces: shared
purpose: Validate a supplied provider base URL before a caller uses it.
out of scope:
 - Provider selection and network calls.
manual: none - The shared validator has no user interface.
```

## Acceptance examples

| Scenario | Input | Expected outcome |
| --- | --- | --- |
| TBD-normalize | `HTTPS://Orchard-API/V1` | the result is https://orchard-api/V1 |
| TBD-local | `http://[::1]:8642/v1` | the result is http://[::1]:8642/v1 |
| TBD-insecure | `http://127.0.0.2/v1` | the refusal is base-url-insecure |
| TBD-credentials | `http://user:pass@orchard-api/v1` | the refusal is base-url-credentials |
| TBD-query | `https://orchard-api/v1?` | the refusal is base-url-query |
| TBD-fragment | `https://orchard-api/v1#` | the refusal is base-url-fragment |
| TBD-invalid | `orchard-api` | the refusal is base-url-unparseable |
