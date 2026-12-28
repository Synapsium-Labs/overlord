```promise-delta
item: none
cause: starting
summary: Record the existing validation of custom provider endpoints.

capability: provider-endpoints
title: Provider endpoints
id prefix: ENDPT
workspaces: shared
purpose: Validate a supplied provider base URL before a caller uses it.
out of scope:
 - Provider selection and network calls.
manual: none - The shared validator has no user interface.
### Requirements to add
- TBD-validate-endpoint - Validate a supplied provider URL
  Body: The validator SHALL return the normalized URL for HTTPS and for HTTP
  on localhost, 127.0.0.1 or [::1] after parsing. It SHALL refuse unparseable
  inputs, nonempty credentials, query or fragment delimiters and other transports.
  code: `shared/base-url.mjs#BASE_URL_OK`
  Scenario: TBD-normalize - Normalize an HTTPS host
    - WHEN the input is HTTPS://Orchard-API/V1
    - THEN the result is https://orchard-api/V1
  Scenario: TBD-local - Allow an IPv6 loopback proxy
    - WHEN the input is http://[::1]:8642/v1
    - THEN the result is http://[::1]:8642/v1
  Scenario: TBD-insecure - Reject plain HTTP outside the allowlist
    - WHEN the input is http://127.0.0.2/v1
    - THEN the refusal is base-url-insecure
  Scenario: TBD-credentials - Report credentials before insecure transport
    - WHEN the input is http://user:pass@orchard-api/v1
    - THEN the refusal is base-url-credentials
  Scenario: TBD-query - Reject an empty query
    - WHEN the input is https://orchard-api/v1?
    - THEN the refusal is base-url-query
  Scenario: TBD-fragment - Reject an empty fragment
    - WHEN the input is https://orchard-api/v1#
    - THEN the refusal is base-url-fragment
  Scenario: TBD-invalid - Reject a missing scheme
    - WHEN the input is orchard-api
    - THEN the refusal is base-url-unparseable
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The validator is internal and this baseline changes no user workflow.
```
