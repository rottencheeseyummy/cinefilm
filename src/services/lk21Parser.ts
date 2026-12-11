import type { CategoryRow, EpisodeItem, HomePayload, MovieItem } from '../types/cinema';

export function hashId(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function decodeHtml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

export function stripTags(html: string): string {
  return decodeHtml(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function getAttr(tagHtml: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = String(tagHtml || '').match(re);
  return decodeHtml(m ? m[1] ?? m[2] ?? m[3] ?? '' : '');
}

export function resolveAbs(base: string, raw: string): string {
  if (!raw) return '';
  const val = raw.trim();
  if (!val || val.startsWith('data:') || val.startsWith('javascript:') || val.startsWith('#')) {
    return '';
  }
  try {
    return new URL(val, base).toString();
  } catch {
    return '';
  }
}

export function isBlockedHtml(status: number, finalUrl: string, html: string): boolean {
  if (status >= 400 || status === 0) return true;
  if (/\/404\.html/i.test(finalUrl || '')) return true;
  if (/Attention Required! \| Cloudflare|Just a moment\.\.\.|Sorry, you have been blocked/i.test(html || '')) {
    return true;
  }
  return false;
}

export function parseArticleCard(artHtml: string, baseUrl: string, defaultGenre: string): MovieItem | null {
  const linkTag = artHtml.match(/<a\b[^>]*href\s*=\s*["'][^"']+["'][^>]*>/i)?.[0] || '';
  const rawHref = getAttr(linkTag, 'href');
  const targetUrl = resolveAbs(baseUrl, rawHref);
  if (!targetUrl) return null;

  try {
    const u = new URL(targetUrl);
    if (
      u.pathname === '/' ||
      /^\/(genre|country|year|director|actor|tag|page|search|contact|dmca|privacy|sitemap)/i.test(u.pathname)
    ) {
      return null;
    }
  } catch {
    return null;
  }

  const imgTag = artHtml.match(/<img\b[^>]*>/i)?.[0] || '';
  const sourceTags = artHtml.match(/<source\b[^>]*>/gi) || [];
  const lastSource = sourceTags[sourceTags.length - 1] || '';
  const srcset = getAttr(lastSource, 'data-srcset') || getAttr(lastSource, 'srcset');
  const imgSrc = getAttr(imgTag, 'src');
  const posterRaw =
    getAttr(imgTag, 'data-original') ||
    getAttr(imgTag, 'data-src') ||
    getAttr(imgTag, 'data-lazy-src') ||
    (imgSrc && !imgSrc.startsWith('data:') ? imgSrc : '') ||
    srcset.split(',')[0]?.trim().split(/\s+/)[0] ||
    '';
  const poster = resolveAbs(baseUrl, posterRaw);
  if (!poster) return null;

  const h3Match = artHtml.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
  const titleAttr = getAttr(imgTag, 'alt').replace(/\s*\(\d{4}\)\s*$/, '').trim();
  const title = (h3Match ? stripTags(h3Match[1]) : '') || titleAttr;
  if (!title) return null;

  const yearMatch = artHtml.match(/<span[^>]*class=["'][^"']*\byear\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const year = yearMatch ? stripTags(yearMatch[1]) : '';

  const ratingValMatch =
    artHtml.match(/itemprop=["']ratingValue["'][^>]*>([\s\S]*?)<\/span>/i) ||
    artHtml.match(/<span[^>]*class=["'][^"']*\brating\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const ratingNum = ratingValMatch ? stripTags(ratingValMatch[1]).match(/\d+(?:\.\d+)?/) : null;

  const epMatch = artHtml.match(/<span[^>]*class=["'][^"']*\bepisode\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const epText = epMatch ? stripTags(epMatch[1]).replace(/\s+/g, '') : '';

  const labelMatch = artHtml.match(
    /<span[^>]*class=["'][^"']*\b(?:label|quality)\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
  );
  const labelText = labelMatch ? stripTags(labelMatch[1]) : '';

  const durMatch = artHtml.match(/<span[^>]*class=["'][^"']*\bduration\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const duration = durMatch ? stripTags(durMatch[1]) : '';

  const genreTag = artHtml.match(/<meta\b[^>]*itemprop=["']genre["'][^>]*>/i)?.[0] || '';
  const genre = getAttr(genreTag, 'content') || defaultGenre;
  const quality = labelText || epText || 'HD';
  const isSeries =
    Boolean(epText) || /nontondrama|series|drakor/i.test(rawHref + baseUrl) || /^S\.\d+/i.test(duration);

  return {
    id: hashId(targetUrl),
    title,
    poster,
    rating: ratingNum ? ratingNum[0] : '',
    quality,
    year,
    genre,
    duration: duration || undefined,
    targetUrl,
    isSeries,
  };
}

export function extractArticles(html: string, baseUrl: string, defaultGenre: string): MovieItem[] {
  const items: MovieItem[] = [];
  const seen = new Set<string>();
  const blocks = html.match(/<article\b[\s\S]*?<\/article>/gi) || [];
  for (const block of blocks) {
    const item = parseArticleCard(block, baseUrl, defaultGenre);
    if (item && !seen.has(item.targetUrl)) {
      seen.add(item.targetUrl);
      items.push(item);
    }
  }
  return items;
}

export function parseHomeHtml(html: string, finalOrigin: string): HomePayload {
  const categories: CategoryRow[] = [];
  const seenTitles = new Set<string>();
  const widgetChunks = html.split(/<div\b[^>]*class=["'][^"']*\bwidget\b[^"']*["'][^>]*>/i).slice(1);

  for (const chunk of widgetChunks) {
    const headMatch = chunk.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i);
    const title = headMatch ? stripTags(headMatch[1]) : '';
    if (!title || seenTitles.has(title)) continue;
    const items = extractArticles(chunk, finalOrigin, title);
    if (items.length > 0) {
      seenTitles.add(title);
      categories.push({ title, items });
    }
  }

  const firstSection = html.match(/<section\b[\s\S]*?<\/section>/i)?.[0] || '';
  const spotlight = extractArticles(firstSection, finalOrigin, 'Pilihan Unggulan');
  if (spotlight.length > 1) {
    categories.unshift({ title: 'Pilihan Unggulan', items: spotlight });
  }

  if (categories.length === 0) {
    const allItems = extractArticles(html, finalOrigin, 'Terbaru');
    if (allItems.length > 0) {
      categories.push({ title: 'Film Terbaru', items: allItems });
    }
  }

  const heroPool = categories
    .flatMap((c) => c.items)
    .filter((i, idx, arr) => arr.findIndex((x) => x.targetUrl === i.targetUrl) === idx)
    .slice(0, 10);

  return {
    targetUrl: finalOrigin,
    scrapedAt: new Date().toISOString(),
    heroFeatured: spotlight[0] || heroPool[0] || null,
    heroPool,
    categories,
  };
}

export function detectHtmlRedirect(html: string, currentUrl: string): string | null {
  const metaTag = html.match(/<meta\b[^>]*http-equiv=["']refresh["'][^>]*>/i)?.[0] || '';
  const metaContent = getAttr(metaTag, 'content');
  const metaMatch = metaContent.match(/url\s*=\s*['"]?([^'";\s]+)/i);
  if (metaMatch?.[1]) {
    const next = resolveAbs(currentUrl, metaMatch[1]);
    if (next && next !== currentUrl) return next;
  }

  const titleText = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').toLowerCase();
  const h1Text = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '').toLowerCase();
  const openNowTag = html.match(/<a\b[^>]*id=["']openNow["'][^>]*>/i)?.[0] || '';

  if (titleText.includes('mengalihkan') || h1Text.includes('dialihkan') || openNowTag) {
    if (openNowTag) {
      const next = resolveAbs(currentUrl, getAttr(openNowTag, 'href'));
      if (next && next !== currentUrl) return next;
    }
    const bodyTag = html.match(/<body\b[^>]*>/i)?.[0] || '';
    const pagePath = getAttr(bodyTag, 'data-page').replace(/^\/+/, '');
    const domainsMatch = html.match(/domains\s*=\s*\[\s*['"]([^'"]+)['"]/i);
    if (domainsMatch?.[1] && pagePath) return `https://${domainsMatch[1]}/${pagePath}`;

    const locMatch = html.match(/(?:window\.)?location(?:\.href)?\s*=\s*['"](https?:\/\/[^'"]+)['"]/i);
    if (locMatch?.[1]) return locMatch[1];
  }
  return null;
}

export function extractServersAndIframe(html: string, baseUrl: string) {
  const list: Array<{ label: string; url: string }> = [];
  const seen = new Set<string>();
  const anchorTags = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
  for (const tag of anchorTags) {
    if (!/\b(?:data-url|data-iframe|data-player|target=["']iframe["'])/i.test(tag)) continue;
    const raw =
      getAttr(tag, 'data-url') ||
      getAttr(tag, 'data-iframe') ||
      getAttr(tag, 'data-player') ||
      getAttr(tag, 'href');
    const url = resolveAbs(baseUrl, raw);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    list.push({ label: stripTags(tag) || `Server ${list.length + 1}`, url });
  }

  let iframeSrc = '';
  const iframeTags = html.match(/<iframe\b[^>]*>/gi) || [];
  for (const tag of iframeTags) {
    if (iframeSrc) break;
    const url = resolveAbs(baseUrl, getAttr(tag, 'src') || getAttr(tag, 'data-src'));
    if (url && !/youtube\.com|youtu\.be|disqus|facebook|twitter|doubleclick/i.test(url)) {
      iframeSrc = url;
    }
  }
  if (!iframeSrc && list.length > 0) iframeSrc = list[0].url;
  return { list, iframeSrc };
}

export function extractEpisodesFromHtml(html: string, finalUrl: string): EpisodeItem[] {
  const episodes: EpisodeItem[] = [];
  const seenEp = new Set<string>();
  const seasonJson = html.match(/<script\b[^>]*id=["']season-data["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!seasonJson) return episodes;

  try {
    const parsed = JSON.parse(seasonJson) as Record<string, Array<{ slug?: string; s?: number; episode_no?: number; title?: string }>>;
    for (const list of Object.values(parsed)) {
      if (!Array.isArray(list)) continue;
      for (const ep of list) {
        if (!ep.slug) continue;
        const epUrl = resolveAbs(finalUrl, `/${String(ep.slug).replace(/^\/+/, '')}`);
        if (!epUrl || seenEp.has(epUrl)) continue;
        seenEp.add(epUrl);
        episodes.push({
          label: `S${ep.s ?? 1} E${ep.episode_no ?? episodes.length + 1}`,
          title: ep.title || `Episode ${ep.episode_no ?? episodes.length + 1}`,
          url: epUrl,
          season: Number(ep.s ?? 1),
          episode: Number(ep.episode_no ?? episodes.length + 1),
        });
      }
    }
  } catch {}
  return episodes.slice(0, 150);
}
