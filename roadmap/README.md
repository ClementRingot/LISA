# LISA Roadmap

Design docs for LISA's larger structural changes. The first two tracks have **shipped** — their
docs are kept as a record. The third is a proposal.

| Track | Doc | Status / in one line |
|-------|-----|----------------------|
| **Distribute LISA as an ARC-1 extension** | [`arc1-extension.md`](./arc1-extension.md) | ✅ **Shipped in v0.7.0** — `packages/arc1-extension` packages LISA's 3 tools as in-process `Custom_*` tools loaded by an ARC-1 instance. |
| **Share the auth layer (standalone)** | [`shared-auth-module.md`](./shared-auth-module.md) | ✅ **Shipped in v0.4.0** — LISA's in-tree XSUAA/BTP auth was replaced by a dependency on the published [`@arc-mcp/xsuaa-auth`](https://www.npmjs.com/package/@arc-mcp/xsuaa-auth) package. |
| **Per-user SAP identity without SAP BAIP** | [`local-sso-saml-bearer.md`](./local-sso-saml-bearer.md) | 📝 **Proposed** — ARC-1 v1.11.0's experimental local SAML bearer issuer: verify and document it for the extension; for the standalone server, wait until the issuer is in a shared package. |

> The first two tracks are **independent**. The extension track is an *additional distribution mode*;
> the standalone LISA server stays maintained in parallel and is **not** replaced by it. The
> auth-sharing track applies to that standalone server regardless of whether the extension is
> ever built.
