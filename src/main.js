import { Actor, log } from 'apify';
import { buildEftsSearchUrl, buildPrimaryDocUrl, parseFormDXml, isOperatingStartupLead } from './edgar.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

await Actor.init();

let isAborting = false;
Actor.on('aborting', async () => {
    log.warning('Actor aborting gracefully; stopping SEC EDGAR fetches.');
    isAborting = true;
});

try {
    const input = (await Actor.getInput()) ?? {};
    const {
        lookbackDays = 7,
        excludePooledFunds = true,
        excludeRealEstate = true,
        excludeAmendments = true,
        minOfferingUsd = 0,
        stateCodes = [],
        onlyNewFilings = false,
        stateStoreName = 'sec-form-d-leads-state',
        userAgent = 'gytlabs-sec-formd-leads contact@gytlabs.dev',
        maxItems = 25,
    } = input;

    const end = new Date();
    const start = new Date(end.getTime() - (lookbackDays - 1) * 86400 * 1000);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);

    let stateStore = null;
    let seenAccessions = new Set();
    if (onlyNewFilings) {
        stateStore = await Actor.openKeyValueStore(stateStoreName);
        const saved = await stateStore.getValue('SEEN_ACCESSIONS');
        if (Array.isArray(saved)) {
            seenAccessions = new Set(saved);
        }
    }

    let from = 0;
    let pushedCount = 0;
    let chargeLimitReached = false;
    const maxPages = 10;

    for (let page = 0; page < maxPages; page++) {
        if (isAborting || chargeLimitReached || pushedCount >= maxItems) break;

        const searchUrl = buildEftsSearchUrl({ startDate, endDate, stateCodes, from });
        log.info(`Querying SEC EFTS Form D index (offset=${from})`, { searchUrl });

        const searchRes = await fetch(searchUrl, {
            headers: {
                'Accept': 'application/json',
                'User-Agent': userAgent,
            },
        });

        if (!searchRes.ok) {
            throw new Error(`SEC EFTS search returned HTTP ${searchRes.status}`);
        }

        const searchJson = await searchRes.json();
        const hits = Array.isArray(searchJson?.hits?.hits) ? searchJson.hits.hits : [];
        if (hits.length === 0) break;

        for (const hit of hits) {
            if (isAborting || chargeLimitReached || pushedCount >= maxItems) break;

            const [accessionNumber, filename = 'primary_doc.xml'] = String(hit._id || '').split(':');
            if (!accessionNumber) continue;
            if (onlyNewFilings && seenAccessions.has(accessionNumber)) continue;

            const src = hit._source || {};
            const formType = String(src.form || 'D');
            if (excludeAmendments && formType.toUpperCase() === 'D/A') continue;

            const cik = Array.isArray(src.ciks) && src.ciks[0] ? src.ciks[0] : '';
            if (!cik) continue;

            const xmlUrl = buildPrimaryDocUrl(cik, accessionNumber, filename);
            await sleep(220); // Stay well under SEC's 10 req/sec fair-access ceiling

            const xmlRes = await fetch(xmlUrl, {
                headers: {
                    'Accept': 'application/xml, text/xml',
                    'User-Agent': userAgent,
                },
            });

            if (!xmlRes.ok) {
                log.warning(`Skipping ${accessionNumber}: HTTP ${xmlRes.status}`);
                continue;
            }

            const xmlText = await xmlRes.text();
            const parsed = parseFormDXml(xmlText, {
                accessionNumber,
                cik,
                companyName: Array.isArray(src.display_names) ? src.display_names[0] : '',
                formType,
                filingDate: src.file_date || '',
                filingUrl: xmlUrl,
            });

            if (!isOperatingStartupLead(parsed, { excludePooledFunds, excludeRealEstate, excludeAmendments, minOfferingUsd })) {
                continue;
            }

            const isNew = !seenAccessions.has(accessionNumber);
            const { isAmendment, has3cExemption, ...publicLead } = parsed;
            // Indefinite or unavailable amounts are optional, but must be numeric when present.
            if (publicLead.totalOfferingUsd === null) delete publicLead.totalOfferingUsd;
            if (publicLead.totalSoldUsd === null) delete publicLead.totalSoldUsd;

            const chargeResult = await Actor.pushData({ ...publicLead, isNew }, 'lead-result');
            if (chargeResult?.chargedCount === 0
                || (chargeResult?.eventChargeLimitReached && !(chargeResult.chargedCount > 0))) {
                log.info('No lead accepted by the charged write; stopping without updating its delta state.');
                chargeLimitReached = true;
                break;
            }

            // A positive count can also reach the limit; keep that last successful write.
            seenAccessions.add(accessionNumber);
            pushedCount += 1;

            if (chargeResult?.eventChargeLimitReached) {
                log.info('User maxTotalChargeUsd reached; stopping cleanly.');
                chargeLimitReached = true;
                break;
            }
        }

        from += hits.length;
        await sleep(220);
    }

    if (onlyNewFilings && stateStore) {
        await stateStore.setValue('SEEN_ACCESSIONS', Array.from(seenAccessions).slice(-50000));
    }

    log.info('SEC Form D run completed.', { pushedCount, chargeLimitReached });
} catch (err) {
    log.error('SEC Form D Actor failed', { message: err.message });
    throw err;
} finally {
    await Actor.exit();
}
