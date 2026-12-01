import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const a = '0001999999-26-000001';
const b = '0001999999-26-000002';
const schema = JSON.parse(await readFile(new URL('../.actor/dataset_schema.json', import.meta.url), 'utf8')).fields;

async function fixture(t) {
    const dir = await mkdtemp(join(tmpdir(), 'sec-form-d-test-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const sdk = join(dir, 'node_modules', 'apify');
    await mkdir(sdk, { recursive: true });
    await Promise.all([
        ...['main.js', 'edgar.js'].map((name) =>
            copyFile(new URL('../src/' + name, import.meta.url), join(dir, name))),
        writeFile(join(dir, 'package.json'), '{"type":"module"}'),
        writeFile(join(sdk, 'package.json'), '{"type":"module","exports":"./index.js"}'),
        writeFile(join(sdk, 'index.js'), 'export const Actor = globalThis.__secFormDTestActor; export const log = { info() {}, warning() {}, error() {} };'),
    ]);
    const originalFetch = globalThis.fetch;
    t.after(() => {
        globalThis.fetch = originalFetch;
        delete globalThis.__secFormDTestActor;
    });
    globalThis.fetch = async (url) => {
        const request = new URL(url);
        if (request.hostname === 'efts.sec.gov') {
            const hits = request.searchParams.get('from') === '0' ? [a, b].map((accession) => ({
                _id: accession + ':primary_doc.xml',
                _source: { ciks: ['0001999999'], form: 'D', file_date: '2026-12-01' },
            })) : [];
            return { ok: true, json: async () => ({ hits: { hits } }) };
        }
        assert.equal(request.hostname, 'www.sec.gov');
        const amounts = request.pathname.includes(a.replaceAll('-', ''))
            ? '<totalOfferingAmount>Indefinite</totalOfferingAmount><totalAmountSold>0</totalAmountSold>'
            : '<totalOfferingAmount>250000</totalOfferingAmount>';
        return { ok: true, text: async () =>
            '<edgarSubmission><primaryIssuer><entityName>Sample Operating Inc.</entityName></primaryIssuer>'
            + '<industryGroupType>Technology</industryGroupType>' + amounts + '</edgarSubmission>' };
    };
    let seen = [];
    let writes, attempts, charges;
    let runNumber = 0;
    globalThis.__secFormDTestActor = {
        init: async () => {},
        on() {},
        getInput: async () => ({ onlyNewFilings: true, maxItems: 2 }),
        openKeyValueStore: async () => ({
            getValue: async () => [...seen],
            setValue: async (key, ids) => {
                assert.equal(key, 'SEEN_ACCESSIONS');
                seen = [...ids];
            },
        }),
        pushData: async (item, eventName) => {
            assert.equal(eventName, 'lead-result');
            attempts.push(item.accessionNumber);
            const result = charges.shift() ?? { chargedCount: 1, eventChargeLimitReached: false };
            if (result.chargedCount > 0) writes.push(item);
            return result;
        },
        exit: async () => {},
    };
    return async (responses = []) => {
        writes = [];
        attempts = [];
        charges = [...responses];
        await import(pathToFileURL(join(dir, 'main.js')).href + '?run=' + ++runNumber);
        return { writes, attempts, seen: [...seen] };
    };
}

test('budget-rejected accession is not recorded and is available on the next run', async (t) => {
    const run = await fixture(t);
    const rejected = await run([{ chargedCount: 0, eventChargeLimitReached: true }]);
    assert.deepEqual(rejected, { writes: [], attempts: [a], seen: [] });
    const lastAccepted = await run([{ chargedCount: 1, eventChargeLimitReached: true }]);
    assert.deepEqual(lastAccepted.writes.map((item) => item.accessionNumber), [a]);
    assert.deepEqual(lastAccepted.attempts, [a]);
    assert.deepEqual(lastAccepted.seen, [a]);
    const remaining = await run();
    assert.deepEqual(remaining.writes.map((item) => item.accessionNumber), [b]);
    assert.deepEqual(remaining.seen, [a, b]);
});

test('explicit zero charged count stops without storing the accession', async (t) => {
    const run = await fixture(t);
    assert.deepEqual(await run([{ chargedCount: 0, eventChargeLimitReached: false }]),
        { writes: [], attempts: [a], seen: [] });
});

test('omits unknown optional amounts but retains real numbers including zero', async (t) => {
    const run = await fixture(t);
    const { writes: [first, second] } = await run();
    assert.ok(!Object.hasOwn(first, 'totalOfferingUsd'));
    assert.equal(first.totalSoldUsd, 0);
    assert.equal(second.totalOfferingUsd, 250000);
    assert.ok(!Object.hasOwn(second, 'totalSoldUsd'));
    for (const field of ['totalOfferingUsd', 'totalSoldUsd']) {
        assert.equal(schema.properties[field].type, 'number');
        assert.ok(!schema.required.includes(field));
    }
    for (const item of [first, second]) {
        for (const field of schema.required) assert.ok(item[field], field);
    }
});
