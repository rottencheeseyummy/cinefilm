import type { EpisodeItem, MovieItem } from '../types/cinema';
import { getAttr, hashId, resolveAbs, stripTags } from './lk21Parser';

function extractBestImage(imgTag: string, baseUrl: string): string {
  const lazySrcset = getAttr(imgTag, 'data-lazy-srcset');
  const lazySrc = getAttr(imgTag, 'data-lazy-src');
  const dataSrcset = getAttr(imgTag, 'data-srcset');
  const dataSrc = getAttr(imgTag, 'data-src');
  const srcset = getAttr(imgTag, 'srcset');
  const src = getAttr(imgTag, 'src');

  const firstFromSet = (s: string) => s.split(',')[0]?.trim().split(/\s+/)[0] || '';
  const raw =
    firstFromSet(lazySrcset) ||
    lazySrc ||
    firstFromSet(dataSrcset) ||
    dataSrc ||
    firstFromSet(srcset) ||
    (src && !src.startsWith('data:') ? src : '');

  if (!raw) return '';
  const fixed = raw.startsWith('//') ? `https:${raw}` : raw;
  return resolveAbs(baseUrl, fixed);
}

export function fixKlik21PosterQuality(url: string): string {
  if (!url) return '';
  return url.replace(/-\d+x\d+(?=\.[a-z0-9]+(\?|$))/i, '');
}

export function parseKlik21Articles(html: string, baseUrl: string, defaultGenre = 'Film'): MovieItem[] {
  const items: MovieItem[] = [];
  const seen = new Set<string>();
  const blocks = html.match(/<article\b[\s\S]*?<\/article>/gi) || [];

  for (const block of blocks) {
    const thumbArea =
      block.match(/<div[^>]*class=["'][^"']*content-thumbnail[^"']*["'][^>]*>[\s\S]*?<\/div>/i)?.[0] ||
      block;
    const linkTag = thumbArea.match(/<a\b[^>]*href=["'][^"']+["'][^>]*>/i)?.[0] || '';
    const rawHref = getAttr(linkTag, 'href');
    const targetUrl = resolveAbs(baseUrl, rawHref);
    if (!targetUrl || seen.has(targetUrl)) continue;

    const h2Match = block.match(/<h2[^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i);
    const titleFromLink = getAttr(linkTag, 'title').replace(/^Permalink to:\s*/i, '').trim();
    const title = (h2Match ? stripTags(h2Match[1]) : '') || titleFromLink;
    if (!title) continue;

    const imgTag = thumbArea.match(/<img\b[^>]*>/i)?.[0] || block.match(/<img\b[^>]*>/i)?.[0] || '';
    const poster = extractBestImage(imgTag, baseUrl);
    if (!poster) continue;

    const qualityMatch = block.match(
      /<div[^>]*class=["'][^"']*gmr-quality-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    const qualityRaw = qualityMatch ? stripTags(qualityMatch[1]).replace(/^-+|-+$/g, '').trim() : '';

    const epsMatch = block.match(/<div[^>]*class=["'][^"']*gmr-numbeps[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const epsText = epsMatch ? stripTags(epsMatch[1]).replace(/\s+/g, ' ').trim() : '';

    const ratingMatch = block.match(
      /<div[^>]*class=["'][^"']*gmr-rating-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    const ratingNum = ratingMatch ? stripTags(ratingMatch[1]).match(/\d+(?:\.\d+)?/)?.[0] || '' : '';

    const durMatch = block.match(
      /<div[^>]*class=["'][^"']*gmr-duration-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    const duration = durMatch ? stripTags(durMatch[1]) : '';

    const yearMatch = title.match(/\b(19\d{2}|20\d{2})\b/);
    const year = yearMatch ? yearMatch[1] : '';
    const isSeries = Boolean(epsText) || /\/tv\//i.test(targetUrl) || defaultGenre.toLowerCase().includes('series');

    seen.add(targetUrl);
    items.push({
      id: hashId(targetUrl),
      title: title.replace(/\s*\(\d{4}\)\s*$/, '').trim(),
      poster,
      rating: ratingNum,
      quality: qualityRaw || (epsText ? `EPS ${epsText}` : isSeries ? 'SERIES' : 'HD'),
      year,
      genre: defaultGenre,
      duration: duration || undefined,
      targetUrl,
      isSeries,
    });
  }

  return items;
}

export function extractKlik21DetailMeta(html: string, finalUrl: string) {
  const h1Match = html.match(/<h1[^>]*class=["'][^"']*entry-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i);
  const title = h1Match ? stripTags(h1Match[1]) : stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');

  const postImg = html.match(/<img\b[^>]*wp-post-image[^>]*>/i)?.[0] || '';
  const ogImg = getAttr(html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i)?.[0] || '', 'content');
  const poster = fixKlik21PosterQuality(extractBestImage(postImg, finalUrl) || resolveAbs(finalUrl, ogImg));

  const synBlock = html.match(
    /<div[^>]*class=["'][^"']*entry-content-single[^"']*["'][^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i
  );
  const metaDesc = getAttr(html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i)?.[0] || '', 'content');
  const synopsis = (synBlock ? stripTags(synBlock[1]) : '') || metaDesc || '';

  const ratingMatch = html.match(/<div[^>]*class=["'][^"']*gmr-rating-item[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const rating = ratingMatch ? stripTags(ratingMatch[1]).match(/\d+(?:\.\d+)?/)?.[0] || '' : '';

  const tags: string[] = [];
  const tagBlock = html.match(/<div[^>]*class=["'][^"']*gmr-movie-on[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  for (const a of tagBlock.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []) {
    const txt = stripTags(a);
    if (txt && !tags.includes(txt)) tags.push(txt);
  }

  const postId = html.match(/id=["']muvipro_player_content_id["'][^>]*data-id=["'](\d+)["']/i)?.[1] || '';
  const tabIds = Array.from(
    new Set(
      [...html.matchAll(/<div[^>]*class=["'][^"']*tab-content-ajax[^"']*["'][^>]*>/gi)]
        .map((m) => getAttr(m[0], 'id'))
        .filter(Boolean)
    )
  );

  // Also grab direct tab labels from ul.muvipro-player-tabs
  const tabLabels: Record<string, string> = {};
  const tabListHtml = html.match(/<ul[^>]*muvipro-player-tabs[^>]*>[\s\S]*?<\/ul>/i)?.[0] || '';
  for (const a of tabListHtml.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []) {
    const href = getAttr(a, 'href').replace(/^#/, '');
    const lbl = stripTags(a);
    if (href && lbl) tabLabels[href] = lbl;
  }

  // Direct inline iframe fallback (if no AJAX tabs)
  const inlineIframes: string[] = [];
  for (const m of html.matchAll(/<iframe\b[^>]*>/gi)) {
    const raw = getAttr(m[0], 'data-litespeed-src') || getAttr(m[0], 'data-src') || getAttr(m[0], 'src');
    const url = resolveAbs(finalUrl, raw.startsWith('//') ? `https:${raw}` : raw);
    if (url && !/youtube\.com|youtu\.be|facebook|disqus|doubleclick/i.test(url)) {
      if (!inlineIframes.includes(url)) inlineIframes.push(url);
    }
  }

  // Episodes (for Klik21 TV series pages)
  const episodes: EpisodeItem[] = [];
  const seenEp = new Set<string>();
  const seasonChunks = html.split(/<div[^>]*class=["'][^"']*gmr-season-block[^"']*["'][^>]*>/i).slice(1);
  for (let idx = 0; idx < seasonChunks.length; idx++) {
    const chunk = seasonChunks[idx];
    const sTitle = chunk.match(/class=["'][^"']*season-title[^"']*["'][^>]*>([\s\S]*?)<\//i)?.[1] || '';
    const seasonNum = Number((stripTags(sTitle).match(/\d+/) || [idx + 1])[0]) || idx + 1;
    const epArea =
      chunk.match(/<div[^>]*class=["'][^"']*gmr-season-episodes[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
      chunk;

    for (const a of epArea.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || []) {
      const txt = stripTags(a);
      if (/batch/i.test(txt)) continue;
      const href = resolveAbs(finalUrl, getAttr(a, 'href'));
      if (!href || seenEp.has(href)) continue;
      seenEp.add(href);
      const rawTitle = getAttr(a, 'title') || txt;
      const epNum =
        Number((rawTitle.match(/(?:Episode|Eps?)\s*(\d+)/i) || txt.match(/\b(\d+)\b/) || [0, episodes.length + 1])[1]) ||
        episodes.length + 1;
      episodes.push({
        label: `S${seasonNum} E${epNum}`,
        title: `Episode ${epNum}`,
        url: href,
        season: seasonNum,
        episode: epNum,
      });
    }
  }

  const related = parseKlik21Articles(html, finalUrl, 'Terkait')
    .filter((i) => i.targetUrl !== finalUrl)
    .slice(0, 12);

  return {
    title,
    poster,
    synopsis,
    rating,
    tags,
    postId,
    tabIds,
    tabLabels,
    inlineIframes,
    episodes,
    related,
  };
}

export function extractIframeFromAjaxHtml(ajaxHtml: string, baseUrl: string): string {
  const iframeTag = ajaxHtml.match(/<iframe\b[^>]*>/i)?.[0] || '';
  if (!iframeTag) return '';
  const raw =
    getAttr(iframeTag, 'data-litespeed-src') ||
    getAttr(iframeTag, 'data-src') ||
    getAttr(iframeTag, 'src');
  if (!raw) return '';
  const fixed = raw.startsWith('//') ? `https:${raw}` : raw;
  return resolveAbs(baseUrl, fixed);
}

export function isKlik21Url(url: string): boolean {
  return /klikxxi|klik21|savefilm21|ngefilm|pusatfilm21|kawanfilm21|nomat\.world/i.test(url);
}
