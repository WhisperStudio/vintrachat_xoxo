import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createWidgetMessageScroll, installWidgetMobileViewport, shouldAnimateWidgetLauncher, widgetMobileQuery } from '../src/lib/widget-mobile.mjs';

test('new chat messages follow the bottom in both channels, without resetting scroll on unrelated updates', () => {
  let resize;
  const observed = new Set();
  const create = vm.runInNewContext(`(${createWidgetMessageScroll.toString()})`, {
    ResizeObserver: class {
      constructor(fn) { resize = fn; }
      observe(node) { observed.add(node); }
      disconnect() { observed.clear(); }
    },
  });
  const thread = {};
  const body = Object.assign(new EventTarget(), {
    scrollHeight: 800, clientHeight: 300, scrollTop: 0,
    querySelector: selector => selector === '.widget-message-thread' ? thread : null,
  });
  const scroll = create();
  for (const channel of ['chats', 'support']) {
    scroll.sync(body, channel, 'me', 5);
    assert.equal(body.scrollTop, body.scrollHeight);
    assert.ok(observed.has(body) && observed.has(thread));
    body.scrollTop = 50;
    body.dispatchEvent(new Event('scroll'));
    scroll.sync(body, channel, 'me', 5);
    resize();
    assert.equal(body.scrollTop, 50, 'reading history survives a re-render');
    body.scrollHeight += 600;
    scroll.sync(body, channel, 'reply', 6);
    assert.equal(body.scrollTop, body.scrollHeight);
    body.scrollHeight += 120;
    resize();
    assert.equal(body.scrollTop, body.scrollHeight, 'late image or font changes');
    scroll.sync(body, 'tasks', 'reply', 6);
    assert.equal(body.scrollTop, 0);
    body.scrollTop = 75;
    scroll.sync(body, 'tasks', 'another', 7);
    assert.equal(body.scrollTop, 75);
  }
  scroll.reset();
  assert.equal(observed.size, 0);
});

function environment() {
  const listeners = new Map();
  const events = () => ({
    addEventListener(type, callback) { listeners.set(callback, type); },
    removeEventListener(type, callback) { listeners.delete(callback); },
  });
  const body = { style: { position: '', top: '', left: '', width: '', overflow: 'auto' } };
  const document = { ...events(), body, documentElement: { style: { overflow: '', overscrollBehavior: '', scrollBehavior: 'smooth' } } };
  const media = { matches: true, ...events() };
  let restored;
  const window = {
    ...events(), scrollX: 0, scrollY: 620, innerHeight: 844,
    visualViewport: { height: 844, offsetTop: 0, ...events() },
    matchMedia: () => media,
    getComputedStyle: node => ({ overflowY: node.overflowY || 'auto' }),
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    scrollTo(x, y) { restored = [x, y]; },
  };
  const context = vm.createContext({ window, document, widgetMobileQuery, ResizeObserver: class { observe() {} disconnect() {} } });
  const install = vm.runInContext(`(${installWidgetMobileViewport.toString()})`, context);
  const root = () => {
    const classes = new Set();
    const values = new Map();
    return { ...events(), classes, values,
      classList: { toggle(name, active) { active ? classes.add(name) : classes.delete(name); }, remove(name) { classes.delete(name); } },
      style: { setProperty: (key, value) => values.set(key, value) }, querySelector: () => null,
    };
  };
  return { root, install, window, document, media, listeners, restored: () => restored };
}

test('mobile locks the page, follows the visible keyboard area once, and restores the scroll position', () => {
  const env = environment();
  const root = env.root();
  const controller = env.install(root);
  controller.setOpen(true);
  assert.equal(env.document.body.style.top, '-620px');
  assert.equal(env.document.body.style.position, 'fixed');
  assert.equal(root.values.get('--widget-visual-height'), '844px');
  env.window.visualViewport.height = 480;
  env.window.visualViewport.offsetTop = 12;
  controller.setOpen(true);
  assert.equal(root.values.get('--widget-visual-height'), '480px');
  assert.equal(root.values.get('--widget-visual-top'), '12px');
  controller.setOpen(false);
  assert.equal(env.document.body.style.position, '');
  assert.equal(env.document.body.style.overflow, 'auto');
  assert.deepEqual(env.restored(), [0, 620]);
  assert.equal(env.document.documentElement.style.scrollBehavior, 'smooth');
  controller.destroy();
  assert.equal(env.listeners.size, 0);
});

test('a short landscape viewport compacts the widget and recovers on rotation or close', () => {
  const env = environment();
  const root = env.root();
  const controller = env.install(root);
  env.window.visualViewport.height = 375;
  controller.setOpen(true);
  assert.ok(root.classes.has('widget-short-screen'));
  assert.ok(!root.classes.has('widget-keyboard-open'));
  env.window.visualViewport.height = 220;
  controller.setOpen(true);
  assert.ok(root.classes.has('widget-low-height'));
  env.window.visualViewport.height = 850;
  controller.setOpen(true);
  assert.ok(!root.classes.has('widget-short-screen'));
  assert.ok(!root.classes.has('widget-low-height'));
  controller.setOpen(false);
  assert.equal(root.classes.size, 0);
  controller.destroy();
});

test('the focused contact field stays above the keyboard without scrolling the host or fighting manual scroll', () => {
  const env = environment();
  const root = env.root();
  const body = {
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 48, bottom: env.window.visualViewport.height - 4, height: env.window.visualViewport.height - 52 }),
  };
  const phone = {
    matches: () => true,
    closest: selector => selector === '.chat-body' ? body : null,
    getBoundingClientRect: () => ({ top: 400 - body.scrollTop, bottom: 450 - body.scrollTop, height: 50 }),
  };
  root.getRootNode = () => ({ activeElement: phone });
  root.contains = target => target === phone;
  const controller = env.install(root);
  controller.setOpen(true);
  assert.equal(body.scrollTop, 0);
  env.window.visualViewport.height = 290;
  controller.setOpen(true);
  assert.equal(phone.getBoundingClientRect().bottom, 278);
  assert.ok(root.classes.has('widget-keyboard-open'));
  body.scrollTop = 35;
  controller.setOpen(true);
  assert.equal(body.scrollTop, 35);
  assert.equal(env.document.body.style.top, '-620px');
  controller.destroy();
});

test('closing one of two widgets keeps the page locked until the last one closes', () => {
  const env = environment();
  const first = env.install(env.root());
  const second = env.install(env.root());
  first.setOpen(true);
  second.setOpen(true);
  first.destroy();
  assert.equal(env.document.body.style.position, 'fixed');
  second.destroy();
  assert.equal(env.document.body.style.position, '');
  assert.deepEqual(env.restored(), [0, 620]);
});

test('desktop and resizing to desktop leave the underlying page scrollable', () => {
  const env = environment();
  env.media.matches = false;
  const controller = env.install(env.root());
  controller.setOpen(true);
  assert.equal(env.document.body.style.position, '');
  env.media.matches = true;
  controller.setOpen(true);
  assert.equal(env.document.body.style.position, 'fixed');
  env.media.matches = false;
  controller.setOpen(true);
  assert.equal(env.document.body.style.position, '');
  controller.destroy();
});

test('launcher attention covers arrival, waiting and unread replies without disturbing an idle conversation', () => {
  assert.equal(shouldAnimateWidgetLauncher(false, false, false, false), true);
  assert.equal(shouldAnimateWidgetLauncher(true, true, false, true), false);
  assert.equal(shouldAnimateWidgetLauncher(false, true, true, false), true);
  assert.equal(shouldAnimateWidgetLauncher(false, true, false, false), false);
  assert.equal(shouldAnimateWidgetLauncher(true, true, false, false), false);
  assert.equal(shouldAnimateWidgetLauncher(false, true, false, true), false);
  assert.equal(shouldAnimateWidgetLauncher(false, false, false, true), false);
  assert.equal(shouldAnimateWidgetLauncher(true, true, true, false), false);
  assert.equal(shouldAnimateWidgetLauncher(false, true, true, true), false);
});

test('touch gestures scroll the conversation but cannot chain to the host at its boundaries', () => {
  const env = environment();
  const root = env.root();
  root.classList.contains = name => root.classes.has(name);
  const controller = env.install(root);
  controller.setOpen(true);
  const start = [...env.listeners].find(([, type]) => type === 'touchstart')[0];
  const move = [...env.listeners].find(([, type]) => type === 'touchmove')[0];
  const scroller = { classList: { contains: () => false }, scrollHeight: 1000, clientHeight: 300, scrollTop: 100, overflowY: 'auto' };
  let prevented = false;
  const gesture = (path, nextY) => {
    prevented = false;
    start({ touches: [{ clientY: 100 }] });
    move({ touches: [{ clientY: nextY }], composedPath: () => path, cancelable: true, preventDefault() { prevented = true; } });
    return prevented;
  };
  assert.equal(gesture([scroller, root], 50), false, 'chat can scroll down');
  scroller.scrollTop = 700;
  assert.equal(gesture([scroller, root], 50), true, 'bottom boundary cannot move the host');
  scroller.scrollTop = 0;
  assert.equal(gesture([scroller, root], 150), true, 'top boundary cannot move the host');
  assert.equal(gesture([], 50), true, 'host-page touches are blocked');
  controller.destroy();
});

 test('keyboard compacts only a focused mobile chat and restores after dismissal', () => {
  const env = environment();
  const root = env.root();
  const controller = env.install(root);
  controller.setOpen(true);
  // The mock stores one entry per callback shared by both focus events.
  const focus = [...env.listeners].find(([, type]) => type === 'focusout')[0];
  const blur = [...env.listeners].find(([, type]) => type === 'focusout')[0];
  focus({ type: 'focusin', composedPath: () => [{ matches: () => true }] });
  env.window.visualViewport.height = 420;
  env.window.visualViewport.offsetTop = 18;
  controller.setOpen(true);
  assert.equal(root.classes.has('widget-keyboard-open'), true);
  assert.equal(root.values.get('--widget-visual-height'), '420px');
  assert.equal(root.values.get('--widget-visual-top'), '18px');
  blur({ type: 'focusout', composedPath: () => [{ matches: () => true }] });
  controller.setOpen(true);
  assert.equal(root.classes.has('widget-keyboard-open'), false);
  controller.destroy();
  assert.equal(env.listeners.size, 0);
 });
