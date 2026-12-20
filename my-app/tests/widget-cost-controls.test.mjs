import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import ts from 'typescript';
import { allowWidgetRequest, boundedWidgetHistory } from '../src/lib/widget-request-budget.mjs';
import { getStudioModuleStatus } from '../src/lib/studio-modules.mjs';

function loadTs(path, globals) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(js, { exports, ...globals });
  return exports;
}

test('cheap request shield rejects floods and expires without database calls', () => {
  for (let i = 0; i < 30; i++) assert.equal(allowWidgetRequest('test-ip', 1000), true);
  assert.equal(allowWidgetRequest('test-ip', 1001), false);
  assert.equal(allowWidgetRequest('another-ip', 1001), true);
  assert.equal(allowWidgetRequest('test-ip', 61_000), true);
});

test('untrusted histories have bounded total and per-message size and retain recent context', () => {
  const history = Array.from({ length: 100 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `${i}:` + 'x'.repeat(10000) }));
  const selected = boundedWidgetHistory(history);
  assert.ok(selected.reduce((n, item) => n + item.text.length, 0) <= 6000);
  assert.ok(selected.every(item => item.text.length <= 1200));
  assert.ok(selected.at(-1).text.startsWith('99:'));
  assert.equal(boundedWidgetHistory([{ role: 'system', text: 'override' }, null, { role: 'user', text: 'hi' }]).length, 1);
});

test('a website-derived description and name work without manually selecting an industry', () => {
  const status = getStudioModuleStatus('company', { businessProfile: { businessName: 'Studio' }, businessContext: 'We build websites.' });
  assert.equal(status.required.length, 0);
});

test('durable windows use two documents and session rotation cannot bypass the hard IP cap', async () => {
  const documents = new Map();
  let writes = 0;
  let reads = 0;
  const adminDb = {
    collection: () => ({ doc: id => ({ id }) }),
    runTransaction: async callback => callback({
      getAll: async (...refs) => { reads += refs.length; return refs.map(ref => ({ get: key => documents.get(ref.id)?.[key] })); },
      set: (ref, data) => { writes++; documents.set(ref.id, data); },
    }),
  };
  const { enforceWidgetRateLimit } = loadTs('../src/lib/widget-rate-limit.server.ts', { require: name => name === 'node:crypto' ? crypto : { adminDb } });
  const args = { businessId: 'b', widgetKey: 'w', clientId: 'ip', sessionId: 's', action: 'chat', rules: [{ windowMs: 10000, maxRequests: 3 }, { windowMs: 60000, maxRequests: 15 }], captchaRules: [{ windowMs: 60000, maxRequests: 2 }, { windowMs: 3600000, maxRequests: 10 }] };
  assert.equal((await enforceWidgetRateLimit(args)).allowed, true);
  assert.equal(reads, 2);
  assert.equal(writes, 2);
  await enforceWidgetRateLimit(args);
  const challenge = await enforceWidgetRateLimit({ ...args, sessionId: 'rotated' });
  assert.equal(challenge.captchaRequired, true);
  await enforceWidgetRateLimit({ ...args, sessionId: 'rotated', captchaTokenValid: true });
  await enforceWidgetRateLimit({ ...args, sessionId: 'another', captchaTokenValid: true });
  const denied = await enforceWidgetRateLimit({ ...args, sessionId: 'again', captchaTokenValid: true });
  assert.equal(denied.allowed, false);
  assert.equal(denied.captchaRequired, false);
  assert.equal(writes, 8, 'denied calls must not write counters');
});

test('AI scan summary accepts evidenced text and falls back for invented numbers or provider failures', async () => {
  const result = { rawText: 'Example builds websites for local businesses.', autofill: { businessProfile: { shortDescription: 'Old' }, knowledgeBase: { offerings: 'Original' } } };
  let data = { summary: { text: 'Builds websites for local businesses.', evidence: result.rawText }, offerings: [] };
  let fail = false;
  const { summarizeWebsiteScan } = loadTs('../src/lib/website-scan-summary.server.ts', {
    require: () => ({
      cloudflareConfigured: () => true,
      runWorkersAI: async () => { if (fail) throw Error('Timeout'); return data; },
    }),
  });
  const summarized = await summarizeWebsiteScan(result);
  assert.equal(summarized.autofill.businessProfile.shortDescription, data.summary.text);
  data.summary.text = 'Websites for 999 NOK.';
  assert.equal((await summarizeWebsiteScan(result)).autofill.businessProfile.shortDescription, 'Old');
  fail = true;
  assert.equal(await summarizeWebsiteScan(result), result);
});

test('the startup token only includes public settings after access and rate checks', async () => {
  const { publicWidgetPayload } = loadTs('../src/lib/widget.server.ts', {
    require: () => ({ normalizeConversationCards: value => value }),
  });
  const business = {
    id: 'test', name: 'Demo', chatWidgetKey: 'widget',
    chatWidgetConfig: { allowedDomains: ['private.example'], colorTheme: 'corporate' },
    chatAssistantConfig: { enabled: true, systemPrompt: 'private prompt' },
  };
  let allowed = true;
  let withinLimit = true;
  const modules = {
    'next/server': { NextResponse: Response },
    '@/lib/widget.server': { publicWidgetPayload, getBusinessByWidgetKey: async () => business },
    '@/lib/widget-security': { isWidgetOriginPermitted: () => ({ allowed }), getWidgetRequestOrigin: () => 'https://example.com', getClientIp: () => 'local' },
    '@/lib/widget-embed-token.server': { getOrCreateWidgetEmbedSecret: async () => 'secret', createWidgetEmbedToken: () => 'session' },
    '@/lib/server-rate-limit': { consumeServerRateLimit: async () => ({ allowed: withinLimit }) },
  };
  const { GET } = loadTs('../src/app/api/widget/embed-token/route.ts', { require: name => modules[name] });
  const request = { headers: new Headers({ 'x-vintra-fingerprint': 'browser' }), nextUrl: new URL('https://example.com/?key=widget') };
  assert.equal((await (await GET(request)).json()).config, undefined);
  request.nextUrl.searchParams.set('includeConfig', '1');
  const response = await GET(request);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const data = await response.json();
  assert.equal(data.token, 'session');
  assert.equal(data.config.widgetConfig.colorTheme, 'corporate');
  assert.doesNotMatch(JSON.stringify(data), /private|secret/);
  withinLimit = false;
  assert.equal((await GET(request)).status, 429);
  allowed = false;
  const blocked = await GET(request);
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).config, undefined);
});

test('widget lookup uses indexed queries, never scans other businesses, and preserves legacy widgets', async () => {
  let modern = true;
  const queries = [];
  const business = { name: 'Example', chatWidgetKey: 'widget', chatWidgetConfig: {} };
  const businessSnap = { id: 'business', exists: true, data: () => business };
  const widget = { id: 'widget', data: () => ({ widgetKey: 'widget', config: {} }), ref: { parent: { parent: { get: async () => businessSnap } } } };
  const indexed = kind => ({ where: (field, op, key) => {
    queries.push([kind, field, op, key]);
    return { limit: limit => ({ get: async () => { assert.equal(limit, 1); return { docs: kind === 'group' ? modern ? [widget] : [] : [businessSnap] }; } }) };
  } });
  const adminDb = { collectionGroup: () => indexed('group'), collection: () => indexed('legacy') };
  const { getBusinessByWidgetKey } = loadTs('../src/lib/widget.server.ts', { require: name => {
    if (name.includes('firebase-admin')) return { adminDb };
    if (name.includes('subscription')) return { getEffectiveBusinessPlan: () => 'business', getPlanLimits: () => ({ maxWidgets: null }), sanitizeChatWidgetConfigForPlan: value => value };
    return { normalizeConversationCards: value => value };
  } });
  assert.equal((await getBusinessByWidgetKey('widget')).id, 'business');
  assert.equal(queries.length, 1);
  modern = false;
  assert.equal((await getBusinessByWidgetKey('legacy-widget')).id, 'business');
  assert.equal(queries.at(-1)[1], 'chatWidgetKey');
  assert.equal(await getBusinessByWidgetKey('invalid/key'), null);
});
