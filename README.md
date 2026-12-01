# SEC EDGAR Form D Startup Leads

Build a list of US private-offering filings for company research, deal sourcing, or RevOps. The Actor queries SEC EDGAR Form D, retrieves the filing XML, and can exclude filings marked as pooled funds, real estate, or amendments before emitting a lead.

[Open in Apify Store](https://apify.com/gytlabs/sec-form-d-startup-leads)

## Quick start: complete input JSON

Paste this object into the Actor's **Input → JSON** view. This is a capped example, not the full default run size.

```json
{
  "lookbackDays": 7,
  "excludePooledFunds": true,
  "excludeRealEstate": true,
  "excludeAmendments": true,
  "minOfferingUsd": 0,
  "stateCodes": [],
  "onlyNewFilings": false,
  "stateStoreName": "sec-form-d-leads-state",
  "userAgent": "Example Research research@example.com",
  "maxItems": 3
}
```

Replace the example User-Agent with your organization name and working contact email before use. Leave `stateCodes` empty for no state filter or supply two-letter codes such as `CA` or `NY`. A positive `minOfferingUsd` is a filter on the reported offering amount, not the amount sold.

## Real output JSON

This real record is from a successful run on December 1, 2026. The excerpt contains all required fields; personal names, phone, and street address are omitted here.

```json
{
  "accessionNumber": "0002167519-26-000001",
  "cik": "0002167519",
  "companyName": "Forca Foods LLC",
  "formType": "D",
  "filingDate": "2026-12-01",
  "industryGroup": "Manufacturing",
  "totalOfferingUsd": 61648,
  "totalSoldUsd": 34173,
  "city": "HAYWARD",
  "state": "CA",
  "filingUrl": "https://www.sec.gov/Archives/edgar/data/2167519/000216751926000001/primary_doc.xml",
  "isNew": true
}
```

## Connect to Clay

1. In Apify, open this Actor, paste the input above, and run it once. Keep a low result limit and set a spending limit in Run options if needed. You can reuse an existing successful run instead of starting another one.
2. In Clay, connect Apify under **Settings → Connections**. Keep the Apify API token in the connection, not in a table cell or URL.
3. Add an Apify source to the workbook and select **Import data from Apify Actor**. Choose `gytlabs/sec-form-d-startup-leads` and the successful run. Use one import for the dataset rather than launching the same Actor once per row.
4. Map `companyName`, `filingDate`, `industryGroup`, `totalOfferingUsd`, `totalSoldUsd`, and `filingUrl`. Deduplicate by `accessionNumber` for a filing, or `cik` to group filings by issuer.

See [Clay's Apify integration guide](https://university.clay.com/docs/apify-integration-overview).

## Connect to n8n

1. Add the Apify node and select your Apify credential. Add a Manual Trigger for initial setup; add a Schedule Trigger only when you want recurring runs.
2. Choose **Run an Actor and get dataset**, select `gytlabs/sec-form-d-startup-leads`, and provide the input JSON above. Keep the initial output limit low.
3. Pass the returned rows to **Edit Fields**, your CRM, or a spreadsheet. Upsert using `accessionNumber` for a filing, or `cik` to group filings by issuer; handle an empty dataset without creating blank records.
4. For long runs, use an asynchronous Actor run, then fetch its dataset once the run has succeeded. Avoid enabling retry on an ambiguous start request unless your workflow can prevent a duplicate run.

See [Apify's n8n integration guide](https://docs.apify.com/integrations/n8n).

## Use with Apify MCP

Connect an MCP-compatible client to the [Apify MCP server](https://docs.apify.com/mcp). Select or search for `gytlabs/sec-form-d-startup-leads`; a discovery prompt is: “Find an SEC EDGAR Form D Actor for private offering filings and issuer filtering.” Review the selected Actor, its input, and its spending limit before running it. Discovering a tool does not run it.

## FAQ

- **Does a Form D mean funding closed?** No. `totalOfferingUsd` is the reported offering size; `totalSoldUsd` is what the filer reported sold as of the filing. Neither is proof of the final amount raised. Review the linked filing.
- **Are all funds and SPVs removed?** No. Filtering uses the filing's reported industry and exemption markers. An SPV with no matching marker can still pass. The results are not a verified startup list.
- **Why is an amount missing?** Indefinite or unavailable optional amounts are omitted. A reported numeric zero is retained. A positive minimum offering amount can exclude records with no numeric offering amount.
- **How do I avoid repeat filings?** Enable `onlyNewFilings` and keep a stable `stateStoreName`. It deduplicates by accession number, not issuer. Use CIK for issuer-level grouping. If SEC returns HTTP 403 or 429, check the User-Agent or wait and reduce request frequency; don't retry in a tight loop.
- **How is it billed?** See the live **Pricing** panel on the Actor's Store page for the current per-result fee and any startup charge. `maxItems` caps output rows, not the entire run cost. Use the platform spending limit to cap charges.

## Local tests

Run `npm test` in the repository. Unit tests do not start an Apify cloud run.
