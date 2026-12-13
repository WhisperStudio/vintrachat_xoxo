// Cheap per-instance shield. Durable limits still run for accepted requests.
const buckets = new Map();
export function allowWidgetRequest(key, now = Date.now()) {
  const previous = buckets.get(key);
  if (previous && now < previous.expiresAt) {
    if (previous.count >= 30) return false;
    previous.count += 1;
    return true;
  }
  if (buckets.size >= 5000) {
    for (const [id, bucket] of buckets) if (now >= bucket.expiresAt) buckets.delete(id);
    // Bound memory without evicting active limits under a flood.
    if (buckets.size >= 5000) return false;
  }
  buckets.set(key, { count: 1, expiresAt: now + 60_000 });
  return true;
}

export function boundedWidgetHistory(history) {
  let remaining = 6000;
  const selected = [];
  for (const entry of (Array.isArray(history) ? history : []).slice(-12).reverse()) {
    if (!entry || typeof entry.text !== 'string' || !['user', 'assistant'].includes(entry.role)) continue;
    const text = entry.text.trim().slice(0, Math.min(1200, remaining));
    if (!text) continue;
    selected.push({ role: entry.role, text });
    remaining -= text.length;
    if (!remaining) break;
  }
  return selected.reverse();
}
