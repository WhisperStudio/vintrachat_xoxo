import { WIDGET_FONTS } from '@/lib/widget-fonts'
import { getWidgetChannels, normalizeChannelPlacement, safeMascotUrl } from '@/lib/widget-channels.mjs'
import { getConversationCardAction, normalizeConversationCards } from '@/lib/conversation-cards'
import { getBuiltinWidgetTranslations } from '@/lib/widget-builtin-translations.mjs'
import { supportCopy, supportMessageText } from '@/lib/widget-support-copy.mjs'
import { getWidgetPageStyle, getContextualWidgetSuggestions, resolveWidgetFlow, showWidgetSupportShortcut, validateWidgetContact } from '@/lib/widget-flow.mjs'
import { getWidgetMotionClasses } from '@/lib/widget-motion'
import { getMessageSurfaceClasses, getSurfaceClasses } from '@/lib/surface-design'
import { createLauncherArtwork } from '@/lib/launcher-design'
﻿import { NextRequest } from 'next/server'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { WIDGET_THEME_CLASS, WIDGET_THEME_VARS } from '@/components/chat/widgetDesign'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { WIDGET_ICON_ALIAS_MAP, WIDGET_ICON_OPTIONS, renderWidgetIcon } from '@/lib/widget-icons'
import { getBusinessByWidgetKey } from '@/lib/widget.server'
import { isWidgetOriginPermitted } from '@/lib/widget-security'
import { createWidgetMessageScroll, installWidgetMobileViewport, shouldAnimateWidgetLauncher, patchWidgetMarkup, widgetMobileQuery } from '@/lib/widget-mobile.mjs'
import { ORB_ICON_SVG } from '@/components/chat/OrbIcon'
import { siteConfig } from '@/lib/site-config'

function serializeForJs(value: unknown) {
  return JSON.stringify(value)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function toKebabCase(value: string) {
  return value.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`)
}

const SVG_ATTRIBUTE_NAME_MAP: Record<string, string> = {
  className: 'class',
  viewBox: 'viewBox',
  preserveAspectRatio: 'preserveAspectRatio',
  strokeWidth: 'stroke-width',
  strokeLinecap: 'stroke-linecap',
  strokeLinejoin: 'stroke-linejoin',
  strokeMiterlimit: 'stroke-miterlimit',
  fillRule: 'fill-rule',
  clipRule: 'clip-rule',
  clipPath: 'clip-path',
  stopColor: 'stop-color',
  stopOpacity: 'stop-opacity',
  floodColor: 'flood-color',
  floodOpacity: 'flood-opacity',
  colorInterpolationFilters: 'color-interpolation-filters',
  shapeRendering: 'shape-rendering',
  textAnchor: 'text-anchor',
  dominantBaseline: 'dominant-baseline',
  markerStart: 'marker-start',
  markerMid: 'marker-mid',
  markerEnd: 'marker-end',
  xlinkHref: 'xlink:href',
  tabIndex: 'tabindex',
}

function getMarkupAttributeName(key: string) {
  if (SVG_ATTRIBUTE_NAME_MAP[key]) return SVG_ATTRIBUTE_NAME_MAP[key]
  if (key.startsWith('aria-') || key.startsWith('data-')) return key
  return toKebabCase(key)
}

function renderStyleAttribute(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ''

  return Object.entries(value as Record<string, unknown>)
    .filter(([, styleValue]) => styleValue !== undefined && styleValue !== null && styleValue !== '')
    .map(([styleName, styleValue]) => `${toKebabCase(styleName)}:${String(styleValue)}`)
    .join(';')
}

function renderAttributes(attributes: Record<string, unknown>) {
  return Object.entries(attributes)
    .filter(([key, value]) => {
      if (key === 'children' || key === 'key' || key === 'ref' || value === undefined || value === null) {
        return false
      }
      return value !== false || key === 'focusable' || key.startsWith('aria-')
    })
    .map(([key, value]) => {
      const attributeName = getMarkupAttributeName(key)
      const attributeValue = key === 'style' ? renderStyleAttribute(value) : value
      if (attributeValue === '') return ''
      if (attributeValue === true) return attributeName
      return `${attributeName}="${escapeHtml(attributeValue)}"`
    })
    .filter(Boolean)
    .join(' ')
}

function renderIconBaseToMarkup(props: Record<string, unknown>) {
  const { attr, size, title, children, ...svgProps } = props
  const inheritedAttributes = attr && typeof attr === 'object' && !Array.isArray(attr)
    ? (attr as Record<string, unknown>)
    : {}

  const attributes = {
    stroke: 'currentColor',
    fill: 'currentColor',
    strokeWidth: '0',
    ...inheritedAttributes,
    ...svgProps,
    width: '100%',
    height: '100%',
    focusable: false,
    xmlns: 'http://www.w3.org/2000/svg',
    preserveAspectRatio: 'xMidYMid meet',
  }
  const titleMarkup = title ? `<title>${escapeHtml(title)}</title>` : ''
  const renderedAttributes = renderAttributes(attributes)

  return `<svg ${renderedAttributes}>${titleMarkup}${renderNodeToMarkup(children as ReactNode)}</svg>`
}

function renderNodeToMarkup(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return ''
  }

  if (typeof node === 'string' || typeof node === 'number') {
    return escapeHtml(node)
  }

  if (Array.isArray(node)) {
    return node.map((child) => renderNodeToMarkup(child)).join('')
  }

  if (!isValidElement(node)) {
    return ''
  }

  const { type, props } = node as ReactElement<Record<string, unknown>, any>
  const elementProps = props || {}

  if (typeof type === 'function') {
    if (type.name === 'IconBase') {
      return renderIconBaseToMarkup(elementProps)
    }

    const Component = type as (props: Record<string, unknown>) => ReactNode
    return renderNodeToMarkup(Component(elementProps))
  }

  if (typeof type !== 'string') {
    return ''
  }

  const children = 'children' in elementProps ? renderNodeToMarkup(elementProps.children as ReactNode) : ''
  const attributes = renderAttributes(elementProps)
  const openTag = attributes ? `<${type} ${attributes}>` : `<${type}>`
  return `${openTag}${children}</${type}>`
}

const WIDGET_ICON_MARKUP_BY_KEY = Object.fromEntries(
  WIDGET_ICON_OPTIONS.map((option) => {
    const icon = renderWidgetIcon(option.key, { 'aria-hidden': true, focusable: false })
    return [option.key, icon ? renderNodeToMarkup(icon) : '']
  })
)

const widgetFontStyles = readFileSync(join(process.cwd(), 'src/app/fonts.css'), 'utf8')

const widgetStyles = `
:host {
  all: initial;
  --vintra-viewport-height: 100vh;
  --vintra-viewport-width: 100vw;
  --vintra-keyboard-offset: 0px;
  --widget-keyboard-offset: 0px;
  position: fixed;
  inset: 0;
  z-index: 10000;
  pointer-events: none;
  display: block;
  visibility: visible;
  opacity: 1;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

.vintra-widget .chat-content { position: relative; }
.vintra-widget .chat-header-back {
  display:grid;
  place-items:center;
  flex:0 0 38px;
  width:38px;
  height:38px;
  padding:0;
  border:1px solid color-mix(in srgb,var(--chat-primary,#285f86) 20%,transparent);
  border-radius:50%;
  background:color-mix(in srgb,var(--chat-primary,#285f86) 10%,var(--chat-bg,#fff));
  color:var(--chat-primary,#285f86);
  cursor:pointer;
}
.vintra-widget .chat-header-back svg { width:20px; height:20px; }
.vintra-widget .close-btn > svg { width:24px !important; height:24px !important; min-width:24px; min-height:24px; }
.vintra-widget .widget-faq-suggestions { display:flex; flex-wrap:wrap; align-items:flex-start; gap:8px; padding:10px; border:1px solid color-mix(in srgb,var(--chat-primary,#285f86) 16%,transparent); border-radius:14px; background:color-mix(in srgb,var(--chat-primary,#285f86) 5%,var(--chat-bg,#fff)); }
.vintra-widget .widget-faq-suggestions__title { flex:0 0 100%; color:var(--chat-text,#19354a); font-size:11px; font-weight:700; }
.vintra-widget .widget-faq-chip {
  flex:0 1 auto;
  padding:8px 12px;
  border:1px solid color-mix(in srgb,var(--chat-primary,#285f86) 24%,transparent);
  border-radius:999px;
  background:var(--chat-bg,#fff);
  color:var(--chat-text,#19354a);
  font:inherit;
  font-size:12px;
  cursor:pointer;
}
.vintra-widget .widget-faq-chip:hover { border-color:var(--chat-primary,#285f86); }
.vintra-widget .widget-panel-page { display:flex; flex-direction:column; gap:12px; min-height:100%; }
.vintra-widget .widget-task-list { display:flex; flex-direction:column; gap:10px; }
.vintra-widget .widget-task-card {
  padding:12px;
  border:1px solid color-mix(in srgb,var(--chat-primary,#285f86) 16%,transparent);
  border-radius:14px;
  background:var(--chat-bg,#fff);
  color:var(--chat-text,#19354a);
}
.vintra-widget .widget-task-card__top,
.vintra-widget .widget-task-card__meta { display:flex; justify-content:space-between; align-items:center; gap:10px; }
.vintra-widget .widget-task-card p { margin:8px 0; color:var(--chat-text,#19354a); }
.vintra-widget .widget-task-card__meta,
.vintra-widget .widget-panel-empty,
.vintra-widget .widget-panel-inline-note { color:var(--chat-text,#475569); opacity:.8; font-size:12px; }
.vintra-widget .widget-task-badge { padding:3px 8px; border-radius:999px; background:color-mix(in srgb,var(--chat-primary,#285f86) 12%,var(--chat-bg,#fff)); color:var(--chat-primary,#285f86); font-size:11px; }
.vintra-widget .widget-feedback-overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  overflow: auto;
  background: var(--chat-bg, #fff);
  color: var(--chat-text, #0f172a);
}
.vintra-widget .widget-feedback-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  min-height: 100%;
  padding: 22px;
  border-radius: inherit;
  background: var(--chat-bg, #fff);
}
.vintra-widget .widget-feedback-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.vintra-widget .widget-feedback-header h4 { margin: 0; color: var(--chat-text, #0f172a); font-size: 1.05rem; }
.vintra-widget .widget-feedback-header p { margin: 5px 0 0; color: var(--chat-text, #475569); opacity: .8; }
.vintra-widget .widget-feedback-close {
  display: grid;
  place-items: center;
  flex: 0 0 38px;
  width: 38px;
  height: 38px;
  border: 1px solid color-mix(in srgb,var(--chat-primary,#285f86) 20%,transparent);
  border-radius: 50%;
  background: color-mix(in srgb,var(--chat-primary,#285f86) 10%,var(--chat-bg,#fff));
  color: var(--chat-primary,#285f86);
  cursor: pointer;
}
.vintra-widget .widget-feedback-rating { display: flex; gap: 6px; }
.vintra-widget .widget-feedback-star {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--chat-border,#dce6ed);
  border-radius: 10px;
  background: var(--chat-bg,#fff);
  color: #d89c16;
  cursor: pointer;
}
.vintra-widget .widget-feedback-field { display: grid; gap: 6px; color: var(--chat-text,#19354a); }
.vintra-widget .widget-feedback-field span { font-size: .85rem; font-weight: 700; }
.vintra-widget .widget-feedback-field input,
.vintra-widget .widget-feedback-field textarea {
  width: 100%;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb,var(--chat-primary,#285f86) 24%,transparent);
  border-radius: 12px;
  background: var(--chat-bg,#fff);
  color: var(--chat-text,#19354a);
}
.vintra-widget .widget-feedback-field textarea { min-height: 120px; resize: vertical; }
.vintra-widget .widget-feedback-field :is(input,textarea):focus {
  outline: none;
  border-color: var(--chat-primary,#285f86);
  box-shadow: 0 0 0 3px color-mix(in srgb,var(--chat-primary,#285f86) 14%,transparent);
}
.vintra-widget .widget-feedback-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: auto; }
.vintra-widget .widget-feedback-primary,
.vintra-widget .widget-feedback-secondary {
  min-height: 42px;
  padding: 10px 16px;
  border: 0;
  border-radius: 999px;
  font-weight: 700;
  cursor: pointer;
}
.vintra-widget .widget-feedback-primary { background: var(--chat-primary,#285f86); color: var(--chat-on-primary,#fff); }
.vintra-widget .widget-feedback-secondary { background: color-mix(in srgb,var(--chat-primary,#285f86) 10%,var(--chat-bg,#fff)); color: var(--chat-primary,#285f86); }
.vintra-widget .widget-feedback-primary:disabled,
.vintra-widget .widget-feedback-secondary:disabled { opacity: .6; cursor: not-allowed; }
.vintra-widget .widget-handoff-overlay {
  position:absolute;
  inset:0;
  z-index:20;
  display:flex;
  overflow:auto;
  background:var(--chat-bg,#fff);
  color:var(--chat-text,#19354a);
}
.vintra-widget .widget-handoff-card {
  display:flex;
  flex-direction:column;
  gap:16px;
  width:100%;
  min-height:100%;
  padding:22px;
  border-radius:inherit;
  background:var(--chat-bg,#fff);
}
.vintra-widget .widget-handoff-header { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
.vintra-widget .widget-handoff-header h4 { margin:0; color:var(--chat-text,#19354a); }
.vintra-widget .widget-handoff-header p { margin:5px 0 0; color:var(--chat-text,#475569); opacity:.8; }
.vintra-widget .widget-handoff-close {
  display:grid;
  place-items:center;
  flex:0 0 38px;
  width:38px;
  height:38px;
  border:1px solid color-mix(in srgb,var(--chat-primary,#285f86) 20%,transparent);
  border-radius:50%;
  background:color-mix(in srgb,var(--chat-primary,#285f86) 10%,var(--chat-bg,#fff));
  color:var(--chat-primary,#285f86);
  cursor:pointer;
}
.vintra-widget .widget-handoff-close svg { width:20px; height:20px; }
.vintra-widget .widget-handoff-grid { display:grid; gap:12px; }
.vintra-widget .widget-handoff-field { display:grid; gap:6px; color:var(--chat-text,#19354a); }
.vintra-widget .widget-handoff-field span { font-size:12px; font-weight:700; }
.vintra-widget .widget-handoff-field input {
  width:100%;
  padding:12px 14px;
  border:1px solid color-mix(in srgb,var(--chat-primary,#285f86) 24%,transparent);
  border-radius:12px;
  background:var(--chat-bg,#fff);
  color:var(--chat-text,#19354a);
}
.vintra-widget .widget-handoff-field input:focus { outline:none; border-color:var(--chat-primary,#285f86); box-shadow:0 0 0 3px color-mix(in srgb,var(--chat-primary,#285f86) 14%,transparent); }
.vintra-widget .widget-handoff-actions { display:flex; justify-content:flex-end; margin-top:auto; }
.vintra-widget .widget-handoff-submit { min-height:42px; padding:10px 16px; border:0; border-radius:999px; background:var(--chat-primary,#285f86); color:var(--chat-on-primary,#fff); font-weight:700; cursor:pointer; }
.vintra-widget .widget-handoff-submit:disabled { opacity:.6; cursor:not-allowed; }
.vintra-widget .chat-footer-row .widget-ticket-open {
  display: grid;
  place-items: center;
  flex: 0 0 46px;
  width: 46px;
  min-width: 46px;
  height: 48px;
  border: 1px solid color-mix(in srgb,var(--chat-primary,#285f86) 30%,transparent);
  border-radius: 14px;
  background: color-mix(in srgb,var(--chat-primary,#285f86) 10%,var(--chat-bg,#fff));
  color: var(--chat-primary,#285f86);
  font-size: 20px;
  cursor: pointer;
}
.vintra-widget .chat-footer-row .widget-ticket-open svg { width:20px; height:20px; }

.vintra-root {
  position: fixed;
  inset: auto 24px calc(24px + env(safe-area-inset-bottom, 0px)) auto;
  z-index: 10000;
  font-family: var(--widget-font, Inter, Arial, sans-serif);
  pointer-events: none;
  display: block;
  visibility: visible;
  opacity: 1;
}

.vintra-root.position-bottom-left {
  inset: auto auto calc(24px + env(safe-area-inset-bottom, 0px)) 24px;
}

.vintra-stack {
  position: relative;
  width: min(480px, calc(var(--vintra-viewport-width) - 32px));
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  pointer-events: none;
  isolation: isolate;
}

.vintra-root.position-bottom-left .vintra-stack {
  align-items: flex-start;
}

.vintra-stack > .chat-widget {
  z-index: 10000;
}

.vintra-root .chat-widget.open {
  width: min(480px, calc(var(--vintra-viewport-width) - 32px));
  min-width: min(420px, 100%);
  max-width: 480px;
}

.vintra-stack > .widget-icon {
  z-index: 10001;
}

.vintra-root.viewport-mobile {
  inset: auto 18px calc(24px + env(safe-area-inset-bottom, 0px)) auto;
}

.vintra-root.viewport-mobile.position-bottom-left {
  inset: auto auto calc(24px + env(safe-area-inset-bottom, 0px)) 18px;
}

.vintra-root.viewport-mobile.position-bottom-right {
  inset: auto 18px calc(24px + env(safe-area-inset-bottom, 0px)) auto;
}

.vintra-root.viewport-mobile .vintra-stack {
  width: auto;
  align-items: flex-end;
  gap: 10px;
}

.vintra-root.viewport-mobile.position-bottom-left .vintra-stack {
  align-items: flex-start;
}

.vintra-root.viewport-mobile .widget-icon {
  width: calc(58px * var(--widget-scale, 1));
  height: calc(58px * var(--widget-scale, 1));
  touch-action: manipulation;
  position: relative;
  right: auto;
  bottom: auto;
}

${readFileSync(join(process.cwd(), 'src/app/landings/auth/chatWidget/components/WidgetPreview.css'), 'utf8')}
${readFileSync(join(process.cwd(), 'src/app/landings/auth/chatWidget/components/WidgetExperience.css'), 'utf8')}

.vintra-stack > .chat-widget,
.vintra-root.viewport-mobile .chat-widget.open {
  z-index: 10002;
}

.vintra-stack > .widget-icon,
.vintra-root.viewport-mobile .widget-icon {
  z-index: 10001;
}

.vintra-stack > .widget-icon[aria-busy="true"] .widget-icon-inner {
  opacity: 0.35;
}

.vintra-stack .widget-launcher-spinner {
  z-index: 2;
  position: absolute;
  inset: 0;
  margin: auto;
  width: 20px;
  height: 20px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: vintra-loading 0.8s linear infinite;
}

@keyframes vintra-loading { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .vintra-stack .widget-launcher-spinner { animation: none; }
}

.vintra-root.viewport-mobile .chat-widget.open + .widget-icon {
  transform: translateY(6px) scale(0.9);
  opacity: 0.88;
}

.vintra-root.viewport-mobile.viewport-keyboard-open .widget-icon {
  opacity: 0;
  pointer-events: none;
}
`

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ widgetKey: string }> }
) {
  const { widgetKey } = await params

  if (!widgetKey) {
    return new Response('Missing widget key', { status: 400 })
  }

  const business = await getBusinessByWidgetKey(widgetKey)
  if (!business?.id || !business.chatWidgetConfig) {
    return new Response('Widget not found', { status: 404 })
  }

  const originCheck = isWidgetOriginPermitted(req, business.chatWidgetConfig.allowedDomains)
  if (!originCheck.allowed) {
    return new Response('Widget origin not allowed', {
      status: 403,
      headers: {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  }

  const origin = req.nextUrl.origin
  const debugMode = req.nextUrl.searchParams.get('debug') === '1'
  const forceOpen = req.nextUrl.searchParams.get('open') === '1'

  // Render only the launcher until the authenticated configuration arrives.
  const config = business.chatWidgetConfig
  const bubble = config.bubbleStyle
  const launcherConfig = {
    position: config.position,
    visibility: config.visibility,
    language: business.chatAssistantConfig?.localization?.defaultLanguage || 'no',
    colorTheme: config.colorTheme,
    appearance: { glassLookEnabled: config.appearance?.glassLookEnabled },
    widgetIcons: { launcherIcon: config.widgetIcons?.launcherIcon },
    bubbleStyle: bubble && {
      launcherPreset: bubble.launcherPreset,
      mascotUrl: bubble.launcherPreset === 'mascot' ? safeMascotUrl(bubble.mascotUrl) : undefined,
      launcherLabel: bubble.launcherLabel,
      showStatus: bubble.showStatus,
      iconChoice: bubble.iconChoice,
      orbStyle: bubble.iconChoice === 'orb' ? bubble.orbStyle : undefined,
      borderType: bubble.borderType,
      shape: bubble.shape,
      shadowType: bubble.shadowType,
      animationType: bubble.animationType,
      sizeType: bubble.sizeType,
    },
  }

  const script = `(function () {
  var getWidgetChannels = ${getWidgetChannels.toString()};
  var normalizeChannelPlacement = ${normalizeChannelPlacement.toString()};
  var safeMascotUrl = ${safeMascotUrl.toString()};
  var WIDGET_KEY = ${serializeForJs(widgetKey)};
  var ORIGIN = ${serializeForJs(origin)};
  var FONT_FAMILIES = ${serializeForJs(Object.fromEntries(WIDGET_FONTS.map(font => [font.id, font.family])))};
  var DEBUG_MODE = ${debugMode ? 'true' : 'false'};
  var FORCE_OPEN = ${forceOpen ? 'true' : 'false'};
  var GLOBAL_KEY = '__vintraWidgetLoaded__' + WIDGET_KEY;
  var SESSION_STORAGE_KEY = '__vintraWidgetSession__' + WIDGET_KEY;
  var SUPPORT_STATUS_STORAGE_KEY = '__vintraWidgetSupportStatus__' + WIDGET_KEY;
  var THEME_CLASS_BY_NAME = ${serializeForJs(WIDGET_THEME_CLASS)};
  var THEME_VARS_BY_NAME = ${serializeForJs(WIDGET_THEME_VARS)};
  var WIDGET_ICON_MARKUP_BY_KEY = ${serializeForJs(WIDGET_ICON_MARKUP_BY_KEY)};
  var WIDGET_ICON_ALIAS_BY_KEY = ${serializeForJs(WIDGET_ICON_ALIAS_MAP)};
  var SCRIPT_ELEMENT = document.currentScript || null;
  var APP_ORIGIN = normalizeAppOrigin(
    SCRIPT_ELEMENT && (
      SCRIPT_ELEMENT.getAttribute('data-vintra-app-origin') ||
      SCRIPT_ELEMENT.getAttribute('data-vintra-app-id') ||
      SCRIPT_ELEMENT.getAttribute('data-app-origin') ||
      SCRIPT_ELEMENT.getAttribute('data-app-id')
    )
  );

  if (window[GLOBAL_KEY]) return;
  window[GLOBAL_KEY] = true;

  var host = null;
  var shadowRoot = null;
  var mount = null;
  var mobileViewportController = null;
  var mobileQuery = ${serializeForJs(widgetMobileQuery)};
  var createMobileViewport = ${installWidgetMobileViewport.toString()};
  var shouldAnimateLauncher = ${shouldAnimateWidgetLauncher.toString()};
  var createLauncherArtwork = ${createLauncherArtwork.toString()};
  var getMessageSurfaceClasses = ${getMessageSurfaceClasses.toString()};
  var getSurfaceClasses = ${getSurfaceClasses.toString()};
  var getWidgetMotionClasses = ${getWidgetMotionClasses.toString()};
  var patchMarkup = ${patchWidgetMarkup.toString()};
  var messageScroll = (${createWidgetMessageScroll.toString()})();
  var viewportListenersBound = false;
  var EMBED_TOKEN = '';
  var CAPTCHA_TOKEN = '';
  var FINGERPRINT_LIGHT = buildFingerprintLight();

  function normalizeAppOrigin(value) {
    var raw = String(value || '').trim().toLowerCase().replace(/\\s+/g, '');
    if (!raw) return '';

    var appUrlMatch = raw.match(/^(app|mobile|ios|android):\\/\\/([^/?#]+)$/i);
    if (appUrlMatch) return 'app://' + appUrlMatch[2];

    var appIdMatch = raw.match(/^app:([a-z0-9][a-z0-9._-]*[a-z0-9])$/i);
    if (appIdMatch) return 'app://' + appIdMatch[1];
    return '';
  }

  function createHost() {
    if (host && shadowRoot && mount) return;

    var mountTarget = document.body || document.documentElement;
    if (!mountTarget) {
      throw new Error('Document is not ready for widget mount');
    }

    host = document.createElement('div');
    host.setAttribute('data-vintra-widget-key', WIDGET_KEY);
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.zIndex = '10000';
    host.style.pointerEvents = 'none';
    host.style.display = 'block';
    host.style.visibility = 'hidden';
    host.style.opacity = '0';
    mountTarget.appendChild(host);

    // Font faces must be declared in the document, outside the shadow root.
    if (!document.getElementById('vintra-widget-fonts')) {
      var fontStyles = document.createElement('style');
      fontStyles.id = 'vintra-widget-fonts';
      fontStyles.textContent = ${serializeForJs(widgetFontStyles.replaceAll("url('/fonts/", "url('" + origin + "/fonts/"))};
      (document.head || document.documentElement).appendChild(fontStyles);
    }
    shadowRoot = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = ${serializeForJs(widgetStyles)};
    shadowRoot.appendChild(style);

    mount = document.createElement('div');
    mount.className = 'vintra-root position-bottom-right';
    shadowRoot.appendChild(mount);
    mobileViewportController = createMobileViewport(mount, mobileQuery);
  }

  function showHost() {
    if (!host) return;
    host.style.display = 'block';
    host.style.visibility = 'visible';
    host.style.opacity = '1';
  }

  function hideHost() {
    messageScroll.reset();
    if (mobileViewportController) mobileViewportController.setOpen(false);
    if (!host) return;
    host.style.visibility = 'hidden';
    host.style.opacity = '0';
    if (mount) {
      mount.innerHTML = '';
    }
  }

  function normalizeVisibilityPathRule(rule) {
    var trimmed = String(rule || '').trim();
    if (!trimmed) return '';
    if (trimmed === '*') return '*';
    return trimmed.charAt(0) === '/' ? trimmed : '/' + trimmed;
  }

  function getCurrentPathname() {
    var pathname = String(window.location.pathname || '/').trim() || '/';
    return pathname.charAt(0) === '/' ? pathname : '/' + pathname;
  }

  function matchesVisibilityRule(pathname, rule) {
    var normalizedRule = normalizeVisibilityPathRule(rule);
    if (!normalizedRule) return false;
    if (normalizedRule === '*') return true;

    if (normalizedRule.charAt(normalizedRule.length - 1) === '*') {
      var prefix = normalizedRule.slice(0, -1);
      if (prefix.endsWith('/')) prefix = prefix.slice(0, -1);
      if (!prefix || prefix === '/') return true;
      return pathname === prefix || pathname.indexOf(prefix + '/') === 0;
    }

    return pathname === normalizedRule;
  }

  function shouldShowForCurrentLocation(config) {
    var visibility = config && config.visibility ? config.visibility : {};
    var showOnPaths = Array.isArray(visibility.showOnPaths) ? visibility.showOnPaths : [];
    var hideOnPaths = Array.isArray(visibility.hideOnPaths) ? visibility.hideOnPaths : [];
    var pathname = getCurrentPathname();

    if (showOnPaths.length > 0) {
      var allowed = showOnPaths.some(function (rule) {
        return matchesVisibilityRule(pathname, rule);
      });
      if (!allowed) return false;
    }

    return !hideOnPaths.some(function (rule) {
      return matchesVisibilityRule(pathname, rule);
    });
  }

  function setDebug(message) {
    if (!DEBUG_MODE) return;
    if (window.console && typeof window.console.debug === 'function') {
      window.console.debug('[Vintra widget]', message);
    }
  }

  function applyViewportStateToMount() {
    if (!mount) return;
    mount.classList.toggle('viewport-mobile', !!state.compactViewport);
    mount.classList.toggle('viewport-keyboard-open', state.keyboardOffset > 0);
    if (mobileViewportController) mobileViewportController.setOpen(state.configLoaded && state.open);
  }

  function getViewportMetrics() {
    var visualViewport = window.visualViewport || null;
    var width = Math.round(
      (visualViewport && visualViewport.width) ||
      window.innerWidth ||
      document.documentElement.clientWidth ||
      0
    );
    var height = Math.round(
      (visualViewport && visualViewport.height) ||
      window.innerHeight ||
      document.documentElement.clientHeight ||
      0
    );
    var keyboardOffset = 0;

    if (visualViewport && window.innerHeight) {
      keyboardOffset = Math.max(
        0,
        Math.round(window.innerHeight - visualViewport.height - visualViewport.offsetTop)
      );
    }

    return {
      width: width,
      height: height,
      keyboardOffset: keyboardOffset
    };
  }

  function syncViewportMetrics() {
    if (!host) return;

    var metrics = getViewportMetrics();
    state.compactViewport = window.matchMedia(mobileQuery).matches;
    state.keyboardOffset = metrics.keyboardOffset;

  host.style.setProperty('--vintra-viewport-width', metrics.width + 'px');
  host.style.setProperty('--vintra-viewport-height', metrics.height + 'px');
  host.style.setProperty('--vintra-keyboard-offset', metrics.keyboardOffset + 'px');
  host.style.setProperty('--widget-keyboard-offset', metrics.keyboardOffset + 'px');

    applyViewportStateToMount();
  }

  function bindViewportListeners() {
    if (viewportListenersBound) return;
    viewportListenersBound = true;

    var syncLater = function () {
      window.setTimeout(syncViewportMetrics, 40);
    };

    window.addEventListener('resize', syncViewportMetrics);
    window.addEventListener('orientationchange', syncLater);
    window.addEventListener('focusin', syncLater);
    window.addEventListener('focusout', syncLater);

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewportMetrics);
      window.visualViewport.addEventListener('scroll', syncViewportMetrics);
    }
  }

  function readStoredSessionId() {
    try {
      return window.localStorage.getItem(SESSION_STORAGE_KEY) || '';
    } catch (error) {
      return '';
    }
  }

  function writeStoredSessionId(value) {
    try {
      if (value) {
        window.localStorage.setItem(SESSION_STORAGE_KEY, value);
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch (error) {}
  }

  function draftStorageKey() {
    return '__vintraWidgetDraft__' + WIDGET_KEY + (state && state.activePanel === 'support' ? ':support' : '');
  }

  function readStoredDraftValue() {
    try {
      return window.localStorage.getItem(draftStorageKey()) || '';
    } catch (error) {
      return '';
    }
  }

  function writeStoredDraftValue(value) {
    try {
      var trimmed = String(value || '');
      if (trimmed) {
        window.localStorage.setItem(draftStorageKey(), trimmed);
      } else {
        window.localStorage.removeItem(draftStorageKey());
      }
    } catch (error) {}
  }

  function handoffStorageKey() {
    return '__vintraWidgetHandoff__' + WIDGET_KEY;
  }

  function readStoredHandoffValue() {
    try {
      var raw = window.localStorage.getItem(handoffStorageKey()) || '';
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        open: Boolean(parsed.open),
        name: String(parsed.name || ''),
        email: String(parsed.email || ''),
        phone: String(parsed.phone || ''),
        pendingText: String(parsed.pendingText || '')
      };
    } catch (error) {
      return null;
    }
  }

  function writeStoredHandoffValue(value) {
    try {
      if (!value) {
        window.localStorage.removeItem(handoffStorageKey());
        return;
      }

      window.localStorage.setItem(handoffStorageKey(), JSON.stringify({
        open: Boolean(value.open),
        name: String(value.name || ''),
        email: String(value.email || ''),
        phone: String(value.phone || ''),
        pendingText: String(value.pendingText || '')
      }));
    } catch (error) {}
  }

  function readStoredContactValue() {
    try {
      var key = '__vintraWidgetContact__' + WIDGET_KEY;
      var raw = window.sessionStorage.getItem(key) || '';
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || Number(parsed.expiresAt || 0) <= Date.now()) {
        window.sessionStorage.removeItem(key);
        return null;
      }
      return {
        name: String(parsed.name || ''),
        email: String(parsed.email || ''),
        phone: String(parsed.phone || '')
      };
    } catch (error) {
      return null;
    }
  }

  function writeStoredContactValue(value) {
    try {
      var key = '__vintraWidgetContact__' + WIDGET_KEY;
      if (!value || !String(value.name || '').trim()) {
        window.sessionStorage.removeItem(key);
        return;
      }
      window.sessionStorage.setItem(key, JSON.stringify({
        name: String(value.name || ''),
        email: String(value.email || ''),
        phone: String(value.phone || ''),
        expiresAt: Date.now() + 10 * 60 * 1000
      }));
    } catch (error) {
      setDebug('Could not save visitor contact details\\n' + (error && error.message ? error.message : String(error)));
    }
  }

  function hasStoredContactValue() {
    return state.contactSaved === true;
  }

  function readStoredSupportStatus() {
    try {
      var value = window.localStorage.getItem(SUPPORT_STATUS_STORAGE_KEY) || '';
      return value === 'needs-human' || value === 'open' || value === 'ai-active' || value === 'closed'
        ? value
        : '';
    } catch (error) {
      return '';
    }
  }

  function writeStoredSupportStatus(value) {
    try {
      if (value) {
        window.localStorage.setItem(SUPPORT_STATUS_STORAGE_KEY, value);
      } else {
        window.localStorage.removeItem(SUPPORT_STATUS_STORAGE_KEY);
      }
    } catch (error) {}
  }

  function hasResumableSupportStatus(value) {
    return value === 'needs-human' || value === 'open';
  }

  var storedSessionId = readStoredSessionId();
  var storedSupportStatus = storedSessionId ? readStoredSupportStatus() : '';
  var storedDraftValue = readStoredDraftValue();
  var storedHandoffValue = readStoredHandoffValue();
  var storedContactValue = readStoredContactValue();

  function captchaStorageKey() {
    return '__vintraWidgetCaptcha__' + WIDGET_KEY;
  }

  function readStoredCaptchaToken() {
    try {
      return window.sessionStorage.getItem(captchaStorageKey()) || '';
    } catch (error) {
      return '';
    }
  }

  function writeStoredCaptchaToken(value) {
    try {
      if (value) {
        window.sessionStorage.setItem(captchaStorageKey(), value);
      } else {
        window.sessionStorage.removeItem(captchaStorageKey());
      }
    } catch (error) {}
  }

  var state = {
    uiLanguage: 'no',
    translations: {},
    translationCache: {},
    languageMenuOpen: false,
    translationLoading: false,
    translationError: false,
    translationRequest: 0,
    startCardDismissed: false,
    open: FORCE_OPEN,
    sessionId: storedSessionId,
    sending: false,
    inputValue: storedDraftValue,
    error: '',
    assistantEnabled: true,
    config: ${serializeForJs(launcherConfig).replace(/</g, '\\u003c')},
    focusWhenReady: false,
    assistantConfig: null,
    configLoaded: false,
    showVintraBranding: true,
    messages: [],
    aiMessages: [],
    supportMessages: [],
    channelDrafts: { chats: storedDraftValue, support: window.localStorage.getItem('__vintraWidgetDraft__' + WIDGET_KEY + ':support') || '' },
    supportSessionId: window.localStorage.getItem('vintra-support-session:' + WIDGET_KEY) || (storedSupportStatus ? storedSessionId : ''),
    supportStatus: storedSupportStatus,
    supportPolling: false,
    supportSnapshot: '',
    supportTypingAt: '',
    awaitingVisitorName: Boolean(storedHandoffValue && storedHandoffValue.open),
    pendingHumanSupportText: storedHandoffValue ? storedHandoffValue.pendingText : '',
    handoffFormOpen: Boolean(storedHandoffValue && storedHandoffValue.open),
    handoffName: storedContactValue ? storedContactValue.name : (storedHandoffValue ? storedHandoffValue.name : ''),
    handoffEmail: storedContactValue ? storedContactValue.email : (storedHandoffValue ? storedHandoffValue.email : ''),
    handoffPhone: storedContactValue ? storedContactValue.phone : (storedHandoffValue ? storedHandoffValue.phone : ''),
    contactSaved: Boolean(storedContactValue && storedContactValue.name),
    countryCode: '',
    hasOpenedOnce: FORCE_OPEN,
    hasUnreadWhileClosed: false,
    hovered: false,
    feedbackOpen: false,
    feedbackRating: 0,
    feedbackText: '',
    feedbackSubmitting: false,
    activePanel: 'chats',
    tasks: [],
    expandedTaskIds: [],
    tasksLoading: false,
    taskTitle: '',
    taskDescription: '',
    taskRequestId: '',
    replyDrafts: Object.create(null),
    taskFormOpen: false,
    taskLoadVersion: 0,
    taskSubmitting: false,
    taskNotice: '',
    lightboxImageUrl: '',
    faqSuggestions: [],
    faqSuggestionsDismissed: false,
    activeConversationCardId: '',
    starterCardPageIndex: 0,
    composerFocused: false,
    compactViewport: false,
    keyboardOffset: 0,
    orbInactiveActive: false,
    orbCycleTick: 0,
    orbTicker: null,
    orbInactivityTimer: null,
    orbInactiveHoldTimer: null
  };

  CAPTCHA_TOKEN = readStoredCaptchaToken();

  function setSupportStatus(value) {
    state.supportStatus = value || '';
    writeStoredSupportStatus(state.supportStatus);
  }

  function getAssistantWidgetIcons() {
    var assistantConfig = getAssistantConfig();
    return (assistantConfig && assistantConfig.widgetIcons) || {};
  }

  function getWidgetInterfaceIcons() {
    var config = state.config || {};
    return (config && config.widgetIcons) || {};
  }

  function getInterfaceIcon(field, fallback) {
    var widgetIcons = getWidgetInterfaceIcons();
    var assistantIcons = getAssistantWidgetIcons();

    if (Object.prototype.hasOwnProperty.call(widgetIcons, field)) {
      return String(widgetIcons[field] || '');
    }

    if (Object.prototype.hasOwnProperty.call(assistantIcons, field)) {
      return String(assistantIcons[field] || '');
    }

    return String(fallback || '');
  }

  function renderConfiguredWidgetIcon(iconKey) {
    if (!iconKey) return '';
    var normalizedIconKey = String(iconKey || '').trim();
    var aliasIconKey = WIDGET_ICON_ALIAS_BY_KEY[normalizedIconKey.toLowerCase()] || normalizedIconKey;
    return WIDGET_ICON_MARKUP_BY_KEY[normalizedIconKey] || WIDGET_ICON_MARKUP_BY_KEY[aliasIconKey] || '';
  }

  function renderIconSlot(markup) {
    return markup ? '<span class="widget-svg-icon" aria-hidden="true">' + markup + '</span>' : '';
  }

  function renderConfiguredWidgetIconSlot(iconKey) {
    return renderIconSlot(renderConfiguredWidgetIcon(iconKey));
  }

  function renderStarterCardIcon(iconKey) {
    if (!iconKey) return '';
    return renderConfiguredWidgetIconSlot(iconKey) || '<span class="widget-svg-icon widget-svg-icon--text" aria-hidden="true">' + escapeHtml(iconKey) + '</span>';
  }

  var icons = {
    message: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.75C4 4.784 4.784 4 5.75 4h12.5C19.216 4 20 4.784 20 5.75v8.5c0 .966-.784 1.75-1.75 1.75H12l-4 4v-4H5.75C4.784 16 4 15.216 4 14.25z"></path></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4a8 8 0 0 0-6.9 12.1L4 20l3.9-1.1A8 8 0 1 0 12 4Z"></path></svg>',
    support: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 10a6 6 0 1 0-12 0v4a2 2 0 0 0 2 2h1v-5H6"></path><path d="M18 10v6a4 4 0 0 1-4 4h-2"></path><path d="M15 16h1a2 2 0 0 0 2-2v-4"></path></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.89.34 1.77.67 2.61a2 2 0 0 1-.45 2.11L8 9.91a16 16 0 0 0 6.09 6.09l1.47-1.33a2 2 0 0 1 2.11-.45c.84.33 1.72.55 2.61.67A2 2 0 0 1 22 16.92Z"></path></svg>',
    cpu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2"></rect><rect x="9" y="9" width="6" height="6"></rect><path d="M9 1v3"></path><path d="M15 1v3"></path><path d="M9 20v3"></path><path d="M15 20v3"></path><path d="M20 9h3"></path><path d="M20 14h3"></path><path d="M1 9h3"></path><path d="M1 14h3"></path></svg>',
    orb: '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><radialGradient id="orbGlow" cx="32%" cy="28%" r="72%"><stop offset="0%" stop-color="#ffffff"/><stop offset="38%" stop-color="#dbeafe"/><stop offset="74%" stop-color="#8b5cf6"/><stop offset="100%" stop-color="#4c1d95"/></radialGradient><radialGradient id="orbHighlight" cx="28%" cy="24%" r="58%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><circle cx="12" cy="12" r="9" fill="url(#orbGlow)"/><circle cx="12" cy="12" r="6.8" fill="url(#orbHighlight)" opacity="0.7"/><path d="M11 7.3c-1.7.3-3 1.7-3 3.4" fill="none" stroke="#fff" stroke-linecap="round" stroke-width="1.6" opacity=".92"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"></path><path d="M22 2 11 13"></path></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>'
  };

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getOrbStyle(config) {
    return (config && config.bubbleStyle && config.bubbleStyle.orbStyle) || {
      hoverEnabled: true,
      hoverGlyph: 'A',
      replyEnabled: false,
      replyGlyphs: '',
      inactiveEnabled: false,
      inactiveGlyphs: '',
      inactivityMinMinutes: 2,
      inactivityMaxMinutes: 4
    };
  }

  function normalizeGlyphList(value, maxLength) {
    return String(value || '')
      .split('')
      .map(function (char) { return char.toUpperCase(); })
      .filter(Boolean)
      .slice(0, maxLength);
  }

  function getOrbPhase(orbStyle) {
    if (!state.open && !isWaitingForReply() && state.hasUnreadWhileClosed && orbStyle.replyEnabled) return 'reply';
    if (state.orbInactiveActive && orbStyle.inactiveEnabled) return 'inactive';
    if (state.hovered && orbStyle.hoverEnabled) return 'hover';
    return 'none';
  }

  function isWaitingForReply() {
    var last = state.messages[state.messages.length - 1];
    return !!(state.sending || state.supportStatus === 'needs-human' ||
      (state.supportStatus === 'open' && last && last.role === 'user') ||
      (state.supportTypingAt && Date.now() - new Date(state.supportTypingAt).getTime() < 4500));
  }

  function getOrbGlyphList(orbStyle, phase) {
    if (phase === 'hover') {
      return orbStyle.hoverEnabled ? normalizeGlyphList(orbStyle.hoverGlyph, 1) : [];
    }
    if (phase === 'reply') {
      return orbStyle.replyEnabled ? normalizeGlyphList(orbStyle.replyGlyphs, 3) : [];
    }
    if (phase === 'inactive') {
      return orbStyle.inactiveEnabled ? normalizeGlyphList(orbStyle.inactiveGlyphs, 5) : [];
    }
    return [];
  }

  function syncOrbTicker(orbStyle, phase, glyphList) {
    if (state.orbTicker) {
      clearInterval(state.orbTicker);
      state.orbTicker = null;
    }

    if (phase === 'hover' || glyphList.length <= 1) {
      state.orbCycleTick = 0;
      return;
    }

    state.orbTicker = setInterval(function () {
      state.orbCycleTick += 1;
      render();
    }, 650);
  }

  function clearOrbInactivityTimers() {
    if (state.orbInactivityTimer) {
      clearTimeout(state.orbInactivityTimer);
      state.orbInactivityTimer = null;
    }
    if (state.orbInactiveHoldTimer) {
      clearTimeout(state.orbInactiveHoldTimer);
      state.orbInactiveHoldTimer = null;
    }
  }

  function markOrbActivity() {
    state.orbInactiveActive = false;
    clearOrbInactivityTimers();
  }

  function normalizeOrbInactivityWindow(orbStyle) {
    var minMinutes = Math.max(1, Number(orbStyle && orbStyle.inactivityMinMinutes) || 2);
    var maxMinutes = Math.max(minMinutes, Number(orbStyle && orbStyle.inactivityMaxMinutes) || 4);
    return {
      minMs: minMinutes * 60000,
      maxMs: maxMinutes * 60000
    };
  }

  function syncOrbInactivity(orbStyle, phase) {
    clearOrbInactivityTimers();

    if (!orbStyle || !orbStyle.inactiveEnabled || phase === 'hover' || phase === 'reply') {
      state.orbInactiveActive = false;
      return;
    }

    if (state.orbInactiveActive) {
      state.orbInactiveHoldTimer = setTimeout(function () {
        state.orbInactiveActive = false;
        render();
      }, 20000);
      return;
    }

    var windowMs = normalizeOrbInactivityWindow(orbStyle);
    var delayMs = windowMs.minMs >= windowMs.maxMs
      ? windowMs.minMs
      : Math.floor(windowMs.minMs + Math.random() * (windowMs.maxMs - windowMs.minMs));

    state.orbInactivityTimer = setTimeout(function () {
      state.orbInactiveActive = true;
      render();
    }, delayMs);
  }

  function formatTime(value) {
    try {
      return new Date(value || Date.now()).toLocaleTimeString(state.uiLanguage === 'no' ? 'nb-NO' : state.uiLanguage, { hour: '2-digit', minute: '2-digit' });
    } catch (error) {
      return '';
    }
  }

  function classes(parts) {
    return parts.filter(Boolean).join(' ');
  }

  function buildFingerprintLight() {
    var nav = window.navigator || {};
    var scr = window.screen || {};
    var timeZone = '';

    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (error) {}

    return [
      nav.userAgent || 'ua:unknown',
      nav.language || 'lang:unknown',
      nav.platform || 'platform:unknown',
      timeZone || 'tz:unknown',
      scr.width || 0,
      scr.height || 0,
      scr.colorDepth || 0,
      nav.hardwareConcurrency || 0,
      nav.maxTouchPoints || 0
    ].join('|');
  }

  function widgetHeaders() {
    var headers = {
      'Content-Type': 'application/json',
      'X-Vintra-Fingerprint': FINGERPRINT_LIGHT
    };

    if (DEBUG_MODE) {
      headers['X-Vintra-Debug'] = '1';
    }

    if (APP_ORIGIN) {
      headers['X-Vintra-App-Origin'] = APP_ORIGIN;
    }

    if (EMBED_TOKEN) {
      headers['X-Vintra-Embed-Token'] = EMBED_TOKEN;
    }

    if (CAPTCHA_TOKEN) {
      headers['X-Vintra-Captcha-Token'] = CAPTCHA_TOKEN;
    }

    return headers;
  }

  function countCharacters(text) {
    return Array.from(String(text || '')).length;
  }

  function truncateTextByCharacters(text, maxChars) {
    return Array.from(String(text || '')).slice(0, maxChars).join('');
  }

  function countWords(text) {
    return String(text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
  }

  function truncateTextByWords(text, maxWords) {
    var words = String(text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    return words.slice(0, maxWords).join(' ');
  }

  function applyThemeVars(node, themeName) {
    if (!node) return;
    var vars = THEME_VARS_BY_NAME[themeName] || THEME_VARS_BY_NAME.modern || {};
    Object.keys(vars).forEach(function (key) {
      node.style.setProperty(key, vars[key]);
    });
  }

  function normalizeRole(role) {
    if (role === 'assistant' || role === 'support' || role === 'system') {
      return role;
    }
    return 'user';
  }

  function isIncomingRole(role) {
    return role === 'assistant' || role === 'support' || role === 'system';
  }

  function mapMessage(message) {
    return {
      id: message && message.id ? String(message.id) : 'message-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      role: normalizeRole(message && message.role),
      text: String((message && message.text) || ''),
      attachments: Array.isArray(message && message.attachments)
        ? message.attachments.map(function (attachment) {
            return {
              id: String((attachment && attachment.id) || ('attachment-' + Math.random().toString(36).slice(2, 8))),
              kind: attachment && attachment.kind === 'image' ? 'image' : 'file',
              name: String((attachment && attachment.name) || 'Attachment'),
              url: String((attachment && attachment.url) || ''),
            };
          }).filter(function (attachment) { return Boolean(attachment.url); })
        : [],
      createdAt: message && message.createdAt ? String(message.createdAt) : new Date().toISOString()
    };
  }

  function switchChannel(channel) {
    var available = getWidgetChannels(state.assistantEnabled, getFlow().supportEnabled, getFlow().ticketsEnabled);
    if (available.indexOf(channel) < 0 || state.sending) return;
    if (state.activePanel === 'support') state.supportMessages = state.messages;
    if (state.activePanel === 'chats') state.aiMessages = state.messages;
    state.channelDrafts[state.activePanel] = state.inputValue;
    state.activePanel = channel;
    if (channel === 'support') state.supportUnread = false;
    state.messages = channel === 'support' ? state.supportMessages : state.aiMessages;
    state.inputValue = state.channelDrafts[channel] || '';
    state.error = '';
  }

  function updateSupportMessages(messages) {
    var previous = state.supportMessages || [];
    state.supportMessages = Array.isArray(messages) ? messages.map(mapMessage) : [];
    if (state.activePanel === 'support') updateMessages(state.supportMessages);
    else if (state.supportMessages.slice(previous.length).some(function (message) { return message.role === 'support'; })) {
      state.supportUnread = true;
      state.hasUnreadWhileClosed = true;
    }
  }

  function channelNavigationMarkup() {
    var channels = getWidgetChannels(state.assistantEnabled, getFlow().supportEnabled, getFlow().ticketsEnabled);
    if (channels.length < 2) return '';
    var placement = normalizeChannelPlacement(state.config.settings && state.config.settings.channelPlacement);
    var label = function (channel) { return channel === 'chats' ? 'AI chat' : channel === 'support' ? 'Human support' : 'Tickets'; };
    var iconOnly = state.config.settings && state.config.settings.channelDisplay === 'icons';
    var buttons = channels.map(function (channel) {
      var caption = channel === 'support' && !iconOnly ? 'Support' : label(channel);
      var icon = channel === 'chats' ? 'FiMessageCircle' : channel === 'support' ? 'FiHeadphones' : 'FiClipboard';
      return '<button type="button" data-widget-panel="' + channel + '" aria-label="' + caption +
        '" title="' + label(channel) + '" aria-pressed="' + ((state.awaitingVisitorName ? 'support' : state.activePanel) === channel) + '"' +
        (state.sending || state.taskSubmitting || state.feedbackSubmitting ? ' disabled' : '') + '>' + renderConfiguredWidgetIconSlot(icon) +
        (channel === 'support' && state.supportUnread ? '<i class="widget-reply-dot" role="img" aria-label="New reply"></i>' : '') +
        (iconOnly ? '' : '<span class="widget-channel-label">' + caption + '</span>') + '</button>';
    }).join('');
    return '<nav class="widget-channel-nav widget-channel-nav--' + placement + '" aria-label="Conversations">' + (placement === 'menu' ? '<details><summary>' + label(state.activePanel) + '</summary><div>' + buttons + '</div></details>' : buttons) + '</nav>';
  }

  function updateMessages(nextMessages) {
    var normalized = Array.isArray(nextMessages) ? nextMessages.map(mapMessage) : [];
    var previousLast = state.messages.length ? state.messages[state.messages.length - 1] : null;
    var nextLast = normalized.length ? normalized[normalized.length - 1] : null;

    state.messages = normalized;
    if (state.activePanel === 'support') state.supportMessages = normalized;
    else state.aiMessages = normalized;

    if (
      nextLast &&
      isIncomingRole(nextLast.role) &&
      (!previousLast ||
        previousLast.id !== nextLast.id ||
        previousLast.text !== nextLast.text ||
        previousLast.role !== nextLast.role) &&
      !state.open &&
      state.hasOpenedOnce
    ) {
      state.hasUnreadWhileClosed = true;
    }

    if (state.open) {
      state.hasUnreadWhileClosed = false;
    }
  }

  function getThemeName(config) {
    return config && config.colorTheme ? config.colorTheme : 'modern';
  }

  function getAppearance(config) {
    return config && config.appearance ? config.appearance : {};
  }

  function getTitle(config) {
    return config && config.customBranding && config.customBranding.title ? config.customBranding.title : 'Support Chat';
  }

  function getDescription(config) {
    return config && config.customBranding && config.customBranding.description
      ? config.customBranding.description
      : 'Usually replies in a few minutes';
  }

  function getLogo(config) {
    return config && config.customBranding ? config.customBranding.logo : '';
  }

  function getLogoStyle(config) {
    var style = config && config.customBranding ? config.customBranding.logoStyle : null;

    function clamp(value, min, max) {
      return Math.min(max, Math.max(min, value));
    }

    return {
      zoom: clamp(style && typeof style.zoom === 'number' ? style.zoom : 100, 80, 180),
      focusX: clamp(style && typeof style.focusX === 'number' ? style.focusX : 50, 0, 100),
      focusY: clamp(style && typeof style.focusY === 'number' ? style.focusY : 50, 0, 100),
    };
  }

  function getAssistantConfig() {
    return state.assistantConfig || {};
  }

  var normalizeCards = ${normalizeConversationCards.toString()};
  var cardAction = ${getConversationCardAction.toString()};
  function getConversationCards(config) {
    var assistantConfig = getAssistantConfig();
    if (!assistantConfig.conversationCardsEnabled) return [];
    var limit = Math.max(1, Number(assistantConfig.conversationCardsLimit || 4));
    return normalizeCards(assistantConfig.conversationCards).slice(0, limit);
  }

  function refreshFaqSuggestions() {
    var assistantConfig = getAssistantConfig();

    if (!assistantConfig.faqSuggestionsEnabled || !Array.isArray(assistantConfig.faqSuggestions)) {
      state.faqSuggestions = [];
      return;
    }

    var cleaned = assistantConfig.faqSuggestions
      .map(function (item) { return String(item || '').trim(); })
      .filter(Boolean);

    if (!cleaned.length) {
      state.faqSuggestions = [];
      return;
    }

    var unique = Array.from(new Set(cleaned));
    var seeded = unique.map(function (item) {
      return { item: item, sort: Math.random() };
    });

    seeded.sort(function (a, b) {
      return a.sort - b.sort;
    });

    state.faqSuggestions = seeded.slice(0, 3).map(function (entry) {
      return entry.item;
    });
  }

  function getSuggestionCandidates() {
    var assistantConfig = getAssistantConfig();
    var faqItems = assistantConfig.faqSuggestionsEnabled && Array.isArray(assistantConfig.faqSuggestions)
      ? assistantConfig.faqSuggestions.map(function (prompt) { return { prompt: String(prompt || '').trim() }; })
      : [];
    var menuItems = getConversationCards(state.config).reduce(function (items, card) {
      (Array.isArray(card.options) ? card.options : []).forEach(function (option) {
        items.push({
          prompt: option.prompt,
          label: option.label,
          context: [card.title, card.description, option.description].join(' ')
        });
      });
      return items;
    }, []);
    return menuItems.concat(faqItems);
  }

  function syncComposerMode() {
    var footer = mount.querySelector('.chat-footer');
    var input = mount.querySelector('.chat-footer textarea');
    var hasValue = countCharacters(String(state.inputValue || '').trim()) > 0;
    var expanded = Boolean(state.open && !hasValue);

    if (footer) {
      footer.classList.toggle('chat-footer--focused', Boolean(state.composerFocused));
      footer.classList.toggle('chat-footer--expanded', expanded);
      footer.classList.toggle('chat-footer--has-value', hasValue);
    }

    if (input) {
      var scrollTop = input.scrollTop;
      input.style.height = 'auto';
      input.style.height = Math.min(128, input.scrollHeight) + 'px';
      input.scrollTop = input.selectionEnd === input.value.length ? input.scrollHeight : scrollTop;
    }
  }

  function syncTaskSubmitState() {
    var button = mount.querySelector('.widget-task-submit');
    if (button) button.disabled = state.taskSubmitting || !state.taskDescription.trim() || Boolean(validateContact(getFlow(), { name: state.handoffName, email: state.handoffEmail, phone: state.handoffPhone }));
  }
  function syncHandoffSubmitState() {
    var submitButton = mount.querySelector('.widget-handoff-submit');
    if (!submitButton) return;
    submitButton.disabled = !state.pendingHumanSupportText.trim() || state.sending ||
      Boolean(validateContact(getFlow(), { name: state.handoffName, email: state.handoffEmail, phone: state.handoffPhone }));
  }

  function getPosition(config) {
    return config && config.position === 'bottom-left' ? 'bottom-left' : 'bottom-right';
  }

  function getStatusLabel() {
    if (state.supportStatus === 'needs-human') return 'Waiting for support';
    if (state.supportStatus === 'open') return 'Human support live';
    if (state.supportStatus === 'ai-active') return 'AI resumed';
    return state.assistantEnabled ? 'AI live' : 'Offline';
  }

  var resolveFlow = ${resolveWidgetFlow.toString()};
  var pageStyleVars = ${getWidgetPageStyle.toString()};
  function pageStyle(section) { return Object.entries(pageStyleVars((getWidgetSettings()[section] || {}).design || {})).map(function(entry) { return entry[0] + ":" + entry[1]; }).join(";"); }
  var validateContact = ${validateWidgetContact.toString()};
  var getContextualSuggestions = ${getContextualWidgetSuggestions.toString()};
  function pageCopy(section, key, fallback) { return String((getWidgetSettings()[section] || {})[key] || fallback); }
  function pageIcon(section, fallback) { var key = ((getWidgetSettings()[section] || {}).design || {}).icon; return key === 'none' ? '' : renderConfiguredWidgetIconSlot(key || fallback); }
  function getFlow() { return resolveFlow(getWidgetSettings(), getAssistantConfig()); }
  function getWidgetSettings() {
    var config = state.config || {};
    return (config && config.settings) || {};
  }

  function isTasksTabEnabled() {
    return getFlow().ticketsEnabled;
  }

  var showSupportShortcut = ${showWidgetSupportShortcut.toString()};
  function shouldShowSupportShortcut() {
    return showSupportShortcut(getFlow(), {
      taskCount: state.tasks.length,
      supportStatus: state.supportStatus,
      hasConversation: state.messages.some(function (message) { return message.role === 'user'; })
    });
  }

  function shouldShowSupportGate() {
    return false;
  }

  function focusComposerInput() {
    window.requestAnimationFrame(function () {
      var input = mount.querySelector('.chat-footer textarea');
      if (!input) return;
      input.focus();
      var currentValue = String(input.value || '');
      if (typeof input.setSelectionRange === 'function') {
        input.setSelectionRange(currentValue.length, currentValue.length);
      }
    });
  }

  function getMessageAttachmentsMarkup(msg) {
    if (!msg || !Array.isArray(msg.attachments) || !msg.attachments.length) return '';

    return (
      '<div class="message-attachments">' +
        msg.attachments.map(function (attachment) {
          if (attachment.kind === 'image') {
            return (
              '<button type="button" class="message-attachment-thumb" data-lightbox-image="' + escapeHtml(attachment.url) + '" aria-label="Open image">' +
                '<img src="' + escapeHtml(attachment.url) + '" alt="' + escapeHtml(attachment.name || 'Image attachment') + '" />' +
              '</button>'
            );
          }

          return (
            '<a class="message-attachment-file" href="' + escapeHtml(attachment.url) + '" target="_blank" rel="noreferrer">' +
              renderIconSlot(icons.message) +
              '<span>' + escapeHtml(attachment.name || 'Attachment') + '</span>' +
            '</a>'
          );
        }).join('') +
      '</div>'
    );
  }

  function getTaskPanelMarkup() {
    if (!isTasksTabEnabled()) return '';

    var tasksMarkup = state.tasksLoading
      ? '<div class="widget-panel-empty">Loading updates...</div>'
      : state.tasks.length
        ? '<div class="widget-task-list">' + state.tasks.map(function (task) {
            var replies = task.replies || [];
            var draft = state.replyDrafts && state.replyDrafts[task.id];
            var canReply = task.canReply && getFlow().allowVisitorCreation;
            return (
              '<article class="widget-task-card">' +
                '<div class="widget-task-card__top">' +
                  '<strong data-original-text>' + escapeHtml(task.title || 'Contact request') + '</strong>' +
                  '<span class="widget-task-badge widget-task-badge--' + escapeHtml(String(task.status || 'open').toLowerCase()) + '">' + escapeHtml(task.status || 'open') + '</span>' +
                '</div>' +
                '<details class="widget-support-details" data-task-details="' + escapeHtml(task.id) + '"' + ((state.expandedTaskIds || []).includes(String(task.id)) ? ' open' : '') +
                  '><summary>View details' + (replies.length ? '<span> (' + replies.length + ')</span>' : '') + '</summary><p data-original-text>' + escapeHtml(task.description) + '</p>' +
                  replies.map(function (reply) {
                    return '<div class="widget-request-reply"><strong>' + (reply.role === 'visitor' ? 'You' : 'Support') + '</strong><p data-original-text>' + escapeHtml(reply.text) + '</p></div>';
                  }).join('') +
                  (canReply ? '<div class="widget-request-fields"><textarea rows="2" maxlength="5000" aria-label="Reply" placeholder="Write a reply..." data-task-reply="' +
                    escapeHtml(task.id) + '"' + (state.taskSubmitting ? ' disabled' : '') + '>' + escapeHtml(draft && draft.text || '') + '</textarea>' +
                    '<button type="button" class="widget-request-new widget-task-reply" data-reply-id="' + escapeHtml(task.id) + '"' +
                    (state.taskSubmitting || !draft || !draft.text.trim() ? ' disabled' : '') + '>Reply</button></div>' : '') + '</details>' +
                '<div class="widget-task-card__meta">' +
                  '<span>#' + escapeHtml(String(task.id).slice(-8).toUpperCase()) + '</span>' +
                  '<span>' + escapeHtml(task.createdAt ? new Date(task.createdAt).toLocaleDateString(state.uiLanguage === 'no' ? 'nb-NO' : state.uiLanguage) : '') + '</span>' +
                '</div>' +
              '</article>'
            );
          }).join('') + '</div>'
        : (getFlow().allowVisitorCreation ? '' : '<div class="widget-panel-empty">Updates from the team will appear here.</div>');
    var supportConversationMarkup = ['needs-human', 'open'].includes(state.supportStatus)
      ? '<button type="button" class="widget-request-link" data-widget-panel="support">Open conversation</button>'
      : '';
    var showForm = state.taskFormOpen || (!state.tasks.length && !state.ticketSubmitted);
    var contactMarkup = '';
    if (getFlow().allowVisitorCreation && showForm) {
      var flow = getFlow();
      var disabled = state.taskSubmitting || !String(state.taskDescription || '').trim() ||
        validateContact(flow, { name: state.handoffName, email: state.handoffEmail, phone: state.handoffPhone });
      function contactField(key, type, label, required) {
        var value = key === 'name' ? state.handoffName : key === 'email' ? state.handoffEmail : state.handoffPhone;
        return '<label class="widget-feedback-field"><span>' + escapeHtml(pageCopy('contactForm', key + 'Label', label)) +
          (required ? '<b aria-hidden="true"> *</b>' : '') + '</span><input class="widget-ticket-contact" data-contact-field="' + key +
          '" type="' + type + '" autocomplete="' + (key === 'name' ? 'name' : type) + '" maxlength="120" value="' +
          escapeHtml(value) + '"' + (required ? ' required' : '') + ' /></label>';
      }
      contactMarkup = '<fieldset class="widget-request-fields"' + (state.taskSubmitting ? ' disabled' : '') + '>' +
        '<label class="widget-feedback-field"><span>Subject (optional)</span><input data-task-field="title" maxlength="150" value="' + escapeHtml(state.taskTitle) + '" /></label>' +
        '<label class="widget-feedback-field"><span>Your message<b aria-hidden="true"> *</b></span><textarea data-task-field="description" rows="4" required maxlength="5000" placeholder="How can we help you?">' + escapeHtml(state.taskDescription) + '</textarea></label>' +
        contactField('name', 'text', 'Name', true) +
        (flow.showEmail ? contactField('email', 'email', 'Email', flow.requireEmail) : '') +
        (flow.showPhone ? contactField('phone', 'tel', 'Phone', flow.requirePhone) : '') +
        '<div class="widget-feedback-actions">' +
          (state.tasks.length ? '<button type="button" class="widget-request-link widget-request-cancel">Cancel</button>' : '') +
          '<button type="button" class="widget-feedback-primary widget-task-submit" ' + (disabled ? 'disabled' : '') + '>' +
          (state.taskSubmitting ? 'Sending...' : escapeHtml(pageCopy('ticket', 'submitLabel', 'Send request'))) + '</button>' +
        '</div></fieldset>';
    } else if (getFlow().allowVisitorCreation) {
      contactMarkup = '<button type="button" class="widget-request-new">New request</button>';
    }
    return (
      '<div class="widget-panel-page widget-panel-page--tasks widget-page-design ticket-layout-' + getFlow().ticketLayout + '" style="' + escapeHtml(pageStyle('ticket')) + '">' +
          ('<div class="widget-page-heading">' + pageIcon('ticket', 'FiLifeBuoy') + '<div><h4>' + escapeHtml(getFlow().ticketTitle) + '</h4><p>' + escapeHtml(getFlow().ticketDescription) + '</p></div></div>') +
          (state.taskNotice ? '<div role="status" class="widget-panel-inline-note">' + escapeHtml(state.taskNotice) + '</div>' : '') +
          contactMarkup + tasksMarkup + supportConversationMarkup +
      '</div>'
    );
  }

  function getImageLightboxMarkup() {
    if (!state.lightboxImageUrl) return '';

    return (
      '<div class="widget-image-lightbox" role="dialog" aria-modal="true" aria-label="Image preview">' +
        '<button type="button" class="widget-image-lightbox__backdrop" data-close-lightbox="true" aria-label="Close image preview"></button>' +
        '<div class="widget-image-lightbox__card">' +
          '<button type="button" class="widget-image-lightbox__close" data-close-lightbox="true" aria-label="Close image preview">×</button>' +
          '<img src="' + escapeHtml(state.lightboxImageUrl) + '" alt="Expanded chat attachment" />' +
        '</div>' +
      '</div>'
    );
  }

  var supportCopy = ${serializeForJs(supportCopy)};
  var supportMessageText = ${supportMessageText.toString()};
  function getMessagesMarkup(config) {
    var bodyStyle = (config && config.bodyStyle) || {};
    var typingIconMarkup = renderConfiguredWidgetIconSlot(getInterfaceIcon('aiIcon', getInterfaceIcon('heroIcon', '')));
    var supportTypingIconMarkup = renderConfiguredWidgetIconSlot(getInterfaceIcon('supportIcon', ''));
    var typingMarkup = state.sending && state.activePanel === 'chats' && !state.awaitingVisitorName
      ? '<div class="message message-bot message--assistant message-typing" aria-live="polite" aria-label="Assistant is typing">' + (typingIconMarkup ? '<span class="message-role-icon">' + typingIconMarkup + '</span>' : '') + '<div class="typing-dots"><span></span><span></span><span></span></div></div>'
      : '';
    var supportTypingMarkup = state.activePanel === 'support' && state.supportStatus === 'open' && state.supportTypingAt && (Date.now() - new Date(state.supportTypingAt).getTime() < 4500)
      ? '<div class="message message-support message--support message-typing" aria-live="polite" aria-label="Support is typing">' + (supportTypingIconMarkup ? '<span class="message-role-icon">' + supportTypingIconMarkup + '</span>' : '') + '<div class="typing-dots"><span></span><span></span><span></span></div></div>'
      : '';

    if (!state.messages.length) {
      if (state.activePanel === 'support') return supportTypingMarkup;
      return '<div class="message message-bot">' + escapeHtml(uiText('Chat is ready. Send a message to start.')) + '</div>' + typingMarkup + supportTypingMarkup;
    }

    return state.messages.map(function (msg) {
      var roleClass = msg.role === 'assistant'
        ? 'message-bot'
        : msg.role === 'support'
          ? 'message-support'
          : msg.role === 'system'
            ? 'message-system'
            : 'message-user';
      if (msg.role === 'system') {
        return (
          '<div class="' + classes(['message', roleClass]) + '">' +
            escapeHtml(supportMessageText(msg, supportCopy, uiText)) +
          '</div>'
        );
      }

      var messageIconKey = msg.role === 'assistant'
        ? getInterfaceIcon('aiIcon', getInterfaceIcon('heroIcon', ''))
        : msg.role === 'support'
          ? getInterfaceIcon('supportIcon', '')
          : msg.role === 'user'
            ? getInterfaceIcon('userIcon', '')
            : '';
      var messageIconMarkup = renderConfiguredWidgetIconSlot(messageIconKey);

      return (
        '<div class="' + classes(['message', getMessageSurfaceClasses(bodyStyle), roleClass, 'message--' + msg.role]) + '">' +
          '<div class="message-content">' + escapeHtml(supportMessageText(msg, supportCopy, uiText)) + '</div>' +
          getMessageAttachmentsMarkup(msg) +
          ((bodyStyle.showTimestamps || (bodyStyle.showReadReceipts && msg.role === 'user')) ? (
            '<div class="message-meta">' +
              (bodyStyle.showTimestamps ? '<span class="message-time">' + escapeHtml(formatTime(msg.createdAt)) + '</span>' : '') +
              (bodyStyle.showReadReceipts && msg.role === 'user' && !state.sending ? '<span class="message-read">Sent</span>' : '') +
            '</div>'
          ) : '') +
          (messageIconMarkup ? '<span class="message-role-icon">' + messageIconMarkup + '</span>' : '') +
        '</div>'
      );
    }).join('') + typingMarkup + supportTypingMarkup;
  }

  function getStarterCardsMarkup(config) {
    var bodyStyle = (config && config.bodyStyle) || {};
    var assistantConfig = getAssistantConfig();
    var starterCards = getConversationCards(config);
    var cardsLayout = bodyStyle.conversationCardsLayout || 'grid';
    var cardsStyle = bodyStyle.conversationCardsStyle || 'modern';
    var hasUserMessage = state.messages.some(function (message) {
      return message.role === 'user' || message.role === 'support';
    });
    var hasTypedMessage = countCharacters(String(state.inputValue || '').trim()) > 0;
    var showStarterCards = Boolean(assistantConfig.conversationCardsEnabled !== false && state.open && !hasUserMessage && !hasTypedMessage);

    if (!showStarterCards || !starterCards.length) {
      return {
        html: '',
        showStarterCards: false,
        showStarterCardList: false,
      };
    }

    var starterCardsPerPage = cardsStyle === 'minimal' && starterCards.length > 4
      ? 8
      : cardsStyle === 'chips'
        ? 6
        : cardsStyle === 'bubble'
          ? 4
          : cardsStyle === 'image'
            ? 3
            : 4;

    var starterCardPages = [];
    for (var index = 0; index < starterCards.length; index += starterCardsPerPage) {
      starterCardPages.push(starterCards.slice(index, index + starterCardsPerPage));
    }

    var currentStarterCardPage = starterCardPages[Math.min(state.starterCardPageIndex, Math.max(0, starterCardPages.length - 1))] || [];
    var activeConversationCard = starterCards.find(function (card) {
      return card.id === state.activeConversationCardId;
    }) || null;
    var showStarterCardList = Boolean(activeConversationCard);
    var isMinimalCards = cardsStyle === 'minimal';
    var isImageCards = cardsStyle === 'image';
    var isChipsCards = cardsStyle === 'chips';
    var denseStarterClass = isMinimalCards && starterCards.length > 4 ? ' widget-starter-cards--dense' : '';

    if (showStarterCardList && activeConversationCard) {
      return {
        html:
          '<div class="widget-starter-options widget-starter-options--panel" aria-label="Suggested next steps">' +
            '<div class="widget-starter-options__title">' +
              '<button type="button" class="widget-starter-options__back" aria-label="Back to cards">' + (renderConfiguredWidgetIconSlot(getInterfaceIcon('backIcon', 'FiArrowLeft')) || '<span class="widget-svg-icon widget-svg-icon--text" aria-hidden="true">←</span>') + '</button>' +
              '<div>' +
                '<strong>' + escapeHtml(activeConversationCard.title) + '</strong>' +
                '<p>' + escapeHtml(activeConversationCard.description) + '</p>' +
              '</div>' +
            '</div>' +
            activeConversationCard.options.map(function (option) {
              return (
                '<button type="button" class="widget-starter-option" data-starter-prompt="' + escapeHtml(option.prompt) + '">' +
                  '<span class="widget-starter-option__text">' +
                    '<span class="widget-starter-option__label">' + escapeHtml(option.label) + '</span>' +
                    (option.description ? '<span class="widget-starter-option__description">' + escapeHtml(option.description) + '</span>' : '') +
                  '</span>' +
                  '<span class="widget-starter-option__arrow" aria-hidden="true">›</span>' +
                '</button>'
              );
            }).join('') +
          '</div>',
        showStarterCards: true,
        showStarterCardList: true,
      };
    }

    return {
      html:
        '<div class="widget-starter-cards widget-starter-cards--' + cardsLayout + ' widget-starter-cards--' + cardsStyle + denseStarterClass + '">' +
          '<div class="widget-starter-cards__hero widget-starter-cards__hero--' + cardsStyle + '">' +
            '<div class="widget-starter-cards__hero-icon" aria-hidden="true">' + renderConfiguredWidgetIconSlot(getInterfaceIcon('heroIcon', 'FiMessageCircle')) + '</div>' +
            '<div class="widget-starter-cards__hero-copy">' +
              '<strong>Hei, og velkommen.</strong>' +
              '<p>' + escapeHtml('Velg et tema, eller skriv til oss.') + '</p>' +
            '</div>' +
          '</div>' +
          (starterCardPages.length > 1 ? (
            '<div class="widget-starter-cards__dots" aria-label="Starter card pages">' +
              starterCardPages.map(function (_, pageIndex) {
                return (
                  '<button type="button" class="' + (pageIndex === state.starterCardPageIndex ? 'is-active' : '') + '" data-starter-page="' + pageIndex + '" aria-pressed="' + (pageIndex === state.starterCardPageIndex ? 'true' : 'false') + '" aria-label="Show page ' + (pageIndex + 1) + '"></button>'
                );
              }).join('') +
            '</div>'
          ) : '') +
          '<div class="widget-starter-cards__grid widget-starter-cards__grid--' + cardsStyle + '">' +
            currentStarterCardPage.map(function (card) {
              var hasImage = isImageCards && Boolean(card.image);
              return (
                '<button type="button" class="widget-starter-card widget-starter-card--' + cardsStyle + '" data-starter-card-id="' + escapeHtml(card.id) + '">' +
                  (hasImage ? (
                    '<span class="widget-starter-card__image-wrap">' +
                      '<span class="widget-starter-card__image" style="background-image:url(' + escapeHtml(card.image) + ')"></span>' +
                      '<span class="widget-starter-card__image-overlay" aria-hidden="true"></span>' +
                      '<span class="widget-starter-card__copy widget-starter-card__copy--image">' +
                        (card.icon ? '<span class="widget-starter-card__icon">' + renderStarterCardIcon(card.icon) + '</span>' : '') +
                        '<span class="widget-starter-card__title">' + escapeHtml(card.title) + '</span>' +
                        '<span class="widget-starter-card__description">' + escapeHtml(card.description) + '</span>' +
                      '</span>' +
                    '</span>'
                  ) : isChipsCards ? (
                    '<span class="widget-starter-card__copy widget-starter-card__copy--chips">' +
                      (card.icon ? '<span class="widget-starter-card__icon">' + renderStarterCardIcon(card.icon) + '</span>' : '') +
                      '<span class="widget-starter-card__title">' + escapeHtml(card.title) + '</span>' +
                    '</span>'
                  ) : (
                    (
                      (card.icon ? '<span class="widget-starter-card__icon">' + renderStarterCardIcon(card.icon) + '</span>' : '') +
                      '<span class="widget-starter-card__copy">' +
                        '<span class="widget-starter-card__title">' + escapeHtml(card.title) + '</span>' +
                        '<span class="widget-starter-card__description">' + escapeHtml(card.description) + '</span>' +
                      '</span>' +
                      (isMinimalCards ? '<span class="widget-starter-card__chevron" aria-hidden="true">›</span>' : '')
                    )
                  )) +
                '</button>'
              );
            }).join('') +
          '</div>' +
        '</div>',
      showStarterCards: true,
      showStarterCardList: false,
    };
  }

  function getFaqSuggestionsMarkup() {
    if (!state.open || state.activePanel !== 'chats' || state.faqSuggestionsDismissed || state.messages.length > 1) return '';
    var suggestions = getContextualSuggestions(String(state.inputValue || ''), getSuggestionCandidates(), state.faqSuggestions);
    if (!suggestions.length) return '';

    return (
      '<div class="widget-faq-suggestions" aria-label="Suggested questions">' +
        '<strong class="widget-faq-suggestions__title">Suggestions for you</strong>' +
        suggestions.map(function (suggestion) {
          return (
            '<button type="button" class="widget-faq-chip" data-faq-suggestion="' + escapeHtml(suggestion) + '">' +
              escapeHtml(suggestion) +
            '</button>'
          );
        }).join('') +
      '</div>'
    );
  }

  function getFeedbackOverlayMarkup() {
    if (!state.feedbackOpen) return '';

    var stars = Array.from({ length: 5 }, function (_, index) {
      var value = index + 1;
      return (
        '<button type="button" class="widget-feedback-star' + (value <= state.feedbackRating ? ' is-active' : '') + '" data-feedback-rating="' + value + '" aria-label="' + value + ' star' + (value === 1 ? '' : 's') + '">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 3.1 6.29 6.94 1.01-5.02 4.9 1.18 6.9L12 18.98 5.8 21.7l1.18-6.9-5.02-4.9 6.94-1.01Z"></path></svg>' +
        '</button>'
      );
    }).join('');

    return (
      '<div class="widget-feedback-overlay widget-page-design" style="' + escapeHtml(pageStyle('reviewPage')) + '" role="region" aria-label="Leave feedback">' +
        '<div class="widget-feedback-card">' +
          '<div class="widget-feedback-header">' +
            '<div>' +
              '<h4>' + pageIcon('reviewPage', 'FiStar') + escapeHtml(getFlow().reviewTitle) + '</h4>' +
              '<p>' + escapeHtml(getFlow().reviewDescription) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="widget-feedback-rating" aria-label="Rating selector">' + stars + '</div>' +
          '<label class="widget-feedback-field">' +
            '<span>Your feedback</span>' +
            '<textarea rows="5" class="widget-feedback-textarea" placeholder="' + escapeHtml(pageCopy('reviewPage', 'placeholder', 'What went well, and what could be better?')) + '">' + escapeHtml(state.feedbackText) + '</textarea>' +
          '</label>' +
          '<div class="widget-feedback-actions">' +
            '<button type="button" class="widget-feedback-secondary" ' + (state.feedbackSubmitting ? 'disabled' : '') + '>Cancel</button>' +
            '<button type="button" class="widget-feedback-primary" ' + (state.feedbackSubmitting || state.feedbackRating < 1 || !String(state.feedbackText || '').trim() ? 'disabled' : '') + '>' + (state.feedbackSubmitting ? 'Submitting...' : escapeHtml(pageCopy('reviewPage', 'submitLabel', 'Submit feedback'))) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function getHandoffOverlayMarkup() {
    if (!state.awaitingVisitorName) return '';

    var contactMarkup = '<label class="widget-handoff-field"><span>' + escapeHtml(pageCopy('contactForm', 'nameLabel', 'Name')) + '</span><input maxlength="120" type="text" class="widget-handoff-input" data-handoff-field="name" required value="' + escapeHtml(state.handoffName) + '" placeholder="Your name" autocomplete="name" /></label>' +
        (getFlow().showEmail ? '<label class="widget-handoff-field"><span>' + escapeHtml(pageCopy('contactForm', 'emailLabel', 'Email')) + '</span><input maxlength="120" type="email" class="widget-handoff-input" data-handoff-field="email" ' + (getFlow().requireEmail ? 'required' : '') + ' value="' + escapeHtml(state.handoffEmail) + '" placeholder="you@example.com" autocomplete="email" /></label>' : '') +
        (getFlow().showPhone ? '<label class="widget-handoff-field"><span>' + escapeHtml(pageCopy('contactForm', 'phoneLabel', 'Phone')) + '</span><input maxlength="120" type="tel" class="widget-handoff-input" data-handoff-field="phone" ' + (getFlow().requirePhone ? 'required' : '') + ' value="' + escapeHtml(state.handoffPhone) + '" placeholder="+47 123 45 678" autocomplete="tel" /></label>' : '');

    return (
      '<div class="widget-handoff-overlay widget-page-design" style="' + escapeHtml(pageStyle('contactForm')) + '" role="region" aria-label="Human support request">' +
        '<div class="widget-handoff-card form-spacing-' + getFlow().formStyle + '">' +
          '<div class="widget-handoff-header">' +
            '<div>' +
              '<h4>' + pageIcon('contactForm', 'FiUser') + escapeHtml(getFlow().contactTitle) + '</h4>' +
              '<p>' + escapeHtml(getFlow().contactDescription) + '</p>' +
            '</div>' +
          '</div>' +
          '<fieldset class="widget-handoff-grid widget-request-fields"' + (state.sending ? ' disabled' : '') + '>' +
            '<label class="widget-feedback-field"><span>Your message<b aria-hidden="true"> *</b></span><textarea data-handoff-field="message" class="widget-handoff-input" rows="3" maxlength="300" required>' + escapeHtml(state.pendingHumanSupportText) + '</textarea></label>' +
            contactMarkup + '</fieldset>' +
          '<div class="widget-handoff-actions">' +
            '<button type="button" class="widget-handoff-submit" ' + ((!state.pendingHumanSupportText.trim() || state.sending || validateContact(getFlow(), { name: state.handoffName, email: state.handoffEmail, phone: state.handoffPhone })) ? 'disabled' : '') + '>' + escapeHtml(pageCopy('contactForm', 'submitLabel', 'Start conversation')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  var supportPollTimer = null;
  var MAX_WIDGET_MESSAGE_CHARS = 300;

  function clearSupportState() {
    setSupportStatus('');
    state.supportSessionId = '';
    state.supportSnapshot = '';
    state.supportTypingAt = '';
    window.localStorage.removeItem('vintra-support-session:' + WIDGET_KEY);
  }

  function stopSupportPolling() {
    state.supportPolling = false;
    if (supportPollTimer) {
      window.clearInterval(supportPollTimer);
      supportPollTimer = null;
    }
  }

  var lastSupportPollAt = 0;
  var supportPollInFlight = false;
  async function syncSupportChat() {
    if (supportPollInFlight || state.sending) return;
    if (document.hidden || (!state.open && Date.now() - lastSupportPollAt < 15000)) return;
    lastSupportPollAt = Date.now();
    if (!getFlow().supportEnabled) return;
    if (!state.sessionId && !state.supportSessionId) return;
    var session = state.supportSessionId || state.sessionId;
    supportPollInFlight = true;
    try {
      var response = await fetchWithEmbedToken(
        ORIGIN + '/api/widget/support?key=' + encodeURIComponent(WIDGET_KEY) + '&sessionId=' + encodeURIComponent(session),
        { mode: 'cors' }
      );
      if (state.sending || !getFlow().supportEnabled || session !== (state.supportSessionId || state.sessionId)) return;

      if (response.status === 404) {
        stopSupportPolling();
        clearSupportState();
        render();
        return;
      }

      var json = await response.json();

      if (!response.ok) {
        if (response.status === 429 && json && json.captchaRequired && json.captchaQuestion && json.captchaToken) {
          try {
            var solved = await solveCaptchaChallenge(json.captchaQuestion, json.captchaToken);
            if (solved) {
              window.setTimeout(sendMessage, 0);
              return;
            }
          } catch (captchaError) {
            state.error = captchaError instanceof Error ? captchaError.message : 'Failed to verify captcha';
            render();
            return;
          }
        }
        if (response.status === 429 && json && json.retryAfterSeconds) {
          state.error = 'Please wait ' + json.retryAfterSeconds + 's before sending another message.';
          render();
          return;
        }
        throw new Error(json && json.error ? json.error : 'Failed to sync support chat');
      }

      var nextStatus = json.status || state.supportStatus || 'needs-human';
      if (json.countryCode) {
        state.countryCode = String(json.countryCode).toUpperCase();
      }
      var nextSupportTypingAt = json.supportTypingAt ? String(json.supportTypingAt) : '';
      var supportTypingChanged = nextSupportTypingAt !== state.supportTypingAt;
      state.supportTypingAt = nextSupportTypingAt;
      var nextMessages = Array.isArray(json.messages) ? json.messages.map(mapMessage) : [];
      var nextSnapshot = JSON.stringify({
        status: nextStatus,
        messageCount: Number(json.messageCount || nextMessages.length || 0),
        messages: nextMessages.map(function (msg) {
          return {
            id: msg.id,
            role: msg.role,
            text: msg.text,
            attachments: Array.isArray(msg.attachments) ? msg.attachments.map(function (attachment) { return attachment.url; }) : [],
            createdAt: msg.createdAt,
          };
        }),
      });

      if (nextSnapshot === state.supportSnapshot) {
        setSupportStatus(nextStatus);
        if (supportTypingChanged) {
          render();
        }
        return;
      }

      state.supportSnapshot = nextSnapshot;
      setSupportStatus(nextStatus);
      updateSupportMessages(nextMessages);

      if (!hasResumableSupportStatus(state.supportStatus)) {
        stopSupportPolling();
      }

      render();
    } catch (error) {
      setDebug('Support sync failed\\n' + (error && error.message ? error.message : String(error)));
    } finally {
      supportPollInFlight = false;
    }
  }

  function startSupportPolling() {
    if (!state.sessionId) return;
    if (supportPollTimer) return;
    state.supportPolling = true;
    supportPollTimer = window.setInterval(syncSupportChat, 3000);
  }

  var visitorTypingTimer = null;

  async function updateVisitorTyping(isTyping) {
    if (!state.sessionId || state.activePanel !== 'support' || !(state.supportStatus === 'needs-human' || state.supportStatus === 'open')) {
      return;
    }

    try {
      await fetchWithEmbedToken(ORIGIN + '/api/widget/support', {
        method: 'POST',
        mode: 'cors',
        body: JSON.stringify({
          widgetKey: WIDGET_KEY,
          sessionId: state.supportSessionId || state.sessionId,
          typing: Boolean(isTyping)
        })
      }, true);
    } catch (error) {
      setDebug('Visitor typing sync failed\\n' + (error && error.message ? error.message : String(error)));
    }
  }

  async function loadTasks() {
    var session = state.supportSessionId || state.sessionId;
    if (!session || document.hidden || !isTasksTabEnabled() || state.taskSubmitting) return;
    var version = ++state.taskLoadVersion;
    state.tasksLoading = !state.tasks.length && !state.taskFormOpen;
    render();
    try {
      var response = await fetchWithEmbedToken(
        ORIGIN + '/api/widget/tasks?key=' + encodeURIComponent(WIDGET_KEY) + '&sessionId=' + encodeURIComponent(session),
        { mode: 'cors' }
      );
      var json = await response.json();
      if (!response.ok || !Array.isArray(json.tasks)) throw new Error('Failed to load tasks');
      if (version !== state.taskLoadVersion) return;
      if (state.tasks.length && !json.tasks.length) state.ticketSubmitted = false;
      state.tasks = json.tasks;
      if (state.taskNotice === 'Failed to load tasks') state.taskNotice = '';
    } catch {
      if (version === state.taskLoadVersion) state.taskNotice = 'Failed to load tasks';
    } finally {
      if (version === state.taskLoadVersion) { state.tasksLoading = false; render(); }
    }
  }

  async function submitTask(taskId) {
    var draft = taskId && state.replyDrafts[taskId];
    var description = (draft ? draft.text : state.taskDescription).trim();
    if (!getFlow().allowVisitorCreation || state.taskSubmitting || !description) return;
    var contactError = validateContact(getFlow(), { name: state.handoffName, email: state.handoffEmail, phone: state.handoffPhone });
    if (!taskId && contactError) { state.taskNotice = contactError; render(); return; }
    if (!state.sessionId) { state.sessionId = crypto.randomUUID(); writeStoredSessionId(state.sessionId); }
    if (!state.supportSessionId) {
      state.supportSessionId = state.sessionId;
      window.localStorage.setItem('vintra-support-session:' + WIDGET_KEY, state.supportSessionId);
    }
    var contact = { name: state.handoffName.trim(), email: getFlow().showEmail ? state.handoffEmail.trim() : '', phone: getFlow().showPhone ? state.handoffPhone.trim() : '' };
    if (!taskId) state.taskRequestId = state.taskRequestId || crypto.randomUUID();
    state.taskLoadVersion++;
    state.tasksLoading = false;
    state.taskSubmitting = true;
    state.taskNotice = '';
    render();
    try {
      var response = await fetchWithEmbedToken(ORIGIN + '/api/widget/tasks', {
        method: 'POST', mode: 'cors',
        body: JSON.stringify({
          widgetKey: WIDGET_KEY, sessionId: state.supportSessionId, description: description,
          ...(taskId ? { taskId: taskId, requestId: draft.id } : {
            requestId: state.taskRequestId, title: state.taskTitle.trim() || description.split('\\n')[0].slice(0, 100),
            visitorName: contact.name, visitorEmail: contact.email, visitorPhone: contact.phone
          })
        })
      });
      var json = await response.json();
      if (!response.ok || !json.task || !json.task.id) throw new Error(json.error || 'Failed to create task');
      state.tasks = [json.task].concat(state.tasks.filter(function (task) { return task.id !== json.task.id; }));
      if (taskId) {
        delete state.replyDrafts[taskId];
        return;
      }
      writeStoredContactValue(contact);
      state.contactSaved = true;
      state.taskTitle = state.taskDescription = state.taskRequestId = '';
      state.taskFormOpen = false;
      state.ticketSubmitted = true;
      state.taskNotice = 'Ticket submitted.';
      mount.querySelector('.chat-body')?.scrollTo({ top: 0 });
    } catch (error) {
      state.taskNotice = error instanceof TypeError ? 'Failed to create task' : error.message;
      mount.querySelector('.chat-body')?.scrollTo({ top: 0 });
    } finally {
      state.taskSubmitting = false;
      render();
    }
  }

  function scheduleVisitorTypingSync() {
    if (visitorTypingTimer) {
      window.clearTimeout(visitorTypingTimer);
      visitorTypingTimer = null;
    }

    if (!state.sessionId || !(state.supportStatus === 'needs-human' || state.supportStatus === 'open')) {
      void updateVisitorTyping(false);
      return;
    }

    if (!String(state.inputValue || '').trim()) {
      void updateVisitorTyping(false);
      return;
    }

    visitorTypingTimer = window.setTimeout(function () {
      void updateVisitorTyping(true);
    }, 450);
  }

  function openSupportForm(text) {
    state.pendingHumanSupportText = text || uiText(supportCopy.request);
    state.awaitingVisitorName = true;
    state.handoffFormOpen = true;
    writeStoredHandoffValue({
      open: true, name: state.handoffName, email: state.handoffEmail,
      phone: state.handoffPhone, pendingText: state.pendingHumanSupportText
    });
    render();
  }

  async function submitHumanHandoff() {
    var name = String(state.handoffName || '').trim();
    var email = getFlow().showEmail ? String(state.handoffEmail || '').trim() : '';
    var phone = getFlow().showPhone ? String(state.handoffPhone || '').trim() : '';
    var pendingText = String(state.pendingHumanSupportText || '').trim();
    if (!pendingText) return;

    if (!getFlow().supportEnabled) return;
    var contactError = validateContact(getFlow(), { name: name, email: email, phone: phone });
    if (contactError) { state.error = contactError; render(); return; }
    if (state.sending) return;

    state.sending = true;
    state.error = '';
    render();

    try {
      var humanSupportResponse = await fetchWithEmbedToken(ORIGIN + '/api/widget/chat', {
        method: 'POST',
        mode: 'cors',
        body: JSON.stringify({
          widgetKey: WIDGET_KEY,
          sessionId: state.supportSessionId || state.sessionId || undefined,
          requestHumanSupport: true,
          visitorName: name,
          visitorEmail: email,
          visitorPhone: phone,
          supportRequestText: pendingText,
          countryCode: state.countryCode || undefined,
          pageTitle: document.title,
          pageUrl: window.location.href
        })
      });

      var humanSupportJson = await humanSupportResponse.json();

      if (!humanSupportResponse.ok) {
        if (humanSupportResponse.status === 429 && humanSupportJson && humanSupportJson.captchaRequired && humanSupportJson.captchaQuestion && humanSupportJson.captchaToken) {
          try {
            var humanSolved = await solveCaptchaChallenge(humanSupportJson.captchaQuestion, humanSupportJson.captchaToken);
            if (humanSolved) {
              window.setTimeout(submitHumanHandoff, 0);
              return;
            }
          } catch (captchaError) {
            state.error = captchaError instanceof Error ? captchaError.message : 'Failed to verify captcha';
            render();
            return;
          }
        }
        if (humanSupportResponse.status === 429 && humanSupportJson && humanSupportJson.retryAfterSeconds) {
          state.error = 'Please wait ' + humanSupportJson.retryAfterSeconds + 's before sending another message.';
          render();
          return;
        }
        throw new Error(humanSupportJson && humanSupportJson.error ? humanSupportJson.error : 'Failed to process chat');
      }

      if (!humanSupportJson.supportRequested && !humanSupportJson.humanRequestQueued) {
        throw new Error(humanSupportJson.reply || 'Failed to process chat');
      }
      state.sessionId = state.sessionId || humanSupportJson.sessionId;
      writeStoredSessionId(state.sessionId);
      state.countryCode = String(humanSupportJson.countryCode || state.countryCode || '').toUpperCase();
      state.awaitingVisitorName = false;
      state.pendingHumanSupportText = '';
      state.handoffFormOpen = false;
      writeStoredContactValue({ name: name, email: email, phone: phone });
      state.contactSaved = true;
      state.inputValue = '';
      writeStoredDraftValue('');
      writeStoredHandoffValue(null);
      state.activeConversationCardId = '';
      state.starterCardPageIndex = 0;
      state.supportTypingAt = '';
      setSupportStatus(humanSupportJson.status || 'needs-human');
      state.supportSessionId = humanSupportJson.sessionId || state.supportSessionId || state.sessionId;
      window.localStorage.setItem('vintra-support-session:' + WIDGET_KEY, state.supportSessionId);

      if (humanSupportJson.humanRequestQueued) {
        var createdAt = new Date().toISOString();
        updateSupportMessages([
          { id: 'request-' + createdAt, role: 'user', text: pendingText, createdAt: createdAt },
          { id: 'ack-' + createdAt, role: 'assistant', text: humanSupportJson.reply || supportCopy.queued, createdAt: createdAt }
        ]);
      }
      state.sending = false;
      switchChannel('support');
      state.supportSnapshot = '';
      startSupportPolling();
      void syncSupportChat();
      if (isTasksTabEnabled()) void loadTasks();
    } catch (error) {
      state.error = error instanceof Error ? error.message : 'Failed to process chat';
    } finally {
      void updateVisitorTyping(false);
      state.sending = false;
      render();
    }
  }

  async function loadEmbedToken(forceRefresh, includeConfig) {
    if (EMBED_TOKEN && !forceRefresh && !includeConfig) return;

    var url = ORIGIN + '/api/widget/embed-token?key=' + encodeURIComponent(WIDGET_KEY);
    var response = await fetch(url + (includeConfig ? '&includeConfig=1' : ''), {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      headers: {
        'X-Vintra-Fingerprint': FINGERPRINT_LIGHT,
        ...(DEBUG_MODE ? { 'X-Vintra-Debug': '1' } : {}),
        ...(APP_ORIGIN ? { 'X-Vintra-App-Origin': APP_ORIGIN } : {})
      }
    });

    var json = await response.json();

    if (!response.ok) {
      throw new Error(json && json.error ? json.error : 'Failed to load widget token');
    }

    EMBED_TOKEN = String(json.token || '');
    if (!EMBED_TOKEN) {
      throw new Error('Missing widget token');
    }

    return json.config;
  }

  async function fetchWithEmbedToken(url, options, retryOnForbidden) {
    await loadEmbedToken();

    var nextOptions = { ...options };
    nextOptions.headers = {
      ...widgetHeaders(),
      ...(nextOptions.headers || {})
    };

    var response = await fetch(url, nextOptions);
    if (response.status !== 403 || retryOnForbidden === false) {
      return response;
    }

    EMBED_TOKEN = '';
    await loadEmbedToken(true);
    nextOptions.headers = {
      ...widgetHeaders(),
      ...(options && options.headers ? options.headers : {})
    };

    return fetch(url, nextOptions);
  }

  async function solveCaptchaChallenge(challengeQuestion, challengeToken) {
    var answer = window.prompt(String(challengeQuestion || '') + '\\n\\nEnter the answer to continue:');
    if (!answer) {
      return false;
    }

    var response = await fetch(ORIGIN + '/api/widget/captcha/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Vintra-Fingerprint': FINGERPRINT_LIGHT,
        ...(APP_ORIGIN ? { 'X-Vintra-App-Origin': APP_ORIGIN } : {}),
        ...(DEBUG_MODE ? { 'X-Vintra-Debug': '1' } : {})
      },
      mode: 'cors',
      body: JSON.stringify({
        widgetKey: WIDGET_KEY,
        sessionId: (state.awaitingVisitorName || state.activePanel === 'support' ? state.supportSessionId : '') || state.sessionId || '',
        fingerprint: FINGERPRINT_LIGHT,
        challengeToken: challengeToken,
        answer: answer
      })
    });

    var json = await response.json();
    if (!response.ok) {
      throw new Error(json && json.error ? json.error : 'Failed to verify captcha');
    }

    CAPTCHA_TOKEN = String(json.captchaToken || '');
    writeStoredCaptchaToken(CAPTCHA_TOKEN);
    return true;
  }

  var widgetActionsBound = false;
  var builtinTranslations = ${getBuiltinWidgetTranslations.toString()};
  var languageNames = { no: 'Norsk', en: 'English', sv: 'Svenska', da: 'Dansk', de: 'Deutsch', fi: 'Suomi', is: 'Íslenska' };
  var builtinTranslationCache = {};
  function uiText(text) {
    var builtin = builtinTranslationCache[state.uiLanguage] || (builtinTranslationCache[state.uiLanguage] = builtinTranslations(state.uiLanguage));
    return builtin[text] || state.translations[text] || text;
  }
  function getLanguages() {
    var config = getAssistantConfig().localization || {};
    var primary = Object.prototype.hasOwnProperty.call(languageNames, config.defaultLanguage) ? config.defaultLanguage : 'no';
    return { enabled: config.enabled === true, primary: primary, allowed: Array.from(new Set([primary].concat(config.allowedLanguages || []))).filter(function(code) { return Object.prototype.hasOwnProperty.call(languageNames, code); }) };
  }
  async function translateWidget(language) {
    var request = ++state.translationRequest;
    state.uiLanguage = language;
    try { window.localStorage.setItem('vintra-widget-language:' + WIDGET_KEY, language); } catch (error) {}
    state.translations = state.translationCache[language] || {};
    state.translationLoading = !(state.translationCache[language] || (language === getLanguages().primary && ['no', 'en'].includes(language)));
    state.translationError = false;
    render();
    if (!state.translationLoading) return;
    try {
      var response = await fetchWithEmbedToken(ORIGIN + '/api/widget/translate', { method: 'POST', mode: 'cors', body: JSON.stringify({ widgetKey: WIDGET_KEY, language: language }) });
      if (!response.ok) throw new Error('Translation unavailable');
      var result = await response.json();
      if (request !== state.translationRequest) return;
      state.translations = result.translations || {};
      state.translationCache[language] = state.translations;
      try { window.localStorage.setItem('vintra-widget-language:' + WIDGET_KEY, language); } catch (error) {}
    } catch (error) {
      if (request === state.translationRequest) state.translationError = true;
    } finally {
      if (request === state.translationRequest) { state.translationLoading = false; render(); }
    }
  }
  function translationNoticeMarkup() {
    return (state.translationLoading ? '<span class="widget-translation-status" role="status">' + escapeHtml(uiText('Loading...')) + '</span>' : '') +
      (state.translationError ? '<div class="widget-translation-notice" role="status"><span>' + escapeHtml(uiText('Could not translate this content.')) + '</span><button type="button" class="widget-translation-retry">' + escapeHtml(uiText('Try again')) + '</button></div>' : '') +
      (state.error ? '<div class="widget-inline-error" role="alert">' + escapeHtml(state.error) + '</div>' : '');
  }
  function languageSelectorMarkup() {
    var config = getLanguages();
    if (!config.enabled) return '';
    var label = escapeHtml(uiText('Choose language'));
    return '<details class="widget-language-picker"' + (state.languageMenuOpen ? ' open' : '') + '><summary class="widget-language-trigger" aria-label="' + label + '" title="' + label + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 8 6 6m-7 0 6-6 2-3M2 5h12M7 2h1m14 20-5-11-5 11m2-4h6"/></svg></summary><div class="widget-language-menu" aria-label="' + label + '"><span class="widget-language-heading">' + label + '</span>' + config.allowed.map(function(code) {
      var selected = state.uiLanguage === code;
      return '<button type="button" class="widget-language-option" data-widget-language="' + code + '" aria-pressed="' + selected + '" lang="' + (code === 'no' ? 'nb' : code) + '"><span class="widget-language-code" aria-hidden="true">' + code.toUpperCase() + '</span><span>' + languageNames[code] + '</span>' + (selected ? '<svg class="widget-language-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>' : '') + '</button>';
    }).join('') + '</div></details>';
  }
  function startCardMarkup() {
    var card = getAssistantConfig().startCard;
    if (!card || !card.enabled || !card.text || state.open || state.hasOpenedOnce || state.startCardDismissed) return '';
    return '<aside class="widget-start-card"><button type="button" class="widget-start-card-close" aria-label="Close">×</button><button type="button" class="widget-start-card-message">' + escapeHtml(card.text) + '<strong>' + escapeHtml(getTitle(state.config)) + '</strong></button></aside>';
  }
  function translateRenderedCopy() {
    mount.lang = state.uiLanguage === 'no' ? 'nb' : state.uiLanguage;
    var walker = document.createTreeWalker(mount, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      var parent = node.parentElement;
      if (!parent || parent.closest('textarea, input, select, .message, [data-original-text], [translate="no"], script, style')) continue;
      var current = node.textContent.trim();
      var original = node.__vintraSource && current === node.__vintraTranslated ? node.__vintraSource : current;
      node.__vintraSource = original;
      node.__vintraTranslated = uiText(original);
      if (original) node.textContent = node.textContent.replace(current, node.__vintraTranslated);
    }
    mount.querySelectorAll('[placeholder], [aria-label], [title]').forEach(function(element) {
      ['placeholder', 'aria-label', 'title'].forEach(function(attribute) {
        var value = element.getAttribute(attribute);
        if (value) element.setAttribute(attribute, uiText(value));
      });
    });
  }
  function closeActiveForm() {
    if (state.sending || state.feedbackSubmitting || state.taskSubmitting) return;
    if (state.awaitingVisitorName) {
        state.awaitingVisitorName = false;
        state.handoffFormOpen = false;
        if (state.activePanel === 'support' && !state.feedbackOpen) {
          state.inputValue = state.pendingHumanSupportText;
          writeStoredDraftValue(state.inputValue);
        }
        state.error = '';
        writeStoredHandoffValue({
          open: false,
          name: state.handoffName,
          email: state.handoffEmail,
          phone: state.handoffPhone,
          pendingText: state.pendingHumanSupportText
        });
        render();


    } else { state.feedbackOpen = false; state.feedbackText = ''; state.feedbackRating = 0; render(); }
  }
  function bindWidgetActions() {
    if (widgetActionsBound) return;
    widgetActionsBound = true;
    mount.addEventListener('toggle', function(event) {
      if (event.target.matches?.('.widget-language-picker')) state.languageMenuOpen = event.target.open;
      if (event.target.matches?.('.widget-support-details')) {
        var id = event.target.getAttribute('data-task-details');
        state.expandedTaskIds = state.expandedTaskIds.filter(function (item) { return item !== id; });
        if (event.target.open) state.expandedTaskIds.push(id);
      }
    }, true);
    if (typeof document !== 'undefined') document.addEventListener?.('pointerdown', function(event) {
      var picker = mount.querySelector('.widget-language-picker');
      if (picker && picker.open && !event.composedPath().includes(picker)) { picker.open = false; state.languageMenuOpen = false; }
    });

    mount.addEventListener('pointerdown', function (event) {
      var target = event.target;
      if (!target || !target.closest) return;

      if (target.closest('.chat-footer')) {
        state.composerFocused = true;
        if (target.closest('button')) event.preventDefault();
      } else {
        state.composerFocused = false;
      }

      syncComposerMode();
    });

    mount.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || !target.closest) return;

      var button = target.closest('button');
      if (!button) return;

      if (button.hasAttribute('data-widget-language')) {
        var language = button.getAttribute('data-widget-language');
        if (getLanguages().allowed.includes(language)) { state.languageMenuOpen = false; void translateWidget(language); mount.querySelector('.widget-language-trigger')?.focus(); }
        return;
      }
      if (button.classList.contains('widget-start-card-close')) { state.startCardDismissed = true; render(); return; }
      if (button.classList.contains('widget-start-card-message')) {
        state.open = true;
        state.hasOpenedOnce = true;
        render();
        if (!state.compactViewport) focusComposerInput();
        return;
      }
      if (button.classList.contains('widget-translation-retry')) { void translateWidget(state.uiLanguage); return; }

      if (button.classList.contains('widget-icon')) {
        state.open = !state.open;
        if (state.open) {
          state.hasOpenedOnce = true;
          state.hasUnreadWhileClosed = false;
          if (state.configLoaded) refreshFaqSuggestions();
          state.composerFocused = false;
          if (state.configLoaded && state.activePanel === 'tasks') {
            void loadTasks();
          }
        }
        if (!state.open) {
          state.composerFocused = false;
          state.activeConversationCardId = '';
          state.starterCardPageIndex = 0;
        }
        render();
        state.focusWhenReady = state.open && !state.configLoaded && event.detail === 0;
        if (state.open && state.configLoaded && event.detail === 0) focusComposerInput();
        else if (!state.open) mount.querySelector('.widget-icon')?.focus();
        return;
      }

      if (button.classList.contains('close-btn')) {
        state.open = false;
        state.composerFocused = false;
        state.activeConversationCardId = '';
        state.starterCardPageIndex = 0;
        void updateVisitorTyping(false);
        render();
        mount.querySelector('.widget-icon')?.focus();
        return;
      }

      if (button.classList.contains('widget-review-open')) {
        if (!getFlow().reviewsEnabled) return;
        state.feedbackOpen = true;
        render();
        return;
      }


      if (button.classList.contains('widget-faq-chip')) {
        var suggestion = String(button.getAttribute('data-faq-suggestion') || button.textContent || '').trim();
        if (suggestion) {
          state.inputValue = uiText(suggestion);
          state.activeConversationCardId = '';
          state.starterCardPageIndex = 0;
          state.faqSuggestionsDismissed = true;
          state.faqSuggestions = [];
          render();
          sendMessage();
        }
        return;
      }

      if (button.classList.contains('widget-starter-card')) {
        var cardId = String(button.getAttribute('data-starter-card-id') || '').trim();
        var card = getConversationCards(state.config).find(function(item) { return item.id === cardId; });
        if (card) {
          var action = cardAction(card);
          if (action.type === 'menu') {
            state.activeConversationCardId = cardId;
            render();
          } else {
            state.inputValue = uiText(action.prompt);
            state.activeConversationCardId = '';
            state.faqSuggestionsDismissed = true;
            state.faqSuggestions = [];
            render();
            sendMessage();
          }
        }
        return;
      }

      if (button.classList.contains('widget-starter-options__back')) {
        state.activeConversationCardId = '';
        render();
        return;
      }

      if (button.hasAttribute('data-starter-page')) {
        var pageIndex = Number(button.getAttribute('data-starter-page') || 0);
        if (Number.isFinite(pageIndex)) {
          state.starterCardPageIndex = Math.max(0, pageIndex);
          render();
        }
        return;
      }

      if (button.classList.contains('widget-starter-option')) {
        var prompt = String(button.getAttribute('data-starter-prompt') || '').trim();
        if (prompt) {
          state.inputValue = uiText(prompt);
          state.activeConversationCardId = '';
          state.starterCardPageIndex = 0;
          state.faqSuggestionsDismissed = true;
          state.faqSuggestions = [];
          render();
          sendMessage();
        }
        return;
      }

      if (button.classList.contains('widget-feedback-star')) {
        var rating = Number(button.getAttribute('data-feedback-rating') || 0);
        if (rating >= 1 && rating <= 5) {
          state.feedbackRating = rating;
          render();
        }
        return;
      }

      if (button.classList.contains('widget-feedback-close') || (button.classList.contains('widget-feedback-secondary') && button.closest('.widget-feedback-overlay'))) {
        state.feedbackOpen = false;
        state.feedbackText = '';
        state.feedbackRating = 0;
        render();
        return;
      }

      if (button.classList.contains('widget-reset-chat')) {
        if (state.sending) return;
        state.sessionId = crypto.randomUUID();
        writeStoredSessionId(state.sessionId);
        state.aiMessages = [];
        state.messages = [];
        state.inputValue = '';
        state.channelDrafts.chats = '';
        state.activeConversationCardId = '';
        state.faqSuggestionsDismissed = false;
        state.starterCardPageIndex = 0;
        state.activePanel = 'chats';
        state.awaitingVisitorName = false;
        state.handoffFormOpen = false;
        writeStoredHandoffValue(null);
        writeStoredDraftValue('');
        state.error = '';
        CAPTCHA_TOKEN = '';
        render();
        if (!state.compactViewport) focusComposerInput();
        return;
      }
      if (button.classList.contains('widget-start-support')) { openSupportForm(state.inputValue.trim()); return; }
      if (button.hasAttribute('data-widget-panel')) {
        if (state.sending || state.taskSubmitting || state.feedbackSubmitting) return;
        if (state.activePanel === 'support' && state.inputValue && !state.awaitingVisitorName) void updateVisitorTyping(false);
        if (state.awaitingVisitorName || state.feedbackOpen) {
          closeActiveForm();
          if (button.classList.contains('chat-header-back')) return;
        }
        var nextPanel = String(button.getAttribute('data-widget-panel') || 'chats');
        if (nextPanel === 'chats' && state.assistantEnabled === false) nextPanel = 'support';
        switchChannel(nextPanel);
        render();
        if (nextPanel === 'tasks') {
          mount.querySelector('.chat-header-back')?.focus();
          void loadTasks();
        } else if (!state.compactViewport) {
          focusComposerInput();
        }
        return;
      }

      if (button.hasAttribute('data-lightbox-image')) {
        state.lightboxImageUrl = String(button.getAttribute('data-lightbox-image') || '');
        render();
        return;
      }

      if (button.hasAttribute('data-close-lightbox')) {
        state.lightboxImageUrl = '';
        render();
        return;
      }

      if (button.classList.contains('widget-feedback-primary') && !button.classList.contains('widget-task-submit')) {
        submitFeedback();
        return;
      }

      if (button.classList.contains('widget-task-reply')) {
        void submitTask(button.getAttribute('data-reply-id'));
        return;
      }
      if (button.classList.contains('widget-request-new') || button.classList.contains('widget-request-cancel')) {
        state.taskFormOpen = button.classList.contains('widget-request-new');
        state.taskNotice = '';
        render();
        if (state.taskFormOpen) mount.querySelector('[data-task-field="title"]')?.focus();
        return;
      }

      if (button.classList.contains('widget-task-submit')) {
        submitTask();
        return;
      }

      if (button.classList.contains('send-btn')) {
        markOrbActivity();
        sendMessage();
        return;
      }

      if (button.classList.contains('widget-handoff-submit')) {
        submitHumanHandoff();
      }
    });

    mount.addEventListener('input', function (event) {
      var target = event.target;
      if (!target) return;

      if (target.tagName === 'TEXTAREA' && target.classList && target.classList.contains('widget-feedback-textarea')) {
        state.feedbackText = target.value;
        var feedbackSubmit = mount.querySelector('.widget-feedback-overlay .widget-feedback-primary');
        if (feedbackSubmit) feedbackSubmit.disabled = state.feedbackSubmitting || state.feedbackRating < 1 || !String(state.feedbackText || '').trim();
        return;
      }

      if (target.matches('.chat-footer textarea')) {
        if (event.isComposing) return;
        var nextValue = truncateTextByCharacters(String(target.value || ''), MAX_WIDGET_MESSAGE_CHARS);
        if (target.value !== nextValue) {
          target.value = nextValue;
        }
        state.inputValue = nextValue;
        writeStoredDraftValue(nextValue);
        if (nextValue) {
          state.activeConversationCardId = '';
          state.starterCardPageIndex = 0;
        }
        markOrbActivity();
        scheduleVisitorTypingSync();
        render();
        return;
      }

      if (target.hasAttribute('data-task-reply')) {
        var taskId = target.getAttribute('data-task-reply');
        state.replyDrafts[taskId] = { id: crypto.randomUUID(), text: target.value };
        target.nextElementSibling.disabled = state.taskSubmitting || !target.value.trim();
        return;
      }
      if (target.hasAttribute('data-task-field')) {
        if (target.getAttribute('data-task-field') === 'title') state.taskTitle = target.value;
        else state.taskDescription = target.value;
        state.taskRequestId = '';
        state.taskFormOpen = true;
        syncTaskSubmitState();
        return;
      }
      if (target.classList && target.classList.contains('widget-ticket-contact')) {
        state.taskFormOpen = true;
        state.taskRequestId = '';
        var contactField = target.getAttribute('data-contact-field');
        if (contactField === 'name') state.handoffName = target.value;
        if (contactField === 'email') state.handoffEmail = target.value;
        if (contactField === 'phone') state.handoffPhone = target.value;
        syncTaskSubmitState();
        return;
      }
      if (target.classList && target.classList.contains('widget-handoff-input')) {
        var field = String(target.getAttribute('data-handoff-field') || '').trim();
        var nextFieldValue = truncateTextByCharacters(String(target.value || ''), field === 'message' ? 300 : 120);
        if (target.value !== nextFieldValue) {
          target.value = nextFieldValue;
        }

        if (field === 'message') {
          state.pendingHumanSupportText = nextFieldValue;
        } else if (field === 'name') {
          state.handoffName = nextFieldValue;
        } else if (field === 'email') {
          state.handoffEmail = nextFieldValue;
        } else if (field === 'phone') {
          state.handoffPhone = nextFieldValue;
        }

        state.awaitingVisitorName = true;
        state.handoffFormOpen = true;
        writeStoredHandoffValue({
          open: true,
          name: state.handoffName,
          email: state.handoffEmail,
          phone: state.handoffPhone,
          pendingText: state.pendingHumanSupportText
        });
        syncHandoffSubmitState();
      }
    });

    mount.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && state.languageMenuOpen) { event.preventDefault(); event.stopPropagation(); state.languageMenuOpen = false; var picker = mount.querySelector('.widget-language-picker'); if (picker) picker.open = false; mount.querySelector('.widget-language-trigger')?.focus(); return; }
      if (event.key !== 'Escape' || !state.open) return;
      if (state.awaitingVisitorName || state.feedbackOpen) { closeActiveForm(); return; }
      if (!state.config || !state.config.headerStyle || !state.config.headerStyle.showCloseButton) return;
      state.open = false;
      state.composerFocused = false;
      state.activeConversationCardId = '';
      state.starterCardPageIndex = 0;
      void updateVisitorTyping(false);
      render();
      var launcher = mount.querySelector('.widget-icon');
      if (launcher) launcher.focus();
    });
  }

  function render() {
    if (!state.config || !shouldShowForCurrentLocation(state.config)) {
      hideHost();
      return;
    }

    showHost();

    var config = state.config || {};
    var bubbleStyle = config.bubbleStyle || {};
    var requestedFont = config.bodyStyle && config.bodyStyle.fontFamily;
    var fontFamily = Object.prototype.hasOwnProperty.call(FONT_FAMILIES, requestedFont) ? FONT_FAMILIES[requestedFont] : FONT_FAMILIES.inter;
    mount.style.setProperty('--widget-font', fontFamily);
    var theme = getThemeName(config);
    var themeVariables = THEME_VARS_BY_NAME[theme] || THEME_VARS_BY_NAME.modern || {};
    var themeStyle = Object.keys(themeVariables).map(function (name) { return name + ':' + themeVariables[name]; }).join(';');
    var appearance = getAppearance(config);
    var themeClass = classes([
      THEME_CLASS_BY_NAME[theme] || THEME_CLASS_BY_NAME.modern || 'theme-modern',
      appearance.glassLookEnabled ? 'theme-glass-look' : ''
    ]);
    var position = getPosition(config);
    var iconChoice = bubbleStyle.iconChoice || 'chat';
    var orbStyle = getOrbStyle(config);
    var bubbleIcon = renderConfiguredWidgetIconSlot(getInterfaceIcon('launcherIcon', '')) || renderIconSlot(icons[iconChoice] || icons.chat);
    var shouldAnimateBubble =
      bubbleStyle.animationType &&
      bubbleStyle.animationType !== 'none' &&
      shouldAnimateLauncher(state.open, state.hasOpenedOnce, state.hasUnreadWhileClosed, isWaitingForReply());
    var orbPhase = iconChoice === 'orb' ? getOrbPhase(orbStyle) : 'none';
    var orbGlyphList = iconChoice === 'orb' ? getOrbGlyphList(orbStyle, orbPhase) : [];
    var orbGlyph = orbGlyphList.length ? orbGlyphList[state.orbCycleTick % orbGlyphList.length] : '';
    mount.className = 'vintra-widget vintra-root position-' + position;
    applyViewportStateToMount();
    var stack = '<div class="vintra-stack ' + themeClass + '" style="' + escapeHtml(themeStyle) + '">';
    var pending = state.open && !state.configLoaded;
    var launcherLabel = pending ? uiText('Loading...') : uiText(state.open ? 'Close chat' : 'Open chat');
    var launcher =
      '<button type="button" class="' + escapeHtml(classes([
        'widget-icon launcher-custom',
        bubbleStyle.launcherPreset === 'mascot' ? 'widget-icon--mascot' : '',
        'border-' + (bubbleStyle.borderType || 'none'),
        'shadow-' + (bubbleStyle.shadowType || 'none'),
        shouldAnimateBubble ? 'animation-' + bubbleStyle.animationType : 'animation-none',
        'size-' + (bubbleStyle.sizeType || 'medium'),
        iconChoice === 'orb' ? 'widget-icon--orb' : '',
        iconChoice === 'orb' && orbPhase === 'hover' ? 'widget-icon--orb-hover' : '',
        iconChoice === 'orb' && orbPhase === 'reply' ? 'widget-icon--orb-replying' : '',
        iconChoice === 'orb' && orbPhase === 'inactive' ? 'widget-icon--orb-idle' : ''
      ])) + '" aria-busy="' + pending + '" aria-expanded="' + (state.open && state.configLoaded ? 'true' : 'false') + '" aria-label="' + escapeHtml(launcherLabel) + '">' +
        createLauncherArtwork(bubbleStyle.borderType, bubbleStyle.shape) +
        (pending ? '<span class="widget-launcher-spinner" aria-hidden="true"></span>' : '') +
        '<span class="widget-icon-inner" aria-hidden="true">' +
          (bubbleStyle.launcherPreset !== 'mascot' && iconChoice === 'orb' ? '<span class="' + classes([
            'widget-orb-avatar',
            'widget-icon--orb-mode-' + (orbPhase === 'hover' ? 'color-shift' : orbPhase === 'reply' ? 'pulse' : 'spin')
          ]) + '">' +
            ${serializeForJs(ORB_ICON_SVG)} +
          '</span>' : '') +
          (bubbleStyle.launcherPreset === 'mascot' ? '<span class="widget-mascot"><img src="' + escapeHtml(safeMascotUrl(bubbleStyle.mascotUrl) || ORIGIN + '/image/vintra-mascot.svg') + '" alt=""></span><span class="widget-launcher-label">' + escapeHtml(bubbleStyle.launcherLabel || 'Chat with us') + '</span>' : iconChoice === 'orb' && orbGlyph ? '<span class="widget-orb-overlay widget-orb-overlay--glyph widget-orb-overlay--' + orbPhase + '">' + escapeHtml(orbGlyph) + '</span>' : (iconChoice === 'orb' ? '' : bubbleIcon)) +
          (bubbleStyle.showStatus ? '<span class="status-dot"></span>' : '') +
        '</span>' +
      '</button>';

    if (!state.configLoaded) {
      // Reserve the panel's DOM slot to keep the same button and focus when ready.
      patchMarkup(mount, stack + '<div hidden></div>' + launcher + '</div>');
      return;
    }

    if (getWidgetChannels(state.assistantEnabled, getFlow().supportEnabled, getFlow().ticketsEnabled).indexOf(state.activePanel) < 0) switchChannel(getWidgetChannels(state.assistantEnabled, getFlow().supportEnabled, getFlow().ticketsEnabled)[0] || 'chats');
    if (!getFlow().supportEnabled) { state.supportStatus = ''; state.awaitingVisitorName = false; }
    var headerStyle = config.headerStyle || {};
    var bodyStyle = config.bodyStyle || {};
    var footerStyle = config.footerStyle || {};
    var headerCornerStyle = headerStyle.cornerStyle || (headerStyle.borderType === 'rounded' ? 'rounded' : 'square');
    var headerShowBorder = typeof headerStyle.showBorder === 'boolean' ? headerStyle.showBorder : (headerStyle.borderType === 'solid' || headerStyle.borderType === 'rounded');
    var footerCornerStyle = footerStyle.cornerStyle || (footerStyle.borderType === 'rounded' ? 'rounded' : 'square');
    var footerShowBorder = typeof footerStyle.showBorder === 'boolean' ? footerStyle.showBorder : (footerStyle.borderType === 'solid' || footerStyle.borderType === 'rounded');
    var assistantConfig = getAssistantConfig();
    var logoStyle = getLogoStyle(config);
    if (state.open && assistantConfig.faqSuggestionsEnabled && !state.faqSuggestionsDismissed && state.messages.length <= 1 && !state.faqSuggestions.length) {
      refreshFaqSuggestions();
    }
    var headerIconMarkup = renderConfiguredWidgetIconSlot(getInterfaceIcon('avatarIcon', ''));
    var avatarClass = 'avatar';
    var headerAvatar = getLogo(config)
      ? '<div class="' + avatarClass + ' avatar--image">' +
          '<img' +
            ' class="avatar-image avatar-image--img"' +
            ' alt=""' +
            ' aria-hidden="true"' +
            ' src="' + escapeHtml(getLogo(config)) + '"' +
            ' style="object-fit: contain; object-position: ' + logoStyle.focusX + '% ' + logoStyle.focusY + '%; transform: scale(' + (logoStyle.zoom / 100) + '); transform-origin: ' + logoStyle.focusX + '% ' + logoStyle.focusY + '%;"' +
          ' />' +
        '</div>'
      : (headerIconMarkup ? '<div class="' + avatarClass + '">' + headerIconMarkup + '</div>' : '');
    syncOrbTicker(orbStyle, orbPhase, orbGlyphList);
    syncOrbInactivity(orbStyle, orbPhase);
    var starterCardsMarkupState = getStarterCardsMarkup(config);
    var starterCardsMarkup = starterCardsMarkupState.html;
    var showStarterCards = starterCardsMarkupState.showStarterCards && state.activePanel === 'chats';
    var showStarterCardList = starterCardsMarkupState.showStarterCardList && state.activePanel === 'chats';
    var panelMarkup = state.activePanel === 'tasks'
      ? getTaskPanelMarkup()
      : (showStarterCards ? starterCardsMarkup : '<div class="widget-message-thread" role="log" aria-live="polite">' + getMessagesMarkup(config) + '</div>' + getFaqSuggestionsMarkup());

    if (state.activePanel === 'support') {
      var supportIntro = state.supportStatus === 'open' ? 'Connected to the team'
        : state.supportStatus === 'needs-human'
          ? (state.assistantEnabled ? 'Waiting for a reply. You can keep using AI chat.' : 'Waiting for support')
          : state.supportStatus === 'closed' ? 'This conversation is closed.'
          : state.supportStatus === 'ai-active' ? 'The chat has been returned to the AI assistant.'
          : 'Start a conversation with the team.';
      panelMarkup = '<div class="widget-support-intro"><strong>Human support</strong><p role="status">' +
        escapeHtml(supportIntro) + '</p>' + (hasResumableSupportStatus(state.supportStatus) ? '' :
          '<button type="button" class="widget-start-support">Contact the team</button>') + '</div>' + panelMarkup;
    }
    var shouldShowWidget = state.open;
    var lastMessage = state.messages[state.messages.length - 1];
    var markup =
      stack +
        '<div class="' + classes([
          'chat-widget',
          getWidgetMotionClasses(appearance),
          shouldShowWidget ? 'open' : '',
          showStarterCards ? 'chat-widget--starter' : '',
          shouldShowSupportGate() ? 'chat-widget-locked' : '',
          'messages-' + (bodyStyle.messageStyle || 'bubble')
        ]) + '"' + (shouldShowWidget ? '' : ' hidden aria-hidden="true"') + '>' +
          '<div class="chat-content">' +
          '<div class="' + classes([
            'chat-header',
            getSurfaceClasses(headerStyle),
            'header-corners-' + headerCornerStyle,
            headerShowBorder ? 'header-border-on' : 'header-border-off',
            'header-shadow-' + (headerStyle.shadowType || 'none'),
            showStarterCardList ? 'chat-header--starter-list' : ''
          ]) + '">' +
            '<div class="chat-header-left">' +
              (state.activePanel === 'tasks' || state.awaitingVisitorName || state.feedbackOpen ? '<button type="button" class="chat-header-back" data-widget-panel="chats" aria-label="Back to chat">' + (renderConfiguredWidgetIconSlot(getInterfaceIcon('backIcon', 'FiArrowLeft')) || '<span class="widget-svg-icon widget-svg-icon--text" aria-hidden="true">←</span>') + '</button>' : '') +
              (state.activePanel !== 'tasks' && headerStyle.showAvatar !== false ? headerAvatar : '') +
              '<div class="chat-header-copy">' +
                (headerStyle.showTitle !== false ? '<h3>' + escapeHtml(getTitle(config)) + '</h3>' : '') +
                '<p>' + escapeHtml(getDescription(config)) + '</p>' +
              '</div>' +
            '</div>' +
            '<div class="chat-header-actions">' + languageSelectorMarkup() +
              (state.activePanel === 'chats' && !state.awaitingVisitorName && !state.feedbackOpen ? '<button type="button" class="widget-reset-chat" aria-label="New AI conversation" title="New AI conversation"' + (state.sending ? ' disabled' : '') + '>&#8635;</button>' : '') +
              (state.activePanel === 'chats' && !state.awaitingVisitorName && !state.feedbackOpen && getFlow().reviewHeaderButton ? '<button type="button" class="widget-review-open" aria-label="Leave a review" title="Leave a review">&#9734;</button>' : '') +
              (state.open ? '<button type="button" class="close-btn' + (headerStyle.showCloseButton ? '' : ' widget-mobile-close-only') + '" aria-label="Close chat">' + (renderConfiguredWidgetIconSlot(getInterfaceIcon('closeIcon', 'FiX')) || '<span class="widget-svg-icon widget-svg-icon--text" aria-hidden="true">×</span>') + '</button>' : '') +
            '</div>' +
          '</div>' +
          (normalizeChannelPlacement(config.settings && config.settings.channelPlacement) !== 'bottom-tabs' ? channelNavigationMarkup() : '') +
          '<div class="' + classes(['chat-body', getSurfaceClasses(bodyStyle), 'border-' + (bodyStyle.borderType || 'none'), 'shadow-' + (bodyStyle.shadowType || 'none')]) + '" style="position:relative;' + escapeHtml(pageStyle(state.awaitingVisitorName ? 'contactForm' : state.feedbackOpen ? 'reviewPage' : state.activePanel === 'tasks' ? 'ticket' : '')) + '">' +
            (state.awaitingVisitorName ? getHandoffOverlayMarkup() : state.feedbackOpen ? getFeedbackOverlayMarkup() : panelMarkup) +
          '</div>' +
          (normalizeChannelPlacement(config.settings && config.settings.channelPlacement) === 'bottom-tabs' ? channelNavigationMarkup() : '') +
          (state.awaitingVisitorName || state.feedbackOpen || state.activePanel === 'tasks' ? '<div class="' + classes(['chat-footer', getSurfaceClasses(footerStyle), 'widget-form-footer']) + '">' + translationNoticeMarkup() + '</div>' : (
            '<div class="' + classes([
              'chat-footer',
              'footer-corners-' + footerCornerStyle,
              getSurfaceClasses(footerStyle),
              footerShowBorder ? 'footer-border-on' : 'footer-border-off',
              'footer-shadow-' + (footerStyle.shadowType || 'none'),
              'input-' + (footerStyle.inputStyle || 'flat')
            ]) + '">' +
              '<div class="chat-footer-row">' +
              '<label class="widget-composer-field"><textarea rows="1" enterkeyhint="send" aria-label="Your message" ' +
                  ((state.feedbackOpen || state.sending) ? 'readonly ' : '') +
                  'placeholder="' + escapeHtml(footerStyle.showPlaceholder === false ? '' : state.activePanel === 'support' ? 'Write a message for human support...' : 'Write a message...') + '">' +
                  escapeHtml(truncateTextByCharacters(String(state.inputValue || ''), MAX_WIDGET_MESSAGE_CHARS)) +
                '</textarea></label>' +
                (footerStyle.showSendButton === false ? '' : '<button type="button" class="send-btn" aria-label="Send message" ' + ((state.sending || state.feedbackOpen || !state.inputValue.trim()) ? 'disabled' : '') + '>' + (renderConfiguredWidgetIconSlot(getInterfaceIcon('sendIcon', 'FiSend')) || renderIconSlot(icons.send)) + '</button>') +
              '</div>' + translationNoticeMarkup() +
            '</div>'
          )) +
          (state.showVintraBranding ? '<div class="widget-vintra-credit" translate="no">Made by <a href="${siteConfig.publicUrl}" target="_blank" rel="noopener noreferrer">VintraNordic</a></div>' : '') +
          getImageLightboxMarkup() +
          '</div>' +
          (shouldShowSupportGate() ? (
            '<div class="chat-lock-overlay">' +
              '<div class="chat-lock-card">' +
                '<p>Waiting for human support</p>' +
              '</div>' +
            '</div>'
          ) : '') +
        '</div>' +
        startCardMarkup() +
        launcher +
      '</div>';

    patchMarkup(mount, markup);
    translateRenderedCopy();
    if (mobileViewportController) mobileViewportController.setOpen(state.open);
    applyThemeVars(mount.querySelector('.vintra-stack'), theme);
    syncComposerMode();

    var bubbleButton = mount.querySelector('.widget-icon');
    var input = mount.querySelector('.chat-footer textarea');
    var body = mount.querySelector('.chat-body');

    var scrollPanel = state.awaitingVisitorName ? 'contact' : state.feedbackOpen ? 'review'
      : showStarterCards ? 'starter' : state.activePanel;
    messageScroll.sync(state.open ? body : null, scrollPanel, lastMessage && lastMessage.id, state.messages.length);

    if (bubbleButton && iconChoice === 'orb' && orbStyle.hoverEnabled && !bubbleButton.vintraHoverBound) {
      bubbleButton.vintraHoverBound = true;
      bubbleButton.addEventListener('mouseenter', function () {
        bubbleButton.classList.add('widget-icon--orb-hover', 'widget-icon--orb-mode-color-shift');
      });

      bubbleButton.addEventListener('mouseleave', function () {
        bubbleButton.classList.remove('widget-icon--orb-hover', 'widget-icon--orb-mode-color-shift');
      });
    }

    if (input && !input.vintraInputBound) {
      input.vintraInputBound = true;
      input.addEventListener('focus', function () {
        state.composerFocused = true;
        syncComposerMode();
      });

      input.addEventListener('blur', function () {
        state.composerFocused = false;
        syncComposerMode();
      });


      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.isComposing) {
          if (!event.shiftKey) {
            event.preventDefault();
            sendMessage();
          }
        }
      });
    }

    setDebug(
      'Script loaded\\n' +
      'shadow root mounted\\n' +
      'config ' + (state.config ? 'loaded' : 'pending') + '\\n' +
      'position: ' + position + '\\n' +
      'state: ' + (state.open ? 'open' : 'closed') + '\\n' +
      'support: ' + (state.supportStatus || 'none')
    );
  }

  async function loadConfig() {
    try {
      var json = await loadEmbedToken(false, true);
      if (!json || !json.widgetConfig) throw new Error('Failed to load widget config');

      state.config = json.widgetConfig;
      state.showVintraBranding = json.showVintraBranding !== false;
      state.assistantConfig = json.assistantConfig || null;
      state.assistantEnabled = json.assistantEnabled !== false;
      state.configLoaded = true;
      var languages = getLanguages();
      var savedLanguage = '';
      try { savedLanguage = window.localStorage.getItem('vintra-widget-language:' + WIDGET_KEY) || ''; } catch (error) {}
      if (!state.hasOpenedOnce && state.config.settings && state.config.settings.autoOpen) {
        state.open = true;
        state.hasOpenedOnce = true;
        state.hasUnreadWhileClosed = false;
      }

      if (state.sessionId && state.supportSessionId && getFlow().supportEnabled) {
        startSupportPolling();
        void syncSupportChat();
      }

      refreshFaqSuggestions();

      void translateWidget(languages.enabled && languages.allowed.includes(savedLanguage) ? savedLanguage : languages.primary);
      if (state.focusWhenReady && state.open) focusComposerInput();
      state.focusWhenReady = false;
      if (isTasksTabEnabled()) {
        window.setInterval(function () {
          if (state.open && !document.hidden && state.activePanel === 'tasks' && state.tasks.length && !state.taskSubmitting) void loadTasks();
        }, 20000);
      }
      if (state.sessionId && isTasksTabEnabled()) {
        void loadTasks();
      }
    } catch (error) {
      state.error = error instanceof Error ? error.message : 'Failed to load widget config';
      state.configLoaded = false;
      state.config = null;
      hideHost();
      setDebug('Script loaded\\nconfig failed\\n' + state.error);
    }
  }

  async function sendMessage() {
    var text = String(state.inputValue || '').trim();
    if (!text || state.sending || state.activePanel === 'tasks') return;

    if (countCharacters(text) > MAX_WIDGET_MESSAGE_CHARS) {
      state.error = 'Message is too long. Max ' + MAX_WIDGET_MESSAGE_CHARS + ' characters.';
      render();
      return;
    }

    markOrbActivity();
    state.faqSuggestionsDismissed = true;
    state.faqSuggestions = [];
    state.activeConversationCardId = '';
    state.starterCardPageIndex = 0;

    if (state.awaitingVisitorName) {
      await submitHumanHandoff();
      return;
    }

    if (!state.sessionId) {
      state.sessionId = crypto.randomUUID();
      writeStoredSessionId(state.sessionId);
    }
    var delivered = false;
    var inHumanSupportMode = state.activePanel === 'support' && (state.supportStatus === 'open' || state.supportStatus === 'needs-human');
    if (state.activePanel === 'support' && !inHumanSupportMode) { openSupportForm(text); return; }
    var userMessageId = 'user-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    updateMessages(state.messages.concat([
      {
        id: userMessageId,
        role: 'user',
        text: text,
        createdAt: new Date().toISOString()
      }
    ]));
    state.inputValue = '';
    writeStoredDraftValue('');
    state.error = '';
    state.activeConversationCardId = '';
    state.starterCardPageIndex = 0;
    state.sending = true;
    render();

    try {
      var response = await fetchWithEmbedToken(ORIGIN + (inHumanSupportMode ? '/api/widget/support' : '/api/widget/chat'), {
        method: 'POST',
        mode: 'cors',
        body: JSON.stringify(
          inHumanSupportMode
            ? {
                widgetKey: WIDGET_KEY,
                sessionId: state.supportSessionId || state.sessionId || undefined,
                message: text,
                clientMessageId: userMessageId
              }
            : {
                widgetKey: WIDGET_KEY,
                sessionId: state.sessionId || undefined,
                message: text,
                countryCode: state.countryCode || undefined,
                channel: 'ai',
                supportSessionId: state.supportSessionId || undefined,
                history: state.aiMessages.slice(0, -1).map(function (msg) {
                  return {
                    id: msg.id,
                    role: msg.role,
                    text: msg.text,
                    createdAt: msg.createdAt
                  };
                }),
                pageTitle: document.title,
                pageUrl: window.location.href
              }
        )
      });

      var json = await response.json();
      if (!response.ok) {
        if (response.status === 409 && inHumanSupportMode) {
          setSupportStatus(json.status || 'closed');
          stopSupportPolling();
        }
        if (response.status === 429 && json && json.captchaRequired && json.captchaQuestion && json.captchaToken) {
          try {
            var supportSolved = await solveCaptchaChallenge(json.captchaQuestion, json.captchaToken);
            if (supportSolved) {
              window.setTimeout(sendMessage, 0);
              return;
            }
          } catch (captchaError) {
            state.error = captchaError instanceof Error ? captchaError.message : 'Failed to verify captcha';
            render();
            return;
          }
        }
        if (response.status === 429 && json && json.retryAfterSeconds) {
          state.error = 'Please wait ' + json.retryAfterSeconds + 's before sending another message.';
          render();
          return;
        }
        throw new Error(json && json.error ? json.error : 'Failed to process chat');
      }

      delivered = true;
      if (inHumanSupportMode) {
        state.supportSessionId = json.sessionId || state.supportSessionId || state.sessionId;
        window.localStorage.setItem('vintra-support-session:' + WIDGET_KEY, state.supportSessionId);
      } else { state.sessionId = json.sessionId || state.sessionId; writeStoredSessionId(state.sessionId); }
      state.countryCode = String(json.countryCode || state.countryCode || '').toUpperCase();

      if (inHumanSupportMode) {
        setSupportStatus(json.status || state.supportStatus || 'needs-human');
        if (Array.isArray(json.messages)) {
          updateMessages(json.messages);
          state.supportSnapshot = JSON.stringify({
            status: String(json.status || state.supportStatus || 'needs-human'),
            messageCount: Number(json.messageCount || json.messages.length || 0),
            messages: json.messages.map(function (msg) {
              return {
                id: String(msg.id || ''),
                role: normalizeRole(msg.role),
                text: String(msg.text || ''),
                attachments: Array.isArray(msg.attachments) ? msg.attachments.map(function (attachment) { return String(attachment.url || ''); }) : [],
                createdAt: String(msg.createdAt || '')
              };
            }),
          });
        } else {
          updateMessages([
            {
              id: userMessageId,
              role: 'user',
              text: text,
              createdAt: new Date().toISOString()
            }
          ]);
        }
        startSupportPolling();
      } else {
        if (!json.supportRequested && !json.humanRequestQueued) updateMessages(
          state.messages.concat([
            {
              id: 'assistant-' + Date.now(),
              role: 'assistant',
              text: String(json.reply || 'I could not generate a reply.'),
              createdAt: new Date().toISOString()
            }
          ])
        );

        if (json.visitorNameRequired) {
          openSupportForm(text);
        }

        if (json.feedbackFormRequested) {
          state.feedbackOpen = true;
          state.feedbackText = '';
          state.feedbackRating = 0;
          state.activePanel = 'chats';
        }

        if (json.taskFormRequested) {
          state.sending = false;
          switchChannel('tasks');
          state.taskFormOpen = true;
          state.taskNotice = '';
          void loadTasks();
        }

        if (json.supportRequested || json.humanRequestQueued) {
          setSupportStatus(json.status || 'needs-human');
          state.supportSessionId = json.supportSessionId || state.sessionId;
          window.localStorage.setItem('vintra-support-session:' + WIDGET_KEY, state.supportSessionId);
          state.sending = false;
          switchChannel('support');
          startSupportPolling();
          void syncSupportChat();
          if (isTasksTabEnabled()) void loadTasks();
        }
      }
    } catch (error) {
      state.error = error instanceof TypeError ? 'Failed to process chat' : error.message;
    } finally {
      if (!delivered) {
        updateMessages(state.messages.filter(function (entry) { return entry.id !== userMessageId; }));
        state.inputValue = text;
        writeStoredDraftValue(text);
      }
      void updateVisitorTyping(false);
      state.sending = false;
      render();
    }
  }

  async function submitFeedback() {
    if (!getFlow().reviewsEnabled) return;
    if (!state.sessionId) { state.sessionId = crypto.randomUUID(); writeStoredSessionId(state.sessionId); }
    if (!state.sessionId || state.feedbackSubmitting || state.feedbackRating < 1 || !String(state.feedbackText || '').trim()) {
      return;
    }

    state.feedbackSubmitting = true;
    state.error = '';
    render();

    try {
      var response = await fetch(ORIGIN + '/api/widget/feedback', {
        method: 'POST',
        headers: widgetHeaders(),
        mode: 'cors',
        body: JSON.stringify({
          widgetKey: WIDGET_KEY,
          sessionId: state.sessionId,
          rating: state.feedbackRating,
          text: state.feedbackText,
          pageTitle: document.title,
          pageUrl: window.location.href
        })
      });

      var json = await response.json();

      if (!response.ok) {
        if (response.status === 429 && json && json.captchaRequired && json.captchaQuestion && json.captchaToken) {
          try {
            var feedbackSolved = await solveCaptchaChallenge(json.captchaQuestion, json.captchaToken);
            if (feedbackSolved) {
              window.setTimeout(submitFeedback, 0);
              return;
            }
          } catch (captchaError) {
            state.error = captchaError instanceof Error ? captchaError.message : 'Failed to verify captcha';
            render();
            return;
          }
        }
        if (response.status === 429 && json && json.retryAfterSeconds) {
          state.error = 'Please wait ' + json.retryAfterSeconds + 's before sending feedback again.';
          render();
          return;
        }
        throw new Error(json && json.error ? json.error : 'Failed to submit feedback');
      }

      state.feedbackOpen = false;
      state.feedbackText = '';
      state.feedbackRating = 0;
    } catch (error) {
      state.error = error instanceof Error ? error.message : 'Failed to submit feedback';
    } finally {
      state.feedbackSubmitting = false;
      render();
    }
  }

  var lastKnownPathname = getCurrentPathname();

  function handleLocationChange() {
    var nextPathname = getCurrentPathname();
    if (nextPathname === lastKnownPathname) return;
    lastKnownPathname = nextPathname;
    render();
  }

  function bindLocationListeners() {
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);

    if (window.history && !window.history.__vintraWidgetPatched) {
      var originalPushState = window.history.pushState;
      var originalReplaceState = window.history.replaceState;

      window.history.pushState = function () {
        var result = originalPushState.apply(this, arguments);
        handleLocationChange();
        return result;
      };

      window.history.replaceState = function () {
        var result = originalReplaceState.apply(this, arguments);
        handleLocationChange();
        return result;
      };

      window.history.__vintraWidgetPatched = true;
    }
  }

  function startWidget() {
    createHost();
    syncViewportMetrics();
    bindViewportListeners();
    bindLocationListeners();
    setDebug('Script loaded');
    bindWidgetActions();
    state.uiLanguage = Object.prototype.hasOwnProperty.call(languageNames, state.config.language) ? state.config.language : 'no';
    void loadConfig();
    render();
  }

  if (document.body || document.documentElement) {
    startWidget();
  } else {
    document.addEventListener('DOMContentLoaded', startWidget, { once: true });
  }
})();`

  return new Response(script, {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}
