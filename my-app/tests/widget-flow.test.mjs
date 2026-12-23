import { getWidgetChannels, normalizeChannelPlacement, safeMascotUrl } from '../src/lib/widget-channels.mjs';
import { getBuiltinWidgetTranslations } from '../src/lib/widget-builtin-translations.mjs';
import { supportCopy, supportMessageText } from '../src/lib/widget-support-copy.mjs';
import { isHumanSupportRequest } from '../src/lib/assistant-answer-policy.mjs';
import { memoryDb } from './notification-memory-db.mjs';
import { FieldValue } from 'firebase-admin/firestore';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { requestsTicket, requestsReview, getWidgetPageStyle, getContextualWidgetSuggestions, resolveWidgetFlow, showWidgetSupportShortcut, validateWidgetContact } from '../src/lib/widget-flow.mjs';
import { createWidgetMessageScroll, installWidgetMobileViewport, shouldAnimateWidgetLauncher, patchWidgetMarkup, widgetMobileQuery } from '../src/lib/widget-mobile.mjs';

test('support off overrides tickets and handoff; old configurations retain their behavior', () => {
  const legacy = resolveWidgetFlow({ tasksEnabled: true });
  assert.equal(legacy.ticketsEnabled, true);
  assert.equal(resolveWidgetFlow({}).supportEnabled, true);
  assert.equal(resolveWidgetFlow({}).ticketsEnabled, false);
  const off = resolveWidgetFlow({ tasksEnabled: true, ticket: { mode: 'off', allowVisitorCreation: true } });
  assert.equal(off.supportEnabled, false);
  assert.equal(off.ticketsEnabled, false);
  assert.equal(off.allowVisitorCreation, false);
  assert.equal(resolveWidgetFlow({ ticket: { mode: 'always' } }, { humanSupportEnabled: false }).ticketsEnabled, false);
});

test('ticket visibility, self service and review consent are independent', () => {
  const flow = resolveWidgetFlow({ ticket: { mode: 'always', allowVisitorCreation: false }, reviewsEnabled: true, reviewPage: { autoAsk: false, showHeaderButton: true } });
  assert.equal(flow.alwaysShowTickets, true);
  assert.equal(flow.allowVisitorCreation, false);
  assert.equal(flow.autoAskReview, false);
  assert.equal(flow.reviewHeaderButton, true);
  assert.equal(resolveWidgetFlow({ reviewsEnabled: false, reviewPage: { showHeaderButton: true } }).reviewHeaderButton, false);
  assert.equal(resolveWidgetFlow({ ticket: { mode: 'on-demand', showTabAlways: true } }).alwaysShowTickets, true);
  assert.equal(resolveWidgetFlow({ ticket: { mode: 'always', showTabAlways: false } }).alwaysShowTickets, false);
});

test('typed help suggestions rank welcome-menu prompts by the requested topic', () => {
  const prompts = [
    { prompt: 'What are your opening hours?', label: 'Opening hours', context: 'Frequently asked questions' },
    { prompt: 'Can you tell me your prices?', label: 'Prices', context: 'Frequently asked questions' },
    { prompt: 'How can I contact you?', label: 'Contact', context: 'Frequently asked questions' },
  ];
  assert.deepEqual(getContextualWidgetSuggestions('Hva er åpningstidene?', prompts), ['What are your opening hours?']);
  assert.deepEqual(getContextualWidgetSuggestions('How much does it cost?', prompts), ['Can you tell me your prices?']);
});

test('required contact fields are visible and validated consistently', () => {
  const flow = resolveWidgetFlow({ contactForm: { showEmail: false, requireEmail: true, requirePhone: true } });
  assert.equal(flow.showEmail, true);
  assert.match(validateWidgetContact(flow, { name: 'Ada' }), /email/);
  assert.match(validateWidgetContact(flow, { name: 'Ada', email: 'wrong' }), /valid email/);
  assert.match(validateWidgetContact(flow, { name: 'Ada', email: 'ada@example.com' }), /phone/);
  assert.equal(validateWidgetContact(flow, { name: 'Ada', email: 'ada@example.com', phone: '+4712345678' }), '');
});

function loadFunctions(file) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, { exports });
  return exports;
}

function exportedScript() {
  const file = new URL('../src/app/api/widget-script/[widgetKey]/route.ts', import.meta.url);
  const source = ts.createSourceFile(file.pathname, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  let template;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'script') template = node.initializer.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(template);
  return vm.runInNewContext(template, {
    launcherConfig: {}, widgetKey: 'test-widget', origin: 'https://example.com', debugMode: false, forceOpen: false,
    siteConfig: { publicUrl: 'https://www.vintranordic.com' },
    serializeForJs: JSON.stringify, WIDGET_THEME_CLASS: {}, WIDGET_THEME_VARS: {}, WIDGET_ICON_MARKUP_BY_KEY: {}, WIDGET_ICON_ALIAS_MAP: {},
    getWidgetChannels, normalizeChannelPlacement, safeMascotUrl, supportCopy, supportMessageText,
    widgetFontStyles: '', widgetStyles: '', ORB_ICON_SVG: '', createWidgetMessageScroll, installWidgetMobileViewport, shouldAnimateWidgetLauncher, patchWidgetMarkup, widgetMobileQuery,
    getBuiltinWidgetTranslations, getWidgetPageStyle, resolveWidgetFlow, showWidgetSupportShortcut, validateWidgetContact, getContextualWidgetSuggestions,
    ...loadFunctions('../src/lib/widget-fonts.ts'), ...loadFunctions('../src/lib/conversation-cards.ts'), ...loadFunctions('../src/lib/widget-motion.ts'), ...loadFunctions('../src/lib/surface-design.ts'), ...loadFunctions('../src/lib/launcher-design.ts'),
  });
}

function installedFunctions(...names) {
  const source = ts.createSourceFile('widget.js', exportedScript(), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const declarations = [];
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)) declarations.push(node.getText(source));
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.equal(declarations.length, names.length);
  return declarations.join('\n');
}

test('launcher appears before authorization, obeys visibility rules and never renders messages while waiting', () => {
  const state = { config: { position: 'bottom-left', visibility: { hideOnPaths: ['/private/*'] } } };
  const location = { pathname: '/private/account' };
  const mount = { style: { setProperty() {} } };
  let markup;
  const render = vm.runInNewContext(`${installedFunctions('render', 'shouldShowForCurrentLocation', 'matchesVisibilityRule',
    'normalizeVisibilityPathRule', 'getCurrentPathname', 'getPosition', 'getThemeName', 'getAppearance',
    'classes', 'getOrbStyle', 'renderIconSlot', 'getInterfaceIcon', 'getWidgetInterfaceIcons',
    'getAssistantWidgetIcons', 'getAssistantConfig')}\nrender`, {
    state, mount, window: { location }, THEME_VARS_BY_NAME: {}, THEME_CLASS_BY_NAME: {}, icons: { chat: 'icon' },
    FONT_FAMILIES: { inter: 'Inter, Arial, sans-serif' },
    hideHost() { markup = ''; }, showHost() {}, applyViewportStateToMount() {},
    uiText: text => text, escapeHtml: text => text, renderConfiguredWidgetIconSlot: () => '',
    createLauncherArtwork: () => '', patchMarkup(_, html) { markup = html; },
  });
  render();
  assert.equal(markup, '');
  location.pathname = '/';
  render();
  assert.match(mount.className, /position-bottom-left/);
  assert.match(markup, /widget-icon launcher-custom/);
  assert.doesNotMatch(markup, /chat-widget|textarea/);
  state.open = true;
  render();
  assert.match(markup, /aria-busy="true"/);
  assert.doesNotMatch(markup, /chat-widget|textarea/);
  state.config = null;
  render();
  assert.equal(markup, '');
});

test('startup obtains config and token in one request and preserves a visitor closing during loading', async () => {
  const urls = [];
  const state = { open: false, hasOpenedOnce: true };
  const context = {
    state, ORIGIN: 'https://example.com', WIDGET_KEY: 'test', EMBED_TOKEN: '', APP_ORIGIN: '', DEBUG_MODE: false,
    FINGERPRINT_LIGHT: 'browser', window: {}, getLanguages: () => ({ primary: 'no' }),
    isTasksTabEnabled: () => false, translateWidget() {}, refreshFaqSuggestions() {}, hideHost() {}, setDebug() {},
    fetch: async url => {
      urls.push(url);
      return { ok: true, json: async () => ({ token: 'session', config: { widgetConfig: { settings: { autoOpen: true } } } }) };
    },
  };
  await vm.runInNewContext(`${installedFunctions('loadConfig', 'loadEmbedToken')}\nloadConfig()`, context);
  assert.deepEqual(urls, ['https://example.com/api/widget/embed-token?key=test&includeConfig=1']);
  assert.equal(context.EMBED_TOKEN, 'session');
  assert.equal(state.showVintraBranding, true);
  assert.equal(state.configLoaded, true);
  assert.equal(state.open, false);
});

test('only team takeover events get visitor-facing wording, including old transcripts', () => {
  const translations = getBuiltinWidgetTranslations('no');
  const t = text => translations[text] || text;
  for (const text of [supportCopy.accepted, 'The chat has been handed over to human support.', 'Du har tatt over samtalen']) {
    assert.equal(supportMessageText({ role: 'system', text }, supportCopy, t), 'En medarbeider har tatt over samtalen.');
    for (const role of ['user', 'support']) assert.equal(supportMessageText({ role, text }, supportCopy, t), text);
  }
  assert.match(supportMessageText({ role: 'assistant', text: supportCopy.queued }, supportCopy, t), /Forespørselen er sendt/);
});

test('installed support form sends a request from the button or the actual typed message', async () => {
  const state = { activePanel: 'support', handoffName: 'Ada', messages: [], channelDrafts: {}, inputValue: '' };
  const sent = [];
  const context = {
    state, supportCopy, getWidgetChannels, uiText: text => getBuiltinWidgetTranslations('no')[text],
    getFlow: () => resolveWidgetFlow(), validateContact: validateWidgetContact, render() {},
    writeStoredHandoffValue() {}, writeStoredContactValue() {}, writeStoredDraftValue() {}, writeStoredSessionId() {},
    WIDGET_KEY: 'widget', ORIGIN: '', document: { title: 'Test' }, window: { location: {}, localStorage: { setItem() {} } },
    setSupportStatus(status) { state.supportStatus = status; }, updateSupportMessages(messages) { state.messages = messages; },
    startSupportPolling() {}, syncSupportChat() {}, isTasksTabEnabled: () => false, updateVisitorTyping() {},
    fetchWithEmbedToken: async (_, options) => {
      sent.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ sessionId: 'test', humanRequestQueued: true, humanAvailable: false }) };
    },
  };
  vm.runInNewContext(installedFunctions('openSupportForm', 'submitHumanHandoff', 'switchChannel'), context);
  for (const text of ['', 'Hvor er bestillingen min?']) {
    context.openSupportForm(text);
    await context.submitHumanHandoff();
    assert.equal(state.error, '');
    assert.equal(sent.at(-1).supportRequestText, text || 'Jeg vil gjerne snakke med en medarbeider.');
    assert.equal(state.supportStatus, 'needs-human');
    assert.equal(state.messages[1].text, supportCopy.queued);
  }
});

test('chat API queues explicit requests without AI or a recent staff heartbeat and preserves accepted chats', async () => {
  const db = memoryDb();
  await db.doc('businesses/b').set({});
  const ref = db.doc('businesses/b/supportChats/session');
  let presence = false;
  let aiCalls = 0;
  const modules = {
    'next/server': { NextResponse: Response },
    'firebase-admin/firestore': { FieldValue },
    '@/lib/firebase-admin': { adminDb: db },
    '@/lib/widget-support-copy.mjs': { supportCopy },
    '@/lib/widget-flow.mjs': { resolveWidgetFlow, validateWidgetContact, requestsTicket, requestsReview },
    '@/lib/assistant-answer-policy.mjs': { isHumanSupportRequest },
    '@/lib/widget-request-budget.mjs': { allowWidgetRequest: () => true, boundedWidgetHistory: () => [] },
    '@/lib/widget-security': { getClientIp: () => 'test', countCharacters: s => s.length },
    '@/lib/widget.server': { getBusinessByWidgetKey: async () => ({
      id: 'b', chatWidgetConfig: { settings: { tasksEnabled: true } }, chatAssistantConfig: { enabled: true },
    }) },
    '@/lib/widget-embed-token.server': { authorizeWidgetRequest: async () => ({ allowed: true }) },
    '@/lib/widget-rate-limit.server': { enforceWidgetRateLimit: async () => ({ allowed: true }) },
    '@/lib/billing/usage.mjs': { reserveUsage: async () => ({ allowed: true, isNewConversation: false }) },
    '@/lib/subscription': { getTodayUsageKey: () => 'today' },
    '@/lib/chat-analytics': { getAnalyticsDayKey: () => 'today', getAnalyticsHourKey: () => '10' },
    '@/lib/widget-support-presence.server': { hasAvailableSupportAgent: async () => presence },
    '@/lib/notifications.server': { saveChatWithNotifications: (chat, data) => chat.set(data) },
    '@/lib/chat-prompt': { fallbackSupportKeywords: [], chatPrompt: () => { aiCalls++; } },
  };
  const source = fs.readFileSync(new URL('../src/app/api/widget/chat/route.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const api = {};
  vm.runInNewContext(js, { exports: api, require: key => modules[key] || {}, Buffer, crypto, console });
  const post = async body => {
    const response = await api.POST(new Request('https://example.test', { method: 'POST',
      body: JSON.stringify({ widgetKey: 'widget', sessionId: 'session', channel: 'ai', ...body }) }));
    assert.equal(response.status, 200);
    return response.json();
  };
  const message = 'Kan jeg snakke med et menneske om et problem?';
  const prompt = await post({ message });
  assert.equal(prompt.reply, supportCopy.contact);
  assert.equal(prompt.visitorNameRequired, true);
  assert.equal((await ref.get()).exists, false);
  const form = { requestHumanSupport: true, visitorName: 'Ada', supportRequestText: message };
  const queued = await post(form);
  assert.equal(queued.reply, supportCopy.queued);
  assert.equal(queued.humanAvailable, false);
  assert.equal(queued.supportRequested, true);
  assert.equal((await ref.get()).data().status, 'needs-human');
  await ref.update({ status: 'open' });
  assert.equal((await post(form)).status, 'open');
  assert.equal((await post({ message: 'Et menneske' })).status, 'open');
  assert.equal((await ref.get()).data().messages.length, 2);
  presence = true;
  const resumed = await post({ sessionId: 'new-ai', supportSessionId: 'session', message: 'Et menneske' });
  assert.equal(resumed.sessionId, 'new-ai');
  assert.equal(resumed.supportSessionId, 'session');
  assert.equal(resumed.status, 'open');
  assert.equal((await post({ message: 'Jeg vil sende en forespørsel' })).taskFormRequested, true);
  const direct = await post({ sessionId: 'other', message: 'Jeg vil ha et menneske', visitorName: 'Ada' });
  assert.equal(direct.reply, supportCopy.queued);
  assert.equal(direct.status, 'needs-human');
  assert.equal(aiCalls, 0);
});

test('installed channel switching preserves both conversations and drafts while support replies arrive', () => {
  const state = { assistantEnabled: true, activePanel: 'chats', sending: false, messages: [{ text: 'AI answer' }], aiMessages: [], supportMessages: [], inputValue: 'AI draft', channelDrafts: {}, error: '' };
  const context = { state, getWidgetChannels, getFlow: () => ({ supportEnabled: true, ticketsEnabled: true }), mapMessage: value => value, updateMessages: value => { state.messages = value; } };
  vm.createContext(context);
  vm.runInContext(installedFunctions('switchChannel', 'updateSupportMessages'), context);
  context.switchChannel('support');
  assert.equal(state.messages.length, 0);
  state.inputValue = 'Support draft';
  context.updateSupportMessages([{ role: 'support', text: 'Team reply' }]);
  context.switchChannel('chats');
  assert.equal(state.messages[0].text, 'AI answer');
  assert.equal(state.inputValue, 'AI draft');
  context.updateSupportMessages([{ role: 'support', text: 'Another reply' }]);
  assert.equal(state.messages[0].text, 'AI answer', 'polling cannot replace the AI transcript');
  context.switchChannel('tasks');
  context.switchChannel('support');
  assert.equal(state.messages[0].text, 'Another reply');
  assert.equal(state.inputValue, 'Support draft');
  state.sending = true;
  context.switchChannel('chats');
  assert.equal(state.activePanel, 'support', 'keep the destination stable while submitting');
});

test('navigation shows enabled channels as top tabs and migrates legacy menu placements', () => {
  const state = { assistantEnabled: true, activePanel: 'chats', config: { settings: {} } };
  const flow = { supportEnabled: false, ticketsEnabled: false };
  const render = vm.runInNewContext(`(${installedFunctions('channelNavigationMarkup')})`, { state, getFlow: () => flow, getWidgetChannels, normalizeChannelPlacement, renderConfiguredWidgetIconSlot: name => '<svg data-icon="' + name + '"></svg>' });
  assert.equal(render(), '');
  flow.supportEnabled = true;
  assert.equal((render().match(/data-widget-panel=/g) || []).length, 2);
  flow.ticketsEnabled = true;
  for (const placement of ['top-tabs', 'bottom-tabs', 'menu']) {
    state.config.settings.channelPlacement = placement;
    const markup = render();
    assert.equal((markup.match(/data-widget-panel=/g) || []).length, 3);
    assert.equal((markup.match(/class="widget-channel-label"/g) || []).length, 3);
    assert.equal((markup.match(/aria-pressed="true"/g) || []).length, 1);
    assert.match(markup, /data-icon="FiHeadphones"/);
    assert.match(markup, /data-icon="FiClipboard"/);
    assert.ok(markup.includes('widget-channel-nav--top-tabs'));
    assert.equal(markup.includes('<details>'), false);
  }
  state.config.settings.channelDisplay = 'icons';
  assert.doesNotMatch(render(), /widget-channel-label/);
  assert.match(render(), /data-icon="FiMessageCircle"/);
  assert.match(render(), /aria-label="Human support"/);
  state.assistantEnabled = false;
  assert.doesNotMatch(render(), /data-widget-panel="chats"/);
});

test('suggestions only appear with actionable questions in AI chat', () => {
  const state = { open: true, activePanel: 'chats', messages: [], faqSuggestions: [] };
  const render = vm.runInNewContext(`(${installedFunctions('getFaqSuggestionsMarkup')})`, {
    state, getContextualSuggestions: getContextualWidgetSuggestions, getSuggestionCandidates: () => [], escapeHtml: String,
  });
  assert.equal(render(), '');
  state.faqSuggestions = ['First question', 'Second question'];
  assert.equal((render().match(/data-faq-suggestion=/g) || []).length, 2);
  state.activePanel = 'support';
  assert.equal(render(), '');
  state.activePanel = 'chats';
  state.faqSuggestionsDismissed = true;
  assert.equal(render(), '');
});

test('mobile tab changes and mid-message edits leave focus and caret control to the user', () => {
  const listeners = {};
  const state = { compactViewport: true, activePanel: 'chats', inputValue: '' };
  const field = { tagName: 'TEXTAREA', value: 'A!BC', selectionStart: 2,
    matches: selector => selector === '.chat-footer textarea', classList: { contains: () => false },
    focus: () => assert.fail('input unexpectedly focused'), setSelectionRange: () => assert.fail('caret moved') };
  const context = { widgetActionsBound: false, state,
    mount: { addEventListener: (name, listener) => { listeners[name] = listener; }, querySelector: () => field },
    switchChannel: channel => { state.activePanel = channel; }, render() {},
    focusComposerInput: () => assert.fail('opened keyboard on tab change'),
    writeStoredDraftValue() {}, truncateTextByCharacters: String, MAX_WIDGET_MESSAGE_CHARS: 300,
    markOrbActivity() {}, scheduleVisitorTypingSync() {},
  };
  vm.runInNewContext(`(${installedFunctions('bindWidgetActions')})()`, context);
  const button = { classList: { contains: () => false }, hasAttribute: name => name === 'data-widget-panel', getAttribute: () => 'support' };
  listeners.click({ target: { closest: () => button } });
  assert.equal(state.activePanel, 'support');
  listeners.input({ target: field });
  assert.equal(state.inputValue, 'A!BC');
  assert.equal(field.selectionStart, 2);
});

test('AI reset starts a new AI session without changing the support session, messages or tickets', () => {
  const listeners = {};
  const state = { activePanel: 'chats', sessionId: 'old-ai', supportSessionId: 'human-session', messages: [{ text: 'AI history' }], aiMessages: [{ text: 'AI history' }], supportMessages: [{ text: 'Human history' }], supportStatus: 'open', tasks: [{ id: 'ticket' }], channelDrafts: { chats: 'AI draft', support: 'Human draft' } };
  const context = { widgetActionsBound: false, state, CAPTCHA_TOKEN: '', crypto: { randomUUID: () => 'new-ai' },
    mount: { addEventListener: (name, listener) => { listeners[name] = listener; }, querySelector: () => null },
    writeStoredSessionId: () => {}, writeStoredHandoffValue: () => {}, writeStoredDraftValue: () => {}, render: () => {}, focusComposerInput: () => {},
  };
  vm.runInNewContext(`(${installedFunctions('bindWidgetActions')})()`, context);
  const button = { classList: { contains: name => name === 'widget-reset-chat' }, hasAttribute: () => false, closest: () => null };
  listeners.click({ target: { closest: () => button } });
  assert.equal(state.sessionId, 'new-ai');
  assert.equal(state.aiMessages.length, 0);
  assert.equal(state.supportSessionId, 'human-session');
  assert.equal(state.supportMessages[0].text, 'Human history');
  assert.equal(state.supportStatus, 'open');
  assert.equal(state.tasks[0].id, 'ticket');
  assert.equal(state.channelDrafts.support, 'Human draft');
});

test('mascot images accept uploaded PNGs and HTTPS but reject executable URLs', () => {
  assert.equal(safeMascotUrl('data:image/png;base64,aGVsbG8='), 'data:image/png;base64,aGVsbG8=');
  assert.equal(safeMascotUrl('https://example.com/mascot.png'), 'https://example.com/mascot.png');
  for (const value of ['javascript:alert(1)', 'data:text/html,bad', 'data:image/svg+xml,bad', '//example.com/image.png']) assert.equal(safeMascotUrl(value), '');
});

test('the exported widget is valid JavaScript with its real serialized helpers', () => {
  assert.doesNotThrow(() => new vm.Script(exportedScript()));
});

test('help card module controls visibility even when the old design flag is disabled', () => {
  const source = ts.createSourceFile('widget.js', exportedScript(), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let declaration;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'getConversationCards') declaration = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  const assistant = { conversationCardsEnabled: true, conversationCardsLimit: 3, conversationCards: [{ id: 'hours', title: 'Opening hours', icon: 'FiClock', options: [{ label: 'Hours', prompt: 'When are you open?' }] }] };
  const getCards = vm.runInNewContext(`(${declaration})`, { getAssistantConfig: () => assistant, normalizeCards: loadFunctions('../src/lib/conversation-cards.ts').normalizeConversationCards });
  assert.equal(getCards({ bodyStyle: { showConversationCards: false } }).length, 1);
  assert.equal(getCards({ bodyStyle: { showConversationCards: false } })[0].options[0].prompt, 'When are you open?');
  assistant.conversationCardsEnabled = false;
  assert.equal(getCards({ bodyStyle: { showConversationCards: true } }).length, 0);
});

test('exported ticket form respects self-service and escapes editable copy', () => {
  const script = exportedScript();
  const source = ts.createSourceFile('widget.js', script, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let getTaskPanel;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'getTaskPanelMarkup') getTaskPanel = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  const context = {
    state: { tasks: [], tasksLoading: false, handoffName: '<script>bad</script>', handoffEmail: '', handoffPhone: '' },
    isTasksTabEnabled: () => true,
    pageStyle: () => '', pageIcon: () => '', pageCopy: (_, __, fallback) => fallback,
    validateContact: validateWidgetContact,
    getFlow: () => resolveWidgetFlow({ ticket: { mode: 'always', allowVisitorCreation: false, title: '<script>bad</script>' } }),
    escapeHtml: value => String(value || '').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
  };
  const render = vm.runInNewContext(`(${getTaskPanel})`, context);
  assert.doesNotMatch(render(), /widget-task-submit/);
  context.getFlow = () => resolveWidgetFlow({ ticket: { mode: 'always', allowVisitorCreation: true } });
  assert.match(render(), /widget-task-submit/);
  assert.match(render(), /data-contact-field="name"/);
  assert.match(render(), /&lt;script&gt;bad&lt;\/script&gt;/);
  assert.match(render(), /data-task-field="title"/);
  assert.match(render(), /data-task-field="description"[^>]*required/);
  assert.match(render(), /widget-task-submit" disabled/);
  context.state.supportStatus = 'open';
  assert.match(render(), /widget-task-submit/, 'tickets remain usable while support is active');
  assert.match(render(), /Open conversation/);
  context.state.supportStatus = '';
  context.state.ticketSubmitted = true;
  assert.doesNotMatch(render(), /widget-task-submit|data-contact-field/);
  context.state.ticketSubmitted = false;
  context.state.tasks = [{ id: 'one', title: 'Request', status: 'open', description: '<script>private transcript</script>' }];
  context.formatTime = () => '';
  assert.doesNotMatch(render(), /widget-task-submit|data-contact-field/);
  assert.match(render(), /Request/);
  assert.match(render(), /<details class="widget-support-details"[^>]*><summary>View details<\/summary>/);
  assert.doesNotMatch(render(), /<details[^>]* open|<script>/);
  assert.match(render(), /&lt;script&gt;private transcript/);
  assert.match(render(), /New request/);
  context.state.taskFormOpen = true;
  assert.match(render(), /widget-task-submit/);
  context.state.expandedTaskIds = ['one'];
  assert.match(render(), /data-task-details="one" open/);
});

function route(name, settings, assistant = {}, writes = [], db) {
  const exports = {};
  const file = new URL(`../src/app/api/widget/${name}/route.ts`, import.meta.url);
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, {
    exports,
    console,
    require: name => {
      if (name === 'next/server') return { NextResponse: { json: (body, init) => ({ body, ...init }) } };
      if (name.endsWith('widget-flow.mjs')) return { resolveWidgetFlow, showWidgetSupportShortcut, validateWidgetContact };
      if (name.endsWith('widget.server')) return { getBusinessByWidgetKey: async () => ({ id: 'business', chatWidgetConfig: { settings }, chatAssistantConfig: assistant }) };
      if (name.endsWith('widget-embed-token.server')) return { authorizeWidgetRequest: async () => ({ allowed: true }) };
      if (name.endsWith('widget-rate-limit.server')) return { enforceWidgetRateLimit: async () => ({ allowed: true }) };
      if (name.endsWith('widget-security')) return { getClientIp: () => '127.0.0.1' };
      if (name === 'firebase-admin/firestore') return { FieldValue };
      if (name.endsWith('firebase-admin')) {
        if (db) return { adminDb: db };
        const ref = path => ({
          collection: name => ({ doc: id => ref(`${path}/${name}/${id || 'task-1'}`) }),
          set: async data => writes.push({ path, data }), update: async () => {},
          get: async () => ({ id: 'task-1', data: () => writes.find(item => item.path === path)?.data }),
        });
        return { adminDb: { runTransaction: callback => callback({ get: async () => ({ exists: true, data: () => ({}) }), create: (ref, data) => ref.set(data), update: () => {} }), collection: name => ({ doc: id => ref(`${name}/${id}`) }) } };
      }
      return {};
    },
  });
  return exports;
}

test('the ticket form opens on a request, not ordinary questions or refusals', () => {
  for (const message of ['Jeg har et problem', 'Hva er status på saken min?', 'Ikke opprett sak', 'Where is my ticket?', 'How do I get started?', 'Review my order']) {
    assert.equal(requestsTicket(message) || requestsReview(message), false, message);
  }
  for (const message of ['Jeg vil sende en forespørsel', 'Opprett en ny sak', 'Kan jeg åpne en sak?', 'create a ticket', 'Open a support ticket']) {
    assert.equal(requestsTicket(message), true, message);
  }
});

test('request retries, follow-ups and staff replies stay in the original visitor thread', async () => {
  const db = memoryDb();
  await db.doc('businesses/business').set({});
  const api = route('tasks', { tasksEnabled: true }, {}, [], db);
  const headers = { get: () => null };
  const post = body => api.POST({ headers, json: async () => ({ widgetKey: 'widget', sessionId: 'visitor', ...body }) });
  const get = sessionId => api.GET({ headers, nextUrl: new URL('https://example.test/?key=widget&sessionId=' + sessionId) });
  const request = { title: 'Order', visitorName: 'Ada', description: 'Where is my order?', requestId: crypto.randomUUID() };
  assert.equal((await post({ ...request, description: '   ' })).status, 400);
  const [first, retry] = await Promise.all([post(request), post(request)]);
  const taskId = first.body.task.id;
  assert.equal(retry.body.task.id, taskId);
  assert.equal((await get('visitor')).body.tasks.length, 1);
  assert.equal((await get('another')).body.tasks.length, 0);
  assert.equal((await post({ ...request, sessionId: 'another' })).status, 409);
  const ref = db.doc('businesses/business/supportTasks/' + taskId);
  await ref.update({
    comments: [{ text: 'private note' }],
    publicReplies: [{ id: 'staff', text: 'Which order?', role: 'support', createdBy: 'private identity' }],
  });
  const reply = { taskId, description: 'Number 42', requestId: crypto.randomUUID() };
  for (const override of [{ sessionId: 'another' }, { widgetKey: 'another' }]) {
    assert.equal((await post({ ...reply, ...override })).status, 409);
  }
  await Promise.all([post(reply), post(reply)]);
  const result = (await get('visitor')).body.tasks[0];
  assert.equal(result.replies.length, 2);
  assert.equal(result.replies[0].text, 'Which order?');
  assert.equal(result.replies[1].text, reply.description);
  assert.doesNotMatch(JSON.stringify(result), /private/);
  await ref.update({ status: 'done' });
  assert.equal((await post({ ...reply, requestId: crypto.randomUUID() })).status, 409);
  assert.equal((await get('visitor')).body.tasks[0].canReply, false);
  assert.notEqual((await post({ ...request, requestId: crypto.randomUUID() })).body.task.id, taskId);
});

test('public API blocks disabled reviews, tickets and human support before writing', async () => {
  const request = { headers: { get: () => null }, json: async () => ({ widgetKey: 'widget', sessionId: 'session', title: 'Help', description: 'Question', visitorName: 'Ada', rating: 5, text: 'Thanks' }) };
  for (const [name, settings] of [
    ['feedback', { reviewsEnabled: false }],
    ['tasks', { tasksEnabled: true, ticket: { mode: 'off' } }],
    ['tasks', { ticket: { mode: 'always', allowVisitorCreation: false } }],
    ['support', { ticket: { mode: 'off' } }],
  ]) {
    const response = await route(name, settings).POST(request);
    assert.equal(response.status, 403, `${name}: ${JSON.stringify(settings)}`);
  }
});

test('visitor tickets are stored in the owner business task collection with contact details', async () => {
  const writes = [];
  const request = { headers: { get: () => null }, json: async () => ({ widgetKey: 'widget', sessionId: 'session', title: 'Help', description: 'Question', visitorName: 'Ada', visitorEmail: 'ada@example.com', visitorPhone: '+4712345678' }) };
  const response = await route('tasks', { ticket: { mode: 'always' } }, {}, writes).POST(request);
  assert.equal(response.body.success, true);
  const saved = writes.find(item => item.path === 'businesses/business/supportTasks/task-1');
  assert.ok(saved);
  assert.equal(saved.data.businessId, 'business');
  assert.equal(saved.data.widgetKey, 'widget');
  assert.equal(saved.data.visitorEmail, 'ada@example.com');
  assert.equal(saved.data.visitorPhone, '+4712345678');
});

test('ticket API enforces required contact fields independently of the client', async () => {
  const request = { headers: { get: () => null }, json: async () => ({ widgetKey: 'widget', sessionId: 'session', title: 'Help', description: 'Question', visitorName: 'Ada' }) };
  const response = await route('tasks', { ticket: { mode: 'always' }, contactForm: { requireEmail: true } }).POST(request);
  assert.equal(response.status, 400);
  assert.match(response.body.error, /email/);
});

test('review form requires an explicit request or acceptance of the latest offer', () => {
  const file = new URL('../src/app/api/widget/chat/route.ts', import.meta.url);
  const source = ts.createSourceFile('chat.ts', fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const names = ['didAssistantOfferFeedback', 'isAffirmativeReply'];
  const functions = source.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text)).map(node => node.getText(source)).join('\n');
  const js = ts.transpileModule(functions, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  const consent = vm.runInNewContext(js + '\n(message, history) => requestsReview(message) || (didAssistantOfferFeedback(history) && isAffirmativeReply(message))', { requestsReview });
  const offer = [{ role: 'assistant', text: 'Vil du gi en anmeldelse?' }];
  assert.equal(consent('Ja takk!', offer), true);
  assert.equal(consent('Nei takk', offer), false);
  assert.equal(consent('Jeg vil ikke gi en anmeldelse', offer), false);
  assert.equal(consent('Takk for hjelpen', []), false);
  assert.equal(consent('Yes', [{ role: 'assistant', text: 'Do you need more help?' }]), false);
  assert.equal(consent('I want to leave a review', []), true);
});

test('ticket submission and support navigation do not trigger feedback actions', () => {
  const source = ts.createSourceFile('widget.js', exportedScript(), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let bind;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'bindWidgetActions') bind = node.getText(source); ts.forEachChild(node, visit); }
  visit(source);
  const listeners = {}; const calls = [];
  const state = { activePanel: 'tasks', feedbackOpen: false };
  const context = { widgetActionsBound: false, state, switchChannel: channel => { state.activePanel = channel; },
    mount: { addEventListener: (name, fn) => { listeners[name] = fn; }, querySelector: () => null },
    focusComposerInput: () => calls.push('focus'), loadTasks: () => calls.push('load'),
    submitTask: () => calls.push('ticket'), submitFeedback: () => calls.push('feedback'), render: () => calls.push('render'),
  };
  vm.runInNewContext(`(${bind})()`, context);
  function click(classes, panel) {
    const button = { classList: { contains: name => classes.includes(name) }, hasAttribute: name => name === 'data-widget-panel' && !!panel, getAttribute: () => panel, closest: () => null };
    listeners.click({ target: { closest: () => button } });
  }
  click(['widget-feedback-primary', 'widget-task-submit']);
  assert.deepEqual(calls, ['ticket']);
  click(['widget-feedback-secondary'], 'chats');
  assert.equal(state.activePanel, 'chats');
  assert.deepEqual(calls, ['ticket', 'render', 'focus']);
  // Help must open even before a visitor has a stored session to load.
  click(['widget-support-link'], 'tasks');
  assert.equal(state.activePanel, 'tasks');
  assert.deepEqual(calls.slice(-2), ['render', 'load']);
});

test('the installed widget localizes fields and offers languages behind an icon', () => {
  const source = ts.createSourceFile('widget.js', exportedScript(), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const functions = {};
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name) functions[node.name.text] = node.getText(source); ts.forEachChild(node, visit); }
  visit(source);
  const textNode = { textContent: 'Contact information', parentElement: { closest: () => null } };
  const mount = { querySelectorAll: () => [], lang: '' };
  const context = {
    state: { uiLanguage: 'no', translations: {} }, mount, NodeFilter: { SHOW_TEXT: 4 },
    document: { createTreeWalker: () => { let seen = false; return { nextNode() { if (seen) return null; seen = true; return textNode; } }; } },
    builtinTranslations: getBuiltinWidgetTranslations, builtinTranslationCache: {},
    languageNames: { no: 'Norsk', en: 'English' },
    getLanguages: () => ({ enabled: true, allowed: ['no', 'en'] }), escapeHtml: String,
  };
  context.uiText = vm.runInNewContext(`(${functions.uiText})`, context);
  const translate = vm.runInNewContext(`(${functions.translateRenderedCopy})`, context);
  translate(); assert.equal(textNode.textContent, 'Kontaktinformasjon');
  translate(); assert.equal(textNode.textContent, 'Kontaktinformasjon');
  context.state.uiLanguage = 'en'; translate(); assert.equal(textNode.textContent, 'Contact information');
  const picker = vm.runInNewContext(`(${functions.languageSelectorMarkup})`, context)();
  assert.match(picker, /widget-language-picker/); assert.match(picker, /<svg/);
  assert.match(picker, /data-widget-language="no"/); assert.match(picker, /data-widget-language="en" aria-pressed="true"/);
});


test('contact navigation follows support settings without exposing a second chat tab', () => {
  const onDemand = resolveWidgetFlow({ ticket: { mode: 'on-demand' } });
  assert.equal(showWidgetSupportShortcut(onDemand), false);
  assert.equal(showWidgetSupportShortcut(onDemand, { hasConversation: true }), true);
  assert.equal(showWidgetSupportShortcut(onDemand, { supportStatus: 'needs-human' }), true);
  assert.equal(showWidgetSupportShortcut(onDemand, { taskCount: 1 }), true);
  assert.equal(showWidgetSupportShortcut(resolveWidgetFlow({ ticket: { mode: 'always' } })), true);
  for (const disabled of [resolveWidgetFlow({ ticket: { mode: 'off' } }), resolveWidgetFlow({ ticket: { mode: 'always' } }, { humanSupportEnabled: false })]) {
    assert.equal(showWidgetSupportShortcut(disabled, { hasConversation: true, taskCount: 1, supportStatus: 'open', preview: true }), false);
  }
  const teamOnly = resolveWidgetFlow({ ticket: { mode: 'on-demand', allowVisitorCreation: false } });
  assert.equal(showWidgetSupportShortcut(teamOnly, { hasConversation: true }), false);
  assert.equal(showWidgetSupportShortcut(teamOnly, { taskCount: 1 }), true);
});

test('missing human-support records preserve AI messages in the React widget', async () => {
  const source = ts.createSourceFile('LiveChatWidget.tsx', fs.readFileSync(new URL('../src/components/chat/LiveChatWidget.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let sync;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'syncSupportChat') sync = node.getText(source); ts.forEachChild(node, visit); }
  visit(source);
  let messages = [{ id: 'ai', text: 'Existing answer' }];
  let supportMessages = [];
  let response = { status: 'none', messages: [] };
  const context = {
    active: true, sendLockRef: { current: false }, supportSnapshotRef: { current: '' },
    pollInFlight: false, nextPollAt: 0, pollingStatus: 'none', isOpen: true, document: { hidden: false },
    widgetKey: 'widget', sessionId: 'session', supportSessionId: 'support-session', fingerprintLight: '', console,
    ensureEmbedToken: async () => 'token', fetch: async () => ({ ok: true, json: async () => response }),
    setSupportChatStatus: () => {}, setSupportTypingAt: () => {},
    setMessages: value => { messages = value; }, setSupportMessages: value => { supportMessages = value; }, toWidgetMessage: value => value,
  };
  const js = ts.transpileModule(`(${sync})`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  const run = vm.runInNewContext(js, context);
  context.pollInFlight = true;
  await run(); assert.equal(context.pollInFlight, true, 'skipping a concurrent poll must retain its lock');
  context.pollInFlight = false;
  await run(); assert.equal(messages[0].text, 'Existing answer');
  response = { status: 'open', messages: [{ id: 'human', role: 'support', text: 'Team reply' }] };
  context.nextPollAt = 0;
  await run(); assert.equal(supportMessages[0].text, 'Team reply'); assert.equal(messages[0].text, 'Existing answer');
  context.document.hidden = true; context.nextPollAt = 0;
  response = { status: 'open', messages: [{ id: 'later', text: 'Hidden reply' }] };
  await run(); assert.equal(supportMessages[0].text, 'Team reply'); assert.equal(messages[0].text, 'Existing answer');
});

test('help cards never inject examples, and empty draft options stay empty', () => {
  const { defaultConversationCards, getPreviewConversationCards, normalizeConversationCards } = loadFunctions('../src/lib/conversation-cards.ts');
  assert.equal(defaultConversationCards.length, 0);
  for (const input of [null, undefined, []]) assert.equal(getPreviewConversationCards(input).length, 0);
  const cards = normalizeConversationCards([{ id: 'hours', title: 'Åpningstider', description: '', options: [{ label: '', prompt: '' }] }]);
  assert.equal(cards[0].options.length, 0);
  assert.equal(cards[0].description, '');
  assert.equal(normalizeConversationCards([null, { title: '', description: '', options: [] }]).length, 0);
});

test('old Common examples are removed without discarding configured questions', () => {
  const { normalizeConversationCards, getConversationCardAction } = loadFunctions('../src/lib/conversation-cards.ts');
  const legacy = { id: 'hours', title: 'Åpningstider', description: 'Common', options: [
    { label: 'Opening hours', prompt: 'What are your opening hours?' },
    { label: 'Prices', prompt: 'Can you tell me your prices?' },
    { label: 'Contact', prompt: 'How can I contact you?' },
  ] };
  const cleaned = normalizeConversationCards([legacy])[0];
  assert.equal(cleaned.description, ''); assert.equal(cleaned.options.length, 0);
  assert.equal(getConversationCardAction(cleaned).prompt, 'Åpningstider');
  assert.deepEqual(JSON.parse(JSON.stringify(normalizeConversationCards([cleaned])[0])), JSON.parse(JSON.stringify(cleaned)));
  assert.equal(legacy.options.length, 3, 'normalization must not mutate stored or editor data');
  legacy.options[1].prompt = 'Hva koster en hårklipp hos oss?';
  assert.equal(normalizeConversationCards([legacy])[0].options.length, 3);
});

test('simple cards send the configured question and multi-choice cards open only their own menu', () => {
  const { normalizeConversationCards, getConversationCardAction } = loadFunctions('../src/lib/conversation-cards.ts');
  const [direct, single, menu] = normalizeConversationCards([
    { title: 'Åpningstider', options: [] },
    { title: 'Priser', options: [{ label: 'Se priser', prompt: 'Hva koster en hårklipp?' }] },
    { title: 'Avdelinger', options: [{ label: 'Oslo', prompt: 'Åpningstider i Oslo?' }, { label: 'Bergen', prompt: 'Åpningstider i Bergen?' }] },
  ]);
  assert.equal(getConversationCardAction(direct).prompt, 'Åpningstider');
  assert.equal(getConversationCardAction(single).prompt, 'Hva koster en hårklipp?');
  assert.equal(getConversationCardAction(menu).type, 'menu');
  assert.equal(menu.options.length, 2);
});

test('public config and the installed widget use the same normalized cards as the panel', () => {
  const helpers = loadFunctions('../src/lib/conversation-cards.ts');
  const config = { conversationCardsEnabled: true, conversationCardsLimit: 4, conversationCards: [{ id: 'hours', title: 'Åpningstider', description: '', options: [] }, { id: 'blank', title: '', options: [] }] };
  const source = ts.createSourceFile('widget.ts', fs.readFileSync(new URL('../src/lib/widget.server.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const fn = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'toPublicAssistantConfig');
  const context = { ...helpers };
  vm.runInNewContext(ts.transpileModule(fn.getText(source).replace('export ', '') + '\nthis.toPublic = toPublicAssistantConfig;', { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText, context);
  const publicConfig = context.toPublic(config);
  assert.deepEqual(JSON.parse(JSON.stringify(publicConfig.conversationCards)), JSON.parse(JSON.stringify(helpers.normalizeConversationCards(config.conversationCards))));
  const script = ts.createSourceFile('widget.js', exportedScript(), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let getCards;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'getConversationCards') getCards = node.getText(script); ts.forEachChild(node, visit); }
  visit(script);
  const embedded = vm.runInNewContext(`(${getCards})`, { getAssistantConfig: () => publicConfig, normalizeCards: helpers.normalizeConversationCards });
  assert.deepEqual(JSON.parse(JSON.stringify(embedded({}))), JSON.parse(JSON.stringify(publicConfig.conversationCards)));
  publicConfig.conversationCardsEnabled = false;
  assert.equal(embedded({}).length, 0);
});
