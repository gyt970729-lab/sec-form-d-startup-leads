import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEftsSearchUrl, buildPrimaryDocUrl, parseFormDXml, isOperatingStartupLead } from '../src/edgar.js';

const OPERATING_XML = `<?xml version="1.0"?>
<edgarSubmission>
  <schemaVersion>X0708</schemaVersion>
  <submissionType>D</submissionType>
  <primaryIssuer>
    <cik>0001999999</cik>
    <entityName>Veloce AI Robotics Inc.</entityName>
    <issuerAddress>
      <street1>500 Howard St</street1>
      <city>San Francisco</city>
      <stateOrCountry>CA</stateOrCountry>
      <zipCode>94105</zipCode>
    </issuerAddress>
    <issuerPhoneNumber>415-555-0100</issuerPhoneNumber>
  </primaryIssuer>
  <offeringData>
    <industryGroup><industryGroupType>Technology</industryGroupType></industryGroup>
    <federalExemptionsEx><item>06b</item></federalExemptionsEx>
    <isAmendment>false</isAmendment>
    <offeringSalesAmounts>
      <totalOfferingAmount>6500000</totalOfferingAmount>
      <totalAmountSold>4200000</totalAmountSold>
    </offeringSalesAmounts>
  </offeringData>
  <relatedPersonsList>
    <relatedPersonInfo>
      <relatedPersonName><firstName>Jane</firstName><lastName>Doe</lastName></relatedPersonName>
      <relatedPersonRelationshipList><relationship>Executive Officer</relationship><relationship>Director</relationship></relatedPersonRelationshipList>
    </relatedPersonInfo>
  </relatedPersonsList>
</edgarSubmission>`;

const FUND_XML = `<?xml version="1.0"?>
<edgarSubmission>
  <submissionType>D</submissionType>
  <primaryIssuer>
    <cik>0001888888</cik>
    <entityName>Alpha Growth Fund IV, L.P.</entityName>
  </primaryIssuer>
  <offeringData>
    <industryGroup><industryGroupType>Pooled Investment Fund</industryGroupType></industryGroup>
    <federalExemptionsEx><item>3C.1</item></federalExemptionsEx>
    <isAmendment>false</isAmendment>
    <offeringSalesAmounts>
      <totalOfferingAmount>50000000</totalOfferingAmount>
    </offeringSalesAmounts>
  </offeringData>
</edgarSubmission>`;

test('buildEftsSearchUrl and buildPrimaryDocUrl format SEC EDGAR URLs cleanly', () => {
    const searchUrl = buildEftsSearchUrl({ startDate: '2026-11-24', endDate: '2026-12-01', stateCodes: ['CA', 'ny'], from: 10 });
    assert.match(searchUrl, /efts\.sec\.gov\/LATEST\/search-index/);
    assert.match(searchUrl, /locationCodes=CA%2CNY/);

    const docUrl = buildPrimaryDocUrl('0001999999', '0001999999-26-000001', 'primary_doc.xml');
    assert.equal(docUrl, 'https://www.sec.gov/Archives/edgar/data/1999999/000199999926000001/primary_doc.xml');
});

test('parseFormDXml extracts startup offering amounts and executive contacts', () => {
    const rec = parseFormDXml(OPERATING_XML, { accessionNumber: '0001999999-26-000001', filingDate: '2026-11-30' });
    assert.equal(rec.companyName, 'Veloce AI Robotics Inc.');
    assert.equal(rec.industryGroup, 'Technology');
    assert.equal(rec.totalOfferingUsd, 6500000);
    assert.equal(rec.totalSoldUsd, 4200000);
    assert.deepEqual(rec.executives, ['Jane Doe (Executive Officer, Director)']);
    assert.equal(isOperatingStartupLead(rec, { minOfferingUsd: 1000000 }), true);
});

test('isOperatingStartupLead filters out pooled funds, 3C exemptions, and amendments', () => {
    const fund = parseFormDXml(FUND_XML, { accessionNumber: '0001888888-26-000001', filingDate: '2026-11-30' });
    assert.equal(isOperatingStartupLead(fund, { excludePooledFunds: true }), false);

    const startup = parseFormDXml(OPERATING_XML, { accessionNumber: '0001999999-26-000001', filingDate: '2026-11-30' });
    assert.equal(isOperatingStartupLead({ ...startup, isAmendment: true }, { excludeAmendments: true }), false);
    assert.equal(isOperatingStartupLead(startup, { minOfferingUsd: 10000000 }), false);
});
