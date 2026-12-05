---
"@lisa-mcp/server": patch
---

`SAP_API_KEYS` now fails closed. A malformed entry (a bare key, an empty or unknown profile) used to be dropped silently; if every entry was malformed and no OIDC or XSUAA was configured, the server started with no authentication. It now refuses to start and names the bad entry by position, never by its text. The profile is read after the last colon, so keys may contain colons.
