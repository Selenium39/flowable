#!/usr/bin/env node

/**
 * Post-build script for sitemap.xml.
 *
 * 1. Drop duplicate `/index` entries (the root URL stays).
 * 2. Add built pages that Docusaurus v1 leaves out of the sitemap (homepage,
 *    /all-javadocs, ...), so every built page is listed exactly once.
 * 3. Skip routes that must never be listed: the dropped /en routes (see
 *    scripts/drop-en-routes.js and static/_redirects), the baidu verification
 *    file and blog pagination pages.
 * 4. Rewrite hreflang alternates: emit reciprocal zh-CN <-> en pairs only when
 *    both sides really exist in the build. Pages without a counterpart declare
 *    no alternate at all, so a Chinese page never declares a self-referencing
 *    `en` alternate. With /en dropped no pair qualifies, so the sitemap ships
 *    without hreflang.
 *
 * Everything is derived from the actual build output, so the result stays
 * correct no matter which routes Docusaurus decides to emit.
 */

const fs = require('fs');
const path = require('path');

const siteConfig = require(path.join(__dirname, '../siteConfig.js'));

const BUILD_ROOT = path.join(__dirname, '../build', siteConfig.projectName);
const SITEMAP_PATH = path.join(BUILD_ROOT, 'sitemap.xml');

const SITE_URL = String(siteConfig.url || '').replace(/\/+$/, '');
const I18N = siteConfig.i18n || {};
const DEFAULT_LOCALE = I18N.defaultLocale || 'zh-CN';
const EN_LOCALE = 'en';
const EN_PREFIX = '/en';
const XHTML_NS = 'http://www.w3.org/1999/xhtml';

const SKIP_DIRS = new Set(['static', 'assets', 'javadocs-5', 'node_modules']);
const SKIP_FILES = new Set(['404.html']);

// Routes that must never appear in the sitemap, whether Docusaurus listed them
// itself or the built-output scan found them:
// - /en, /en/*: dropped from the build by scripts/drop-en-routes.js and 301'd
//   to their root equivalents, so they have no indexable page and no
//   hreflang counterpart.
// - /baidu_verify*: search-console verification file, not content.
// - /blog/page*: blog pagination pages, not canonical content.
const SKIP_ROUTE_PATTERNS = [
  /^\/en(\/|$)/,
  /^\/baidu_verify/,
  /^\/blog\/page\d+$/,
];

function isSkippedRoute(route) {
  return SKIP_ROUTE_PATTERNS.some(function (pattern) {
    return pattern.test(route);
  });
}

function log(msg) {
  process.stdout.write(msg + '\n');
}

function normalizeRoute(value) {
  let route = String(value || '').trim();
  const hashIndex = route.indexOf('#');
  if (hashIndex !== -1) route = route.slice(0, hashIndex);
  const queryIndex = route.indexOf('?');
  if (queryIndex !== -1) route = route.slice(0, queryIndex);
  if (!route.startsWith('/')) route = '/' + route;
  if (route.length > 1) route = route.replace(/\/+$/, '');
  return route || '/';
}

function routeFromLoc(loc) {
  const raw = String(loc || '').trim();
  if (SITE_URL && raw.startsWith(SITE_URL)) {
    return normalizeRoute(raw.slice(SITE_URL.length) || '/');
  }
  const match = raw.match(/^https?:\/\/[^/]+(\/.*)?$/i);
  if (match) return normalizeRoute(match[1] || '/');
  return normalizeRoute(raw);
}

function locFromRoute(route, directoryOnlyRoutes) {
  if (route === '/') return SITE_URL;
  // Directory-only index pages answer 200 only with a trailing slash.
  if (directoryOnlyRoutes && directoryOnlyRoutes.has(route)) return SITE_URL + route + '/';
  return SITE_URL + route;
}

function isEnRoute(route) {
  return route === EN_PREFIX || route.startsWith(EN_PREFIX + '/');
}

function localeOf(route) {
  return isEnRoute(route) ? EN_LOCALE : DEFAULT_LOCALE;
}

function counterpartRoute(route) {
  if (isEnRoute(route)) {
    const rest = route.slice(EN_PREFIX.length);
    return normalizeRoute(rest || '/');
  }
  return normalizeRoute(route === '/' ? EN_PREFIX : EN_PREFIX + route);
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function routeFromHtmlFile(htmlFile) {
  let rel = path.relative(BUILD_ROOT, htmlFile).split(path.sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) {
    rel = rel.slice(0, -'/index.html'.length);
  } else if (rel.endsWith('.html')) {
    rel = rel.slice(0, -'.html'.length);
  }
  return normalizeRoute(rel);
}

// Directory-style index pages (an `index.html` with no sibling `<name>.html`)
// are served by the host with a forced trailing slash: `/blog` 308-redirects to
// `/blog/`, which is the only form that answers 200. Their sitemap <loc> must use
// the trailing-slash form, otherwise the sitemap lists a 3XX redirect.
// Pages that also emit a sibling `.html` answer both forms with 200, so they
// stay slash-less.
function collectDirectoryOnlyRoutes() {
  const routes = new Set();
  if (!fs.existsSync(BUILD_ROOT)) return routes;
  const stack = [BUILD_ROOT];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        stack.push(full);
      } else if (entry.isFile() && entry.name === 'index.html') {
        if (dir === BUILD_ROOT) continue; // site root, loc stays bare
        const route = normalizeRoute(routeFromHtmlFile(full));
        const sibling = path.join(path.dirname(dir), path.basename(dir) + '.html');
        if (!fs.existsSync(sibling)) routes.add(route);
      }
    }
  }
  return routes;
}

function collectBuiltRoutes() {
  const routes = new Map();
  if (!fs.existsSync(BUILD_ROOT)) return routes;
  const stack = [BUILD_ROOT];
  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        stack.push(full);
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        if (SKIP_FILES.has(entry.name)) continue;
        const route = routeFromHtmlFile(full);
        if (!routes.has(route)) routes.set(route, full);
      }
    }
  }
  return routes;
}

function stripAlternates(body) {
  return body
    .replace(/\s*<xhtml:link\b[^>]*>[\s\S]*?<\/xhtml:link>/gi, '')
    .replace(/\s*<xhtml:link\b[^>]*\/?>/gi, '')
    .replace(/\s*<link\b[^>]*rel\s*=\s*["']alternate["'][^>]*\/?>/gi, '');
}

function renderAlternates(alternates) {
  return alternates
    .map(function (alt) {
      return '    <xhtml:link rel="alternate" hreflang="' + escapeXml(alt.locale) + '" href="' + escapeXml(alt.loc) + '" />';
    })
    .join('\n');
}

function injectAlternates(body, alternates) {
  const cleaned = stripAlternates(body);
  if (!alternates.length) return cleaned;
  const links = renderAlternates(alternates);
  return cleaned.replace(/<\/loc>/i, function (match) {
    return match + '\n' + links;
  });
}

function buildUrlBlock(loc, alternates) {
  const links = alternates.length ? '\n' + renderAlternates(alternates) : '';
  return '  <url>\n    <loc>' + escapeXml(loc) + '</loc>' + links + '\n  </url>';
}

function fixSitemap() {
  if (!fs.existsSync(SITEMAP_PATH)) {
    log('❌ Sitemap not found at: ' + SITEMAP_PATH);
    log('💡 Make sure to run this script after building the site');
    process.exit(1);
  }

  const original = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const directoryOnlyRoutes = collectDirectoryOnlyRoutes();

  // Pass 1: collect the existing <url> blocks in document order.
  const blocks = [];
  original.replace(/<url>[\s\S]*?<\/url>/g, function (block) {
    const locMatch = block.match(/<loc>([\s\S]*?)<\/loc>/i);
    const loc = locMatch ? locMatch[1].trim() : null;
    blocks.push({ block: block, loc: loc, route: loc ? routeFromLoc(loc) : null });
    return block;
  });

  // Pass 2: decide which entries survive and build route -> loc.
  const locByRoute = new Map();
  const keptByIndex = new Map();
  let droppedIndex = 0;
  let droppedDuplicate = 0;
  let entriesWithAlternates = 0;
  const skippedRoutes = new Set();
  const rewrittenRoutes = [];

  blocks.forEach(function (item, index) {
    if (!item.route) {
      keptByIndex.set(index, null);
      return;
    }
    if (item.route === '/index') {
      droppedIndex += 1;
      return;
    }
    if (isSkippedRoute(item.route)) {
      skippedRoutes.add(item.route);
      return;
    }
    if (locByRoute.has(item.route)) {
      droppedDuplicate += 1;
      return;
    }
    // Docusaurus emits the slash-less loc for directory-only index pages; the
    // host 308-redirects that form, so rewrite it to the 200 URL. Every other
    // entry keeps the loc Docusaurus emitted, byte for byte.
    const canonicalLoc = directoryOnlyRoutes.has(item.route)
      ? locFromRoute(item.route, directoryOnlyRoutes)
      : item.loc;
    if (canonicalLoc !== item.loc) rewrittenRoutes.push(item.loc + ' -> ' + canonicalLoc);
    locByRoute.set(item.route, canonicalLoc);
    keptByIndex.set(index, { route: item.route, loc: canonicalLoc });
    if (/<xhtml:link\b/i.test(item.block) || /rel\s*=\s*["']alternate["']/i.test(item.block)) {
      entriesWithAlternates += 1;
    }
  });

  // Pass 3: add built pages the sitemap does not list yet.
  const builtRoutes = collectBuiltRoutes();
  const addedRoutes = [];
  Array.from(builtRoutes.keys()).sort().forEach(function (route) {
    if (locByRoute.has(route)) return;
    if (isSkippedRoute(route)) {
      skippedRoutes.add(route);
      return;
    }
    locByRoute.set(route, locFromRoute(route, directoryOnlyRoutes));
    addedRoutes.push(route);
  });

  // Pass 4: reciprocal alternates, only when both sides exist.
  function alternatesFor(route) {
    const selfLoc = locByRoute.get(route);
    const otherRoute = counterpartRoute(route);
    const otherLoc = locByRoute.get(otherRoute);
    if (!selfLoc || !otherLoc) return [];
    return [
      { locale: localeOf(route), loc: selfLoc },
      { locale: localeOf(otherRoute), loc: otherLoc },
    ];
  }

  const pairedRoutes = Array.from(locByRoute.keys()).filter(function (route) {
    return !isEnRoute(route) && locByRoute.has(counterpartRoute(route));
  });

  // Pass 5: rebuild the document.
  let cursor = 0;
  let output = original.replace(/<url>[\s\S]*?<\/url>/g, function (block) {
    const current = cursor++;
    if (!keptByIndex.has(current)) return '';
    const kept = keptByIndex.get(current);
    if (!kept) return block;
    // Only touch <loc> when the URL actually changed, so entries that were
    // already correct keep their original bytes (no re-escaping).
    const existingLoc = (block.match(/<loc>([\s\S]*?)<\/loc>/i) || [])[1];
    const rewritten =
      existingLoc === undefined || existingLoc.trim() === kept.loc
        ? block
        : block.replace(/<loc>[\s\S]*?<\/loc>/i, function () {
            return '<loc>' + escapeXml(kept.loc) + '</loc>';
          });
    return injectAlternates(rewritten, alternatesFor(kept.route));
  });

  if (addedRoutes.length) {
    const additions = addedRoutes
      .map(function (route) {
        return buildUrlBlock(locByRoute.get(route), alternatesFor(route));
      })
      .join('\n');
    output = output.replace(/<\/urlset>/i, function (match) {
      return additions + '\n' + match;
    });
  }

  if (/<xhtml:link\b/i.test(output)) {
    output = output.replace(/<urlset\b([^>]*)>/i, function (match, attrs) {
      if (/xmlns:xhtml\s*=/i.test(attrs)) return match;
      return '<urlset' + attrs + ' xmlns:xhtml="' + XHTML_NS + '">';
    });
  }

  output = output
    .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n')
    .replace(/[ \t]+\n/g, '\n');
  if (!output.endsWith('\n')) output += '\n';

  fs.writeFileSync(SITEMAP_PATH, output, 'utf8');

  log('✅ Sitemap fixed successfully!');
  log('📄 URLs in sitemap: ' + locByRoute.size);
  log('🗑️  Removed /index entries: ' + droppedIndex + ', duplicate routes: ' + droppedDuplicate);
  log('🚫 Skipped non-indexable routes: ' + (skippedRoutes.size ? Array.from(skippedRoutes).sort().join(', ') : 'none'));
  log('➕ Added built pages missing from sitemap: ' + (addedRoutes.length ? addedRoutes.join(', ') : 'none'));
  log('📐 Rewrote redirecting <loc> to the 200 trailing-slash URL: ' + (rewrittenRoutes.length ? rewrittenRoutes.join(', ') : 'none'));
  log('🧹 Entries whose old alternates were rewritten: ' + entriesWithAlternates);
  log('🔗 Reciprocal hreflang pairs: ' + (pairedRoutes.length ? pairedRoutes.map(function (route) {
    return route + ' <-> ' + counterpartRoute(route);
  }).join(', ') : 'none (no en counterpart in the sitemap, so no hreflang is emitted)'));
}

fixSitemap();
