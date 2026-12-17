// Short touch screens need the same layout when the phone rotates.
export const widgetMobileQuery = '(max-width: 640px), (pointer: coarse) and (max-width: 1024px) and (max-height: 540px)';

// Self-contained so the exported shadow-DOM widget runs this exact controller.
export function installWidgetMobileViewport(root, query = widgetMobileQuery) {
  let open = false;
  let frame = 0;
  let locked = false;
  const viewport = window.visualViewport;
  const media = window.matchMedia(query);
  const documentRoot = document.documentElement;
  const lockKey = '__vintraMobileScrollLock';
  let touchY = 0;
  function touchStart(event) { touchY = event.touches[0]?.clientY || 0; }
  function touchMove(event) {
    if (!locked || event.touches.length !== 1) return;
    const nextY = event.touches[0].clientY;
    const delta = touchY - nextY;
    touchY = nextY;
    const path = event.composedPath();
    const widgetIndex = path.findIndex(node => node?.classList?.contains('widget-mobile-fullscreen'));
    // iOS can chain a gesture to the host page even when body overflow is hidden.
    // Allow only scrollable surfaces inside the open widget, in their scroll range.
    const canScroll = widgetIndex >= 0 && path.slice(0, widgetIndex).some(node => {
      if (!node?.classList || node.scrollHeight <= node.clientHeight + 1) return false;
      if (!/(auto|scroll)/.test(window.getComputedStyle(node).overflowY)) return false;
      return delta > 0 ? node.scrollTop + node.clientHeight < node.scrollHeight - 1 : node.scrollTop > 0;
    });
    if (!canScroll && event.cancelable) event.preventDefault();
  }
  function keepPageStill() {
    if (locked && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
  }
  function setStyle(style, property, value, priority = '') {
    if (style.setProperty) style.setProperty(property, value, priority);
    else style[property] = value;
  }
  document.addEventListener('touchstart', touchStart, { passive: true });
  document.addEventListener('touchmove', touchMove, { passive: false });
  window.addEventListener('scroll', keepPageStill, { passive: true });
  let activeField = null;
  let lastField = null;
  let lastHeight = 0;
  let fullHeight = window.innerHeight;
  function focusChanged(event) {
    const target = event.composedPath()[0];
    if (!target?.matches?.('textarea, input, [contenteditable="true"]')) return;
    activeField = event.type === 'focusin' ? target : null;
    schedule();
  }
  function revealField(target) {
    const body = target.closest?.('.chat-body');
    if (!body) return;
    const bounds = body.getBoundingClientRect();
    const field = target.getBoundingClientRect();
    const pad = 8;
    if (field.top < bounds.top + pad || field.height + pad * 2 > bounds.height) {
      body.scrollTop += field.top - bounds.top - pad;
    } else if (field.bottom > bounds.bottom - pad) {
      body.scrollTop += field.bottom - bounds.bottom + pad;
    }
  }
  root.addEventListener('focusin', focusChanged);
  root.addEventListener('focusout', focusChanged);

  function release() {
    if (!locked) return;
    locked = false;
    const lock = document[lockKey];
    if (!lock || --lock.count > 0) return;
    for (const [property, value] of Object.entries(lock.body)) setStyle(document.body.style, property, value, lock.priorities[property]);
    setStyle(documentRoot.style, 'overflow', lock.overflow, lock.overflowPriority);
    setStyle(documentRoot.style, 'overscroll-behavior', lock.overscroll, lock.overscrollPriority);
    delete document[lockKey];
    const behavior = documentRoot.style.scrollBehavior;
    documentRoot.style.scrollBehavior = 'auto';
    window.scrollTo(lock.x, lock.y);
    documentRoot.style.scrollBehavior = behavior;
  }

  function sync() {
    frame = 0;
    const fullscreen = open && media.matches;
    root.classList.toggle('widget-mobile-fullscreen', fullscreen);
    if (!fullscreen) {
      root.classList.remove('widget-keyboard-open');
      root.classList.remove('widget-short-screen');
      root.classList.remove('widget-low-height');
      activeField = lastField = null;
      release();
      return;
    }
    if (!locked) {
      let lock = document[lockKey];
      if (!lock) {
        const body = {};
        const priorities = {};
        for (const property of ['position', 'top', 'left', 'width', 'overflow']) body[property] = document.body.style[property];
        for (const property of Object.keys(body)) priorities[property] = document.body.style.getPropertyPriority?.(property) || '';
        lock = document[lockKey] = { count: 0, body, priorities, x: window.scrollX, y: window.scrollY,
          overflow: documentRoot.style.overflow, overscroll: documentRoot.style.overscrollBehavior,
          overflowPriority: documentRoot.style.getPropertyPriority?.('overflow') || '',
          overscrollPriority: documentRoot.style.getPropertyPriority?.('overscroll-behavior') || '' };
        for (const [property, value] of Object.entries({ position: 'fixed', top: -lock.y + 'px', left: -lock.x + 'px', width: '100%', overflow: 'hidden' })) setStyle(document.body.style, property, value, 'important');
        setStyle(documentRoot.style, 'overflow', 'hidden', 'important');
        setStyle(documentRoot.style, 'overscroll-behavior', 'none', 'important');
      }
      lock.count++;
      locked = true;
      keepPageStill();
    }
    const visibleHeight = viewport?.height || window.innerHeight;
    // The installed widget lives in a shadow root. On the page itself the
    // active element is the host, not the input that needs to be revealed.
    const current = root.getRootNode?.().activeElement;
    const focused = current && root.contains(current) && current.matches('input, textarea, [contenteditable="true"]')
      ? current : activeField;
    if (!focused) fullHeight = Math.max(window.innerHeight, visibleHeight);
    // Keyboard chrome is already excluded by VisualViewport; never subtract it again.
    const keyboardOpen = Boolean(focused && fullHeight - visibleHeight > 120);
    root.classList.toggle('widget-keyboard-open', keyboardOpen);
    root.classList.toggle('widget-short-screen', visibleHeight <= 440);
    root.classList.toggle('widget-low-height', visibleHeight < 250);
    // Use the visible height exactly once: no extra keyboard bottom offset.
    root.style.setProperty('--widget-visual-height', visibleHeight + 'px');
    root.style.setProperty('--widget-visual-top', (viewport?.offsetTop || 0) + 'px');
    if (focused && (focused !== lastField || lastHeight !== visibleHeight)) revealField(focused);
    lastField = focused;
    lastHeight = visibleHeight;
  }
  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(sync);
  }
  window.addEventListener('resize', schedule);
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  media.addEventListener('change', schedule);
  return {
    setOpen(value) { open = value; sync(); },
    destroy() {
      document.removeEventListener('touchstart', touchStart);
      document.removeEventListener('touchmove', touchMove);
      window.removeEventListener('scroll', keepPageStill);
      root.removeEventListener('focusin', focusChanged);
      root.removeEventListener('focusout', focusChanged);
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
      media.removeEventListener('change', schedule);
      root.classList.remove('widget-mobile-fullscreen');
      root.classList.remove('widget-keyboard-open');
      root.classList.remove('widget-short-screen');
      root.classList.remove('widget-low-height');
      release();
    },
  };
}

// Shared by the standalone script and React. Keep scrolling inside the widget.
export function createWidgetMessageScroll() {
  let body = null;
  let thread = null;
  let lastKey = '';
  let pinned = true;
  function onScroll() {
    pinned = body.scrollHeight - body.clientHeight - body.scrollTop < 64;
  }
  function follow() {
    if (body && thread && pinned) body.scrollTop = body.scrollHeight;
  }
  const observer = new ResizeObserver(follow);
  function reset() {
    observer.disconnect();
    body?.removeEventListener('scroll', onScroll);
    body = thread = null;
    lastKey = '';
  }
  function sync(nextBody, panel, messageId, count) {
    const conversation = panel === 'chats' || panel === 'support';
    const nextThread = conversation && count ? nextBody?.querySelector('.widget-message-thread') : null;
    if (nextBody !== body || nextThread !== thread) {
      reset();
      body = nextBody;
      thread = nextThread;
      if (body && thread) {
        body.addEventListener('scroll', onScroll, { passive: true });
        // Watch the content too. Images and fonts can grow after a reply arrives.
        observer.observe(body);
        observer.observe(thread);
      }
    }
    if (!body) return;
    const key = thread ? panel + ':' + count + ':' + messageId : panel;
    if (key === lastKey) return;
    lastKey = key;
    pinned = true;
    if (thread) follow();
    else body.scrollTop = 0;
  }
  return { sync, reset };
}

export function shouldAnimateWidgetLauncher(open, hasOpened, unread, waiting) {
  return Boolean(!open && !waiting && (!hasOpened || unread));
}

// Keep the composer DOM node connected during polling/replies. Replacing the
// focused textarea dismisses and reopens the mobile keyboard on every render.
export function patchWidgetMarkup(root, html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  function patch(parent, desired) {
    const children = Array.from(desired.childNodes);
    children.forEach((next, index) => {
      const current = parent.childNodes[index];
      if (!current) { parent.appendChild(next.cloneNode(true)); return; }
      if (current.nodeType !== next.nodeType || current.nodeName !== next.nodeName) {
        parent.replaceChild(next.cloneNode(true), current);
        return;
      }
      if (current.nodeType === 3) {
        if (current.textContent !== next.textContent) current.textContent = next.textContent;
        return;
      }
      if (current.nodeType !== 1) return;
      for (const attribute of Array.from(current.attributes)) {
        if (!next.hasAttribute(attribute.name)) current.removeAttribute(attribute.name);
      }
      for (const attribute of Array.from(next.attributes)) {
        if (current.getAttribute(attribute.name) !== attribute.value) current.setAttribute(attribute.name, attribute.value);
      }
      if (current.nodeName === 'TEXTAREA' || current.nodeName === 'INPUT') {
        const value = next.nodeName === 'TEXTAREA' ? next.textContent : next.getAttribute('value') || '';
        if (current.value !== value) current.value = value;
      } else patch(current, next);
    });
    while (parent.childNodes.length > children.length) parent.lastChild.remove();
  }
  patch(root, template.content);
}
