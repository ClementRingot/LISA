# ABAP service setup

The MCP server cannot translate anything on its own — it forwards requests to an ABAP HTTP handler that uses the **XCO i18n** APIs. This page covers importing that handler and exposing it as an ABAP **HTTP service**.

> **Not SICF.** This handler uses the ABAP **HTTP Service framework** (`IF_HTTP_SERVICE_EXTENSION`). As of SAP S/4HANA 2022 such services are created/edited in **ADT** and enabled in transaction **`UCON_HTTP_SERVICES`** — no ICF/SICF node is created. The old "create a node in SICF" procedure does **not** apply on 2022+.

> The ABAP sources live in [`abap/`](../abap). See [`abap/README.md`](../abap/README.md) for a condensed version of these steps.

## Prerequisites

- **XCO i18n APIs** available — S/4HANA 2022+ / ABAP Platform 2022+ / ABAP Cloud. Older releases do not have the `XCO_CP_I18N` generation APIs this handler relies on.
- The **`IF_HTTP_SERVICE_EXTENSION`** programming model (ABAP Platform 1809 / 7.53+).
- Developer authorization (create class/interface and an HTTP service). On **SAP ERP / SAP Cloud ERP Private** you also need rights to enable the service in transaction **`UCON_HTTP_SERVICES`**; on **ABAP Environment / SAP Cloud ERP Public** no separate enablement step is required — the endpoint is activated automatically when the HTTP Service object is activated (see [Create and enable the HTTP service](#create-and-enable-the-http-service)).
- A target package (any Z/local package works).

## Pick the class for your platform

The handler ships in **three platform variants**, one per folder, and you import exactly **one**. Each class is **fully self-contained** — the JSON/parameter helpers are inlined — so there is no shared interface or utility class to import alongside it.

| Folder | Object | Use when |
|--------|--------|----------|
| `abap/ABAP_PLATFORM_2022/` | `ZCL_I18N_SERVICE` | **SAP ERP / SAP Cloud ERP Private** on **ABAP Platform 2022 (7.57)** — original XCO i18n surface. |
| `abap/ABAP_PLATFORM_2025/` | `ZCL_I18N_SERVICE` | **SAP ERP / SAP Cloud ERP Private** on **ABAP Platform 2025** (newer releases) — newer XCO i18n surface (positional entity texts, Fiori launchpad targets). |
| `abap/CLOUD/` | `ZCL_I18N_SERVICE` | **SAP BAIP, ABAP Environment / SAP Cloud ERP Public** (Steampunk) — Cloud-API-compliant variant. |

All three are named **`ZCL_I18N_SERVICE`** — they are separated **by folder**, not by class name — and all implement `IF_HTTP_SERVICE_EXTENSION`, route on the URL path, and expose the **same wire contract** (see [How routing works](#how-routing-works)). They differ only in the XCO i18n API surface available on each release: the public-cloud variant restricts itself to **released / Cloud-development-compliant** APIs (e.g. `I_Language` instead of unreleased DDIC reads), and the two on-premise variants track the XCO i18n surface of their ABAP Platform release. On the wrong stack a variant simply won't activate — so just paste the one that matches.

> The rest of this page uses **`ZCL_I18N_SERVICE`** throughout. The only thing that changes between platforms is **which folder you import the class from** (`abap/ABAP_PLATFORM_2022/`, `abap/ABAP_PLATFORM_2025/`, or `abap/CLOUD/`) — the class name and the steps are identical.

### abapGit (recommended)

The files use abapGit source-format names (`*.clas.abap`). Link a package to a repo containing your platform folder (`abap/ABAP_PLATFORM_2022/`, `abap/ABAP_PLATFORM_2025/`, or `abap/CLOUD/`) and pull, or use "import file" — just the one class for your stack.

### Manual (ADT)

Create the handler class **via the HTTP service wizard** (next section), then paste the source from the three files in your platform folder (`*.clas.abap` plus the two local-types includes) into it → activate. That's it — nothing else to import.

Assign it to a transportable package if you intend to move it to QA/Prod.

> **Why create the handler class through the HTTP service wizard?** For HTTP services the handler class is owned by the service object: the wizard generates it if missing, and renaming/creating it outside the wizard is not supported (it produces an invalid handler). So let the HTTP service wizard create the class and only then paste in the implementation.

## Create and enable the HTTP service

All HTTP services live under `/sap/bc/http`. The MCP server defaults to `/sap/bc/http/sap/zi18n_service` — note the actual URL your service gets and set `SAP_I18N_SERVICE_PATH` to match.

### a) Create the HTTP service object (ADT)

1. In ADT, right-click your user (or the **Connectivity** node) → **New ▸ Other ABAP Repository Object**.
2. Type `http` in the filter, select **HTTP service**, **Next**.
3. Choose a **Package**, **Name** and **Description** → **Finish**. A new node appears under **`<User> ▸ Connectivity ▸ HTTP services`**.
4. In the HTTP service editor, click the **Handler class** link and set/confirm it as **`ZCL_I18N_SERVICE`** (the wizard generates the class if it doesn't exist — then paste in the implementation from your platform folder, e.g. `abap/ABAP_PLATFORM_2025/`).
5. Optionally use **Maintain Authorization Default Values** to create authorization defaults.
6. Note the **service URL** shown in the editor and set the MCP's `SAP_I18N_SERVICE_PATH` (env / `.env`, or the `mta.yaml` property on SAP BAIP) to exactly that path.

> If you imported the HTTP service and its artifacts from GitHub (abapGit), click **Publish Locally** in the editor so it becomes callable without an HTTP 403.

### b) Enable it (security gate — disabled by default)

HTTP services are **disabled by default**; calling one returns **HTTP 403** until enabled.

- **SAP ERP / SAP Cloud ERP Private, S/4HANA 2022+:** transaction **`UCON_HTTP_SERVICES`** → search for your service → mark it → **Enable** (multi-select supported). No ICF/SICF node is involved. See SAP note **3211278**.
- **SAP ERP / SAP Cloud ERP Private, before S/4HANA 2022:** the framework creates a matching SICF node — open **SICF**, find it by the service's URL path, right-click ▸ **Activate**.
- **ABAP Cloud (ABAP environment):** **no separate enablement step.** Activating the HTTP Service object activates its endpoint in the background automatically — the service is immediately active and callable in the system. No `UCON_HTTP_SERVICES`, and **no communication scenario/arrangement** is needed to expose it.

The handler then determines the **action** from the last path segment (e.g. `…/zi18n_service/list_languages`), so it must sit at the fixed path you configured.

## How routing works

```
POST  …/zi18n_service/list_languages        ← action = "list_languages"
POST  …/zi18n_service/list_texts             ← action = "list_texts"
POST  …/zi18n_service/set_translation        ← action = "set_translation"
POST  …/zi18n_service/capabilities           ← action = "capabilities"
```

- The action is the **last URL path segment**, lowercase. `?action=…` query parameters are **ignored**.
- All parameters travel in the **JSON request body**.
- `sap-client` stays a query parameter (consumed by the framework, not the handler).
- Unknown actions return `{ "success": false, "error": { "code": "UNKNOWN_ACTION", … } }` with HTTP 400.

## Verify

```bash
curl -u USER:PASS -H 'Content-Type: application/json' \
  -X POST 'https://<host>/sap/bc/http/sap/zi18n_service/list_languages?sap-client=100' \
  -d '{}'
```

Expect:

```json
{ "success": true, "data": { "languages": [ { "sap_code": "E", "iso_code": "EN", "name": "English" }, … ] } }
```

A **403** means the HTTP service exists but is not enabled — enable it in `UCON_HTTP_SERVICES` (or **Publish Locally** after an abapGit import). A **404** / HTML page means the path is wrong or the service isn't published. A **401** means the credentials were rejected.

## Troubleshooting

| Symptom | Likely cause |
|---------|--------------|
| HTTP 403 | HTTP service not enabled in `UCON_HTTP_SERVICES` (2022+), or not yet **Published Locally** after a GitHub import. |
| HTML login page / 404 | Wrong path, or (pre-2022) the SICF node isn't activated. |
| 401 Unauthorized | Supplied credentials rejected / logon procedure mismatch. |
| `UNKNOWN_ACTION` | Path segment misspelled, or a trailing slash dropped the action. |
| `I18N_GET_ERROR` / `I18N_SET_ERROR` | XCO i18n call failed — object doesn't exist, language not installed, or no translation authorization for the user. |
| Class won't activate (e.g. unreleased API / DDIC read not allowed) | Wrong variant for the stack — import `ZCL_I18N_SERVICE` from `abap/CLOUD/` on ABAP Environment / SAP Cloud ERP Public, from `abap/ABAP_PLATFORM_2022|2025/` SAP ERP / SAP Cloud ERP Private. |
| Invalid handler class | The handler class was created/renamed outside the HTTP service wizard — recreate it through the wizard. |
