import { visitWebPage } from './browserAgent.mjs';

function stripTags(html = '') {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

async function safeFetchJson(url, timeoutMs = 5500) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VerdantClaudeDesktop/2.0 (+https://verdant-claude-desktop.vercel.app)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Reliable zero-API-key multi-source Web Search:
 * Combines Wikipedia Full-Text Search + Hacker News Algolia (external web articles)
 * + DuckDuckGo Instant Answer + GitHub Search in parallel so every query returns real cited URLs!
 */
export async function searchWeb(query, maxResults = 6) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return [];
  const results = [];
  const seen = new Set();

  const pushUnique = (item) => {
    if (!item?.url || seen.has(item.url) || !/^https?:\/\//i.test(item.url)) return;
    seen.add(item.url);
    results.push({
      title: stripTags(item.title || item.url),
      url: item.url,
      domain: getDomain(item.url),
      snippet: stripTags(item.snippet || '').slice(0, 320),
    });
  };

  const [wikiData, hnData, ddgData, ghData] = await Promise.all([
    safeFetchJson(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQuery)}&srlimit=4&format=json`,
    ),
    safeFetchJson(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(cleanQuery)}&tags=story&hitsPerPage=5`,
    ),
    safeFetchJson(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`,
    ),
    safeFetchJson(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(cleanQuery)}&per_page=3`,
    ),
  ]);

  // 1. DuckDuckGo Instant Answer & Related Topics
  if (ddgData?.AbstractURL && ddgData?.AbstractText) {
    pushUnique({
      title: ddgData.Heading || cleanQuery,
      url: ddgData.AbstractURL,
      snippet: ddgData.AbstractText,
    });
  }
  for (const rt of (ddgData?.RelatedTopics || []).slice(0, 3)) {
    if (rt?.FirstURL && rt?.Text) {
      pushUnique({ title: rt.Text.split(' - ')[0], url: rt.FirstURL, snippet: rt.Text });
    }
  }

  // 2. Hacker News Algolia external web articles (live tech/AI/web sources)
  for (const hit of hnData?.hits || []) {
    if (hit?.url && hit?.title) {
      pushUnique({
        title: hit.title,
        url: hit.url,
        snippet: `Web article (${hit.points || 0} pts, ${hit.num_comments || 0} discussions) — ${hit.title}`,
      });
    }
    if (results.length >= maxResults) break;
  }

  // 3. Wikipedia Full-Text Search
  for (const item of wikiData?.query?.search || []) {
    const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`;
    pushUnique({
      title: `${item.title} — Wikipedia`,
      url,
      snippet: item.snippet || '',
    });
    if (results.length >= maxResults) break;
  }

  // 4. GitHub Repositories
  for (const repo of ghData?.items || []) {
    if (results.length >= maxResults) break;
    pushUnique({
      title: `${repo.full_name} (★ ${repo.stargazers_count})`,
      url: repo.html_url,
      snippet: repo.description || `GitHub repository ${repo.full_name}`,
    });
  }

  return results.slice(0, maxResults);
}

/**
 * Deep Research mode: runs multi-source search + fetches full readable content of top pages.
 */
export async function runDeepResearch(query) {
  const sources = await searchWeb(query, 6);
  const enriched = await Promise.all(
    sources.slice(0, 3).map(async (s) => {
      try {
        const page = await visitWebPage(s.url, 5500);
        return {
          ...s,
          title: page.title || s.title,
          excerpt: (page.textExcerpt || s.snippet || '').slice(0, 1400),
          headings: (page.headings || []).slice(0, 6).map((h) => h.text),
        };
      } catch {
        return { ...s, excerpt: s.snippet };
      }
    }),
  );
  const rest = sources.slice(3).map((s) => ({ ...s, excerpt: s.snippet }));
  return [...enriched, ...rest];
}
