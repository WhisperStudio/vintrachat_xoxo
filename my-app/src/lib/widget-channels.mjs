export function getWidgetChannels(aiEnabled, supportEnabled, ticketsEnabled) {
  return [aiEnabled !== false && 'chats', supportEnabled === true && 'support', ticketsEnabled === true && 'tasks'].filter(Boolean);
}

export function normalizeChannelPlacement(value) {
  return ['top-tabs', 'bottom-tabs', 'menu'].includes(value) ? value : 'top-tabs';
}

export function safeMascotUrl(value) {
  const url = String(value || '').trim();
  if (/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(url) && url.length < 500000) return url;
  if (/^\/(?!\/)[^<>"\s]+$/.test(url)) return url;
  try { return new URL(url).protocol === 'https:' ? url : ''; } catch { return ''; }
}
