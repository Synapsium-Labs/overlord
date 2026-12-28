---
format: promise-requirement@0.1.0
id: ENDPT-1
capability: provider-endpoints
status: live
---
### Requirement: ENDPT-1 - Validate a supplied provider URL

The validator SHALL return the normalized URL for HTTPS and for HTTP on localhost, 127.0.0.1 or [::1] after parsing. It SHALL refuse unparseable inputs, nonempty credentials, query or fragment delimiters and other transports.

code: `shared/base-url.mjs#BASE_URL_OK`

#### Scenario: OVD-S7 - Normalize an HTTPS host
- WHEN the input is HTTPS://Orchard-API/V1
- THEN the result is https://orchard-api/V1

#### Scenario: OVD-S8 - Allow an IPv6 loopback proxy
- WHEN the input is http://[::1]:8642/v1
- THEN the result is http://[::1]:8642/v1

#### Scenario: OVD-S9 - Reject plain HTTP outside the allowlist
- WHEN the input is http://127.0.0.2/v1
- THEN the refusal is base-url-insecure

#### Scenario: OVD-S10 - Report credentials before insecure transport
- WHEN the input is http://user:pass@orchard-api/v1
- THEN the refusal is base-url-credentials

#### Scenario: OVD-S11 - Reject an empty query
- WHEN the input is https://orchard-api/v1?
- THEN the refusal is base-url-query

#### Scenario: OVD-S12 - Reject an empty fragment
- WHEN the input is https://orchard-api/v1#
- THEN the refusal is base-url-fragment

#### Scenario: OVD-S13 - Reject a missing scheme
- WHEN the input is orchard-api
- THEN the refusal is base-url-unparseable
