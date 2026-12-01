/**
 * Pure HTTP/XML utilities for SEC EDGAR EFTS search-index and Form D (X0708) primary_doc.xml.
 * Zero external XML dependencies required.
 */

export function buildEftsSearchUrl({ startDate, endDate, stateCodes = [], from = 0 }) {
    const params = new URLSearchParams({
        forms: 'D',
        dateRange: 'custom',
        startdt: startDate,
        enddt: endDate,
        from: String(from),
    });
    if (Array.isArray(stateCodes) && stateCodes.length > 0) {
        params.set('locationCodes', stateCodes.map((s) => String(s).trim().toUpperCase()).filter(Boolean).join(','));
    }
    return `https://efts.sec.gov/LATEST/search-index?${params.toString()}`;
}

export function buildPrimaryDocUrl(cik, accessionNumber, filename = 'primary_doc.xml') {
    const cleanCik = String(Number(String(cik || '').replace(/\D/g, '')));
    const cleanAcc = String(accessionNumber || '').replace(/-/g, '');
    if (!cleanCik || cleanCik === 'NaN' || !cleanAcc) {
        throw new Error(`Invalid CIK (${cik}) or accessionNumber (${accessionNumber})`);
    }
    return `https://www.sec.gov/Archives/edgar/data/${cleanCik}/${cleanAcc}/${filename}`;
}

export function extractTag(xml, tagName) {
    const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`, 'i');
    const match = String(xml || '').match(re);
    if (!match) return '';
    return match[1]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

export function extractAllBlocks(xml, tagName) {
    const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`, 'gi');
    const blocks = [];
    let match;
    while ((match = re.exec(String(xml || ''))) !== null) {
        blocks.push(match[1]);
    }
    return blocks;
}

export function parseUsdAmount(raw) {
    const cleaned = String(raw || '').trim();
    if (!cleaned || /indefinite/i.test(cleaned)) return null;
    const num = Number(cleaned.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(num) ? num : null;
}

export function parseFormDXml(xml, meta = {}) {
    const formType = extractTag(xml, 'submissionType') || meta.formType || 'D';
    const primaryIssuer = extractAllBlocks(xml, 'primaryIssuer')[0] || xml;
    const cik = extractTag(primaryIssuer, 'cik') || meta.cik || '';
    const companyName = extractTag(primaryIssuer, 'entityName') || meta.companyName || '';
    const street1 = extractTag(primaryIssuer, 'street1');
    const city = extractTag(primaryIssuer, 'city');
    const state = extractTag(primaryIssuer, 'stateOrCountry');
    const zipCode = extractTag(primaryIssuer, 'zipCode');
    const phone = extractTag(primaryIssuer, 'issuerPhoneNumber');

    const industryGroup = extractTag(xml, 'industryGroupType') || 'Other';
    const totalOfferingUsd = parseUsdAmount(extractTag(xml, 'totalOfferingAmount'));
    const totalSoldUsd = parseUsdAmount(extractTag(xml, 'totalAmountSold'));
    const isAmendmentTag = extractTag(xml, 'isAmendment').toLowerCase() === 'true';
    const isAmendment = isAmendmentTag || formType.toUpperCase() === 'D/A';

    const exemptions = extractAllBlocks(xml, 'item').map((s) => s.replace(/<[^>]+>/g, '').trim());
    const has3cExemption = exemptions.some((e) => /^3c/i.test(e));

    const executives = extractAllBlocks(xml, 'relatedPersonInfo')
        .map((block) => {
            const first = extractTag(block, 'firstName');
            const last = extractTag(block, 'lastName');
            const rels = extractAllBlocks(block, 'relationship').map((r) => r.trim()).filter(Boolean);
            const fullName = [first, last].filter(Boolean).join(' ').trim();
            if (!fullName) return null;
            return rels.length > 0 ? `${fullName} (${rels.join(', ')})` : fullName;
        })
        .filter(Boolean);

    return {
        accessionNumber: meta.accessionNumber || '',
        cik: String(cik).padStart(10, '0'),
        companyName,
        formType,
        filingDate: meta.filingDate || '',
        industryGroup,
        totalOfferingUsd,
        totalSoldUsd,
        street1,
        city,
        state,
        zipCode,
        phone,
        executives,
        isAmendment,
        has3cExemption,
        filingUrl: meta.filingUrl || '',
    };
}

export function isOperatingStartupLead(record, {
    excludePooledFunds = true,
    excludeRealEstate = true,
    excludeAmendments = true,
    minOfferingUsd = 0,
} = {}) {
    if (excludeAmendments && record.isAmendment) return false;

    const ind = (record.industryGroup || '').toLowerCase();
    const name = (record.companyName || '').toLowerCase();

    if (excludePooledFunds) {
        if (ind.includes('pooled investment fund') || ind.includes('investment fund') || record.has3cExemption) {
            return false;
        }
        if (/\b(lp|l\.p\.|fund\s+[ivx0-9]+|spv|feeder|offshore\s+fund|capital\s+partners)\b/i.test(name)) {
            return false;
        }
    }

    if (excludeRealEstate && ind.includes('real estate')) {
        return false;
    }

    if (minOfferingUsd > 0) {
        if (record.totalOfferingUsd === null || record.totalOfferingUsd < minOfferingUsd) {
            return false;
        }
    }

    return true;
}
