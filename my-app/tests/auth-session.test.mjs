import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createNotificationHandler } from '../src/lib/notifications/http.mjs';

// Exercise the actual provider with controlled Auth/Firestore responses.
const source = ts.transpileModule(readFileSync(new URL('../src/context/AuthContext.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
}).outputText;
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const settle = () => new Promise(resolve => setImmediate(resolve));
const user = uid => ({ uid, emailVerified: true, reload: async () => {}, getIdToken: async () => 'fresh-token' });
function provider({ profile = async u => ({ id: u.uid, businessId: u.uid }), business = async id => ({ id }) } = {}) {
  const slots = [];
  const auth = { currentUser: null };
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const changed = (prev, next) => !prev || next.some((item, i) => item !== prev[i]);
  let index = 0, listener;
  const React = {
    createContext: () => ({ Provider: 'Provider' }),
    createElement: (type, props) => ({ type, props }),
    useState: initial => {
      const i = index++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef: initial => {
      const i = index++;
      if (!(i in slots)) slots[i] = { current: initial };
      return slots[i];
    },
    useCallback: (fn, deps) => {
      const i = index++;
      if (changed(slots[i]?.deps, deps)) slots[i] = { fn, deps };
      return slots[i].fn;
    },
    useEffect: (fn, deps) => {
      const i = index++;
      if (!changed(slots[i]?.deps, deps)) return;
      slots[i]?.cleanup?.();
      slots[i] = { deps, cleanup: fn() };
    },
  };
  const service = {
    setupAuthListener: fn => { listener = fn; return () => {}; },
    getCurrentUser: profile, getBusinessInfo: business,
    signOut: async () => listener(null),
  };
  const context = { exports: {}, console, Error, window, document, setTimeout: () => 1, clearTimeout: () => {},
    require: name => {
      if (name === '@/lib/customer-errors') return { customerErrorMessage: () => 'Please try again.', reportCustomerError: () => {} };
      if (name === 'react') return { ...React, default: React };
      if (name === '@/lib/firebase') return { auth };
      if (name === '@/lib/auth.service') return service;
      if (name === '@/lib/with-timeout') return { withTimeout: promise => promise };
      throw new Error(`Unexpected dependency: ${name}`);
    } };
  vm.runInNewContext(source, context);
  const read = () => { index = 0; return context.exports.AuthProvider({ children: null }).props.value; };
  read();
  const switchTabs = () => {
    document.visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    document.visibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  };
  return { read, switchTabs, emit: u => { auth.currentUser = u; listener(u); } };
}

test('returning to admin after verification does not reopen the full-page loader', async () => {
  const session = provider();
  const account = { ...user('alice'), emailVerified: false };
  session.emit(account);
  await settle();
  assert.equal(session.read().isAuthenticated, false);
  let reloads = 0;
  account.reload = async () => { reloads++; account.emailVerified = true; };
  session.switchTabs();
  await settle();
  const ready = session.read();
  assert.equal(ready.isAuthenticated, true);
  for (let i = 0; i < 3; i++) {
    session.switchTabs();
    const state = session.read();
    assert.equal(state.loading, false);
    assert.equal(state.dbUser, ready.dbUser);
    assert.equal(state.business, ready.business);
    await settle();
  }
  assert.equal(reloads, 1);
});

test('same-account revalidation keeps the workspace mounted and switching accounts clears it immediately', async () => {
  const session = provider();
  const account = user('alice');
  session.emit(account);
  await settle();
  const ready = session.read();
  const pending = deferred();
  account.reload = () => pending.promise;
  session.emit(account);
  const refreshing = session.read();
  assert.equal(refreshing.loading, false);
  assert.equal(refreshing.dbUser, ready.dbUser);
  assert.equal(refreshing.business, ready.business);
  session.emit(user('bob'));
  assert.equal(session.read().loading, true);
  assert.equal(session.read().business, null);
  pending.resolve();
  await settle();
  assert.equal(session.read().business.id, 'bob');
});

test('failed revalidation cannot leave a previous workspace accessible', async () => {
  let allowed = true;
  const session = provider({ profile: async u => {
    if (!allowed) throw new Error('Access denied');
    return { id: u.uid, businessId: 'workspace' };
  } });
  session.emit(user('alice'));
  await settle();
  assert.equal(session.read().isAuthenticated, true);
  allowed = false;
  await session.read().refreshCurrentUser();
  const state = session.read();
  assert.equal(state.loading, false);
  assert.equal(state.isAuthenticated, false);
  assert.equal(state.business, null);
  assert.equal(state.dbUser, null);
  assert.ok(state.error);
});

test('profile server failure retains the session, denies workspace access, and supports retry', async () => {
  let failed = true;
  const session = provider({ profile: async u => {
    if (failed) throw new Error('Server configuration missing');
    return { id: u.uid, businessId: 'business' };
  } });
  session.emit(user('alice'));
  await settle();
  let state = session.read();
  assert.equal(state.firebaseUser.uid, 'alice');
  assert.equal(state.isAuthenticated, false);
  assert.equal(state.loading, false);
  assert.match(state.error, /try again/);
  assert.doesNotMatch(state.error, /configuration/);
  failed = false;
  await state.refreshCurrentUser();
  state = session.read();
  assert.equal(state.isAuthenticated, true);
  assert.equal(state.error, null);
  assert.equal(state.business.id, 'business');
});

test('late business refresh cannot restore another account data after account switching or logout', async () => {
  const late = deferred();
  let delay = false;
  const session = provider({ business: async id => delay && id === 'alice' ? late.promise : { id } });
  session.emit(user('alice'));
  await settle();
  delay = true;
  const refresh = session.read().refreshBusiness();
  session.emit(user('bob'));
  await settle();
  assert.equal(session.read().business.id, 'bob');
  await session.read().logout();
  await settle();
  late.resolve({ id: 'alice' });
  await refresh;
  const state = session.read();
  assert.equal(state.firebaseUser, null);
  assert.equal(state.business, null);
  assert.equal(state.dbUser, null);
  assert.equal(state.isAuthenticated, false);
});

test('late membership response from previous session is discarded', async () => {
  const late = deferred();
  const session = provider({ profile: async u => u.uid === 'alice' ? late.promise : { id: u.uid, businessId: u.uid } });
  session.emit(user('alice'));
  await settle();
  session.emit(user('bob'));
  await settle();
  late.resolve({ id: 'alice', businessId: 'alice' });
  await settle();
  assert.equal(session.read().dbUser.id, 'bob');
  assert.equal(session.read().business.id, 'bob');
});

test('unverified users cannot load a workspace', async () => {
  const session = provider({ profile: async () => { throw new Error('Must not read membership'); } });
  session.emit({ ...user('alice'), emailVerified: false });
  await settle();
  assert.equal(session.read().isAuthenticated, false);
  assert.match(session.read().error, /Verifiser/);
});

test('localhost ports work in development without allowing spoofed hosts or weakening token checks', async () => {
  for (const development of [false, true]) {
    let checked = 0;
    const handler = createNotificationHandler({
      origins: [], allowDevelopmentLoopback: development, enabled: () => false,
      verifyToken: async () => { checked++; throw new Error('revoked'); },
      service: () => { throw new Error('Must not access data'); }, schedule: () => {},
    });
    for (const origin of ['http://localhost:3001', 'http://127.0.0.1:8081', 'http://[::1]:3000', 'http://localhost.evil.test:3001', 'http://localhost:3000@evil.test', 'https://evil.test']) {
      const loopback = ['http://localhost:3001', 'http://127.0.0.1:8081', 'http://[::1]:3000'].includes(origin);
      const response = await handler(new Request('http://localhost:3001/api/access', {
        method: 'POST', headers: { Origin: origin, Authorization: 'Bearer revoked' }, body: '{}',
      }));
      assert.equal(response.status, development && loopback ? 401 : 403, origin);
    }
    assert.equal(checked, development ? 3 : 0);
  }
});

test('verification refresh renews claims before protected profile reads without a second sign-in', async () => {
  let fresh = false;
  const account = { ...user('alice'), emailVerified: false,
    getIdToken: async force => { assert.equal(force, true); fresh = true; return 'verified-token'; },
  };
  const session = provider({ profile: async u => {
    assert.equal(fresh, true, 'profile reads require refreshed claims');
    return { id: u.uid, businessId: 'workspace' };
  } });
  session.emit(account);
  await settle();
  assert.equal(session.read().isAuthenticated, false);
  account.reload = async () => { account.emailVerified = true; };
  await session.read().refreshCurrentUser();
  assert.equal(session.read().isAuthenticated, true);
  assert.equal(session.read().error, null);
  assert.equal(session.read().business.id, 'workspace');
});
