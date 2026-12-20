import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { supportCopy } from '../src/lib/widget-support-copy.mjs';

// Exercise the real service's write/read mapping without contacting Firebase.
function loadService(firestore) {
  function load(file, dependencies = {}) {
    const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const context = { exports: {}, Date, crypto: globalThis.crypto, require: name => {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
      return dependencies[name];
    } };
    vm.runInNewContext(source, context);
    return context.exports;
  }
  return load('../src/lib/chat.service.ts', {
    'firebase/firestore': firestore,
    '@/lib/firebase': { db: {} },
    '@/lib/widget-support-copy.mjs': { supportCopy },
    '@/lib/chat-analytics': load('../src/lib/chat-analytics.ts'),
  });
}

test('accepting twice records a single team takeover and a single analytics event', async () => {
  const chat = { status: 'needs-human', widgetKey: 'widget' };
  const writes = [];
  const service = loadService({
    doc: (_, path) => path, serverTimestamp: Date.now, increment: n => n, arrayUnion: item => [item],
    runTransaction: (_, transaction) => transaction({
      get: async () => ({ exists: () => true, data: () => chat }),
      update: (path, update) => {
        writes.push(update);
        if (path.endsWith('/supportChats/chat')) Object.assign(chat, update);
      },
    }),
  });
  await service.acceptSupportChat('business', 'chat');
  await service.acceptSupportChat('business', 'chat');
  assert.equal(chat.status, 'open');
  assert.equal(chat.messages[0].role, 'system');
  assert.equal(chat.messages[0].text, supportCopy.accepted);
  assert.equal(writes.length, 2);
  assert.equal(writes[1]['chatAnalytics.timeline'][0].kind, 'support-open');
});

test('created tasks retain their widget through reading and remain visible to the correct widget filter', async () => {
  const records = new Map();
  const service = loadService({
    collection: (_db, path) => ({ path }),
    doc: collection => ({ path: collection.path, id: `task-${records.size}` }),
    serverTimestamp: () => ({ toDate: () => new Date('2026-10-27T10:00:00Z') }),
    setDoc: async (ref, data) => { records.set(ref.id, data); },
    orderBy: () => ({}),
    query: ref => ref,
    getDocs: async ref => {
      assert.equal(ref.path, 'businesses/business-a/supportTasks');
      return { docs: [...records].map(([id, data]) => ({ id, data: () => data })) };
    },
  });
  for (const widgetKey of ['widget-a', 'widget-b']) {
    await service.createSupportTask('business-a', {
      widgetKey, title: `Task for ${widgetKey}`, description: 'Help the customer',
      categoryId: 'general', categoryName: 'General', priority: 'medium', status: 'open',
    });
  }
  const tasks = await service.getSupportTasks('business-a');
  assert.equal(tasks.length, 2);
  for (const widgetKey of ['widget-a', 'widget-b']) {
    const visible = tasks.filter(task => task.widgetKey === widgetKey);
    assert.equal(visible.length, 1);
    assert.equal(visible[0].title, `Task for ${widgetKey}`);
    assert.equal(visible[0].businessId, 'business-a');
    assert.equal(visible[0].createdAt.toISOString(), '2026-10-27T10:00:00.000Z');
  }
});

test('customer replies and internal notes use separate fields in the dashboard', async () => {
  const record = { createdBy: 'widget', businessId: 'b', comments: [], publicReplies: [] };
  const service = loadService({
    collection: () => ({}), orderBy: () => ({}), query: ref => ref,
    doc: (_, path) => path, serverTimestamp: Date.now, arrayUnion: item => [item],
    updateDoc: async (path, update) => {
      assert.equal(path, 'businesses/b/supportTasks/t');
      Object.assign(record, update);
    },
    getDocs: async () => ({ docs: [{ id: 't', data: () => record }] }),
  });
  await service.addSupportTaskComment('b', 't', { text: 'Internal note', createdBy: 'agent', createdByName: 'Team' });
  assert.equal(record.publicReplies.length, 0);
  await service.replyToVisitorTask('b', 't', '  Ready for pickup  ');
  const [task] = await service.getSupportTasks('b');
  assert.equal(task.comments[0].text, 'Internal note');
  assert.equal(task.publicReplies[0].text, 'Ready for pickup');
  assert.equal(task.publicReplies[0].role, 'support');
  await assert.rejects(service.replyToVisitorTask('b', 't', '   '), /Invalid reply/);
});

test('Firestore permission failures propagate instead of being returned as an empty task list', async () => {
  const failure = Object.assign(new Error('Access denied'), { code: 'permission-denied' });
  const service = loadService({
    collection: () => ({}), orderBy: () => ({}), query: ref => ref,
    getDocs: async () => { throw failure; },
  });
  await assert.rejects(service.getSupportTasks('business-a'), error => error === failure);
});
