# SEC EDGAR Form D Startup Funding Leads (No-Fund Filter + Delta)

Pull freshly funded US operating startups directly from official **SEC EDGAR Form D** filings—automatically stripping out the ~65% pooled investment funds, SPVs, and real-estate syndications **before** you pay per lead.

## Key Features
- **Operating-Startup-Only Filter:** Excludes `Pooled Investment Fund`, `Investment Fund`, `3(c)(1)`/`3(c)(7)` exemptions, `Real Estate`, and `D/A` amendments server-side before charging `lead-result`.
- **Raise Amounts & Executive Contacts:** Parses `totalOfferingAmount`, `totalAmountSold`, headquarters address, phone, and `relatedPersonsList` executives directly from SEC `primary_doc.xml`.
- **Delta Mode (`onlyNewFilings`):** Tracks seen SEC accession numbers in a named Key-Value Store for daily Clay / Slack / CRM workflows.
- **Zero Proxies, 256 MB RAM, MCP-Ready:** Pure HTTP against official SEC EDGAR endpoints with built-in fair-access rate limiting.

## Recommended Pay-Per-Event (PPE) Pricing
- Primary event `lead-result`: **$0.004 / lead** ($4.00 per 1,000 filtered operating-company leads)
