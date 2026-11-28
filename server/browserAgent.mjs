/**
 * Real Server-Side Web Browser & Live Page Preview Subagent Engine
 * Visits live URLs, captures HTTP status, latency, headings, clickable links,
 * readable text excerpt, and a sanitized HTML snapshot renderable inside the
 * Multi-Agent Inspector's live Mini-Browser Peek Viewport.
 */

export function extractUrlsFromText(text = '') {
  const matches = text.match(/https?:\/\/[^\s"'<>)\]]+/g) || [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;:!?]+$/, ''))));
}

export function pickDefaultBrowseUrl(mission = '') {
  const explicit = extractUrlsFromText(mission);
  if (explicit.length > 0) return explicit[0];
  const lower = mission.toLowerCase();
  if (lower.includes('freellmapi') || lower.includes('free llm')) {
    return 'https://github.com/tashfeenahmed/freellmapi';
  }
  if (lower.includes('rea') || lower.includes('reverse')) {
    return 'https://rea.tools/';
  }
  return 'https://rea.tools/';
}

function sanitizeHtmlForPreview(rawHtml, baseUrl) {
  let clean = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/<meta[^>]*http-equiv=["']?content-security-policy["']?[^>]*>/gi, '');

  const baseTag = `<base href="${baseUrl.replace(/"/g, '&quot;')}" target="_blank" />`;
  if (/<head[^>]*>/i.test(clean)) {
    clean = clean.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
  } else {
    clean = `<!doctype html><html><head>${baseTag}</head><body>${clean}</body></html>`;
  }
  // Keep snapshot compact for DB/SSE transport
  return clean.slice(0, 48000);
}

export async function visitWebPage(url, timeoutMs = 10000) {
  const start = Date.now();
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http/https URLs are supported');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; VerdantBrowserAgent/1.0; +https://verdant.local)',
        Accept: 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8',
      },
    });

    const latencyMs = Date.now() - start;
    const finalUrl = res.url || url;
    const contentType = res.headers.get('content-type') || '';
    const raw = await res.text();

    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : parsed.hostname;

    const descMatch =
      raw.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
      raw.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    const metaDescription = descMatch ? descMatch[1].trim() : '';

    // Extract headings (h1-h3)
    const headings = [];
    const hRegex = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi;
    let hm;
    while ((hm = hRegex.exec(raw)) !== null && headings.length < 18) {
      const txt = hm[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (txt) headings.push({ level: Number(hm[1]), text: txt.slice(0, 140) });
    }

    // Extract clickable links
    const links = [];
    const seenHref = new Set();
    const aRegex = /<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let am;
    while ((am = aRegex.exec(raw)) !== null && links.length < 24) {
      const rawHref = am[1].trim();
      if (!rawHref || rawHref.startsWith('javascript:') || rawHref.startsWith('mailto:')) continue;
      let resolved;
      try {
        resolved = new URL(rawHref, finalUrl).toString();
      } catch {
        continue;
      }
      if (seenHref.has(resolved)) continue;
      seenHref.add(resolved);
      const label = am[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      links.push({ text: (label || resolved).slice(0, 80), href: resolved });
    }

    const isHtml = contentType.includes('html') || /<html[\s>]/i.test(raw);
    const textExcerpt = isHtml
      ? raw
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 4500)
      : raw.slice(0, 4500);

    const htmlSnapshot = isHtml
      ? sanitizeHtmlForPreview(raw, finalUrl)
      : `<!doctype html><html><body style="background:#08120d;color:#d1fae5;font-family:monospace;padding:16px;white-space:pre-wrap;">${raw.slice(0, 8000).replace(/</g, '&lt;')}</body></html>`;

    return {
      kind: 'browser',
      url,
      finalUrl,
      status: res.status,
      statusText: res.statusText,
      contentType,
      latencyMs,
      title,
      metaDescription,
      headings,
      links,
      textExcerpt,
      htmlSnapshot,
      bytes: raw.length,
    };
  } finally {
    clearTimeout(timer);
  }
}
