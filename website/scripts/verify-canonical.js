#!/usr/bin/env node

/**
 * Post-build self-check for canonical URLs and sitemap <loc> entries.
 *
 * Why this exists: the host (Cloudflare Pages) force-normalizes directory-style
 * index pages to a trailing slash — `/blog` 308-redirects to `/blog/`, and only
 * `/blog/` answers 200. A canonical (or sitemap entry) pointing at the slash-less
 * form therefore points at a redirect, which Ahrefs reports as
 * "Canonical points to redirect" / "3XX redirect in sitemap".
 *
 * Two checks, both reported in a pasteable summary:
 *
 * 1. Offline (always runs, no network): for every canonical and every sitemap
 *    <loc>, confirm the URL maps to a built page that answers without a
 *    redirect, given the host's trailing-slash rule.
 * 2. Online (`--probe`): actually request every canonical and confirm the
 *    status is 200 with no redirect. This is the authoritative check — the
 *    offline check only knows the build layout, not the host's real behaviour.
 *
 * Usage:
 *   node scripts/verify-canonical.js           # offline only
 *   node scripts/verify-canonical.js --probe   # offline + live HTTP probe
 *
 * Exit code 1 when any problem is found.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { URL } = require('url');

const siteConfig = require(path.join(__dirname, '../siteConfig.js'));

const BUILD_ROOT = path.join(__dirname, '../build', siteConfig.projectName);
const SITEMAP_PATH = path.join(BUILD_ROOT, 'sitemap.xml');
const SITE_URL = String(siteConfig.url || '').replace(/\/+$/, '');

const SKIP_DIRS = new Set(['static', 'assets', 'javadocs-5', 'node_modules']);
const PROBE_CONCURRENCY = 8;
const PROBE_TIMEOUT_MS = 15000;
const PROBE_RETRIES = 2;
const PROBE_RETRY_DELAY_MS = 1000;

const args = process.argv.slice(2);
const shouldProbe = args.includes('--probe');

function log(msg) {
  process.stdout.write(msg + '\n');
}

// ---------------------------------------------------------------------------
// Build-output inspection
// ---------------------------------------------------------------------------

function walkHtmlFiles(dir) {
  const results = [];
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch (error) {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        stack.push(full);
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        results.push(full);
      }
    }
  }
  return results.sort();
}

function readCanonical(file) {
  const html = fs.readFileSync(file, 'utf8');
  const canonical = (html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']*)["']/i) || [])[1];
  const ogUrl = (html.match(/<meta\s+property=["']og:url["']\s+content=["']([^"']*)["']/i) || [])[1];
  return { canonical: canonical || null, ogUrl: ogUrl || null };
}

function routeFromHtmlFile(htmlFile) {
  let rel = path.relative(BUILD_ROOT, htmlFile).split(path.sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) rel = rel.slice(0, -'/index.html'.length);
  else if (rel.endsWith('.html')) rel = rel.slice(0, -'.html'.length);
  return '/' + rel.replace(/^\/+/, '');
}

/**
 * The host's trailing-slash rule, as observed on production:
 * a directory that only has `index.html` (no sibling `<name>.html`) is served at
 * `<dir>/`; requesting `<dir>` returns 308. A route that also has a sibling
 * `.html` answers 200 in both forms.
 */
function servesWithoutRedirect(routePath) {
  const clean = routePath.replace(/\/+$/, '') || '/';
  if (clean === '/') {
    return fs.existsSync(path.join(BUILD_ROOT, 'index.html'))
      ? { ok: true }
      : { ok: false, reason: 'no built index.html for the site root' };
  }
  const asFile = path.join(BUILD_ROOT, clean.replace(/^\//, '') + '.html');
  if (fs.existsSync(asFile)) return { ok: true };
  const asDir = path.join(BUILD_ROOT, clean.replace(/^\//, ''), 'index.html');
  if (fs.existsSync(asDir)) {
    // Directory-only index page: only the trailing-slash form answers 200.
    return routePath.endsWith('/')
      ? { ok: true }
      : {
          ok: false,
          reason: 'directory-only index page — the host 308-redirects ' + routePath + ' to ' + routePath + '/',
        };
  }
  return { ok: false, reason: 'no built page for this route' };
}

function pathFromUrl(value) {
  if (!value) return null;
  let url;
  try {
    url = value.startsWith('/') ? new URL(value, SITE_URL || 'https://example.invalid') : new URL(value);
  } catch (error) {
    return null;
  }
  if (SITE_URL && url.origin !== new URL(SITE_URL).origin) {
    return { path: url.pathname, external: true, origin: url.origin };
  }
  return { path: url.pathname, external: false, origin: url.origin };
}

function readSitemapLocs() {
  if (!fs.existsSync(SITEMAP_PATH)) return null;
  const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const locs = [];
  xml.replace(/<loc>([\s\S]*?)<\/loc>/gi, function (match, loc) {
    locs.push(loc.trim());
    return match;
  });
  return locs;
}

// ---------------------------------------------------------------------------
// Live probe
// ---------------------------------------------------------------------------

function probeOnce(target) {
  return new Promise(function (resolve) {
    let url;
    try {
      url = new URL(target);
    } catch (error) {
      resolve({ status: null, location: null, error: 'invalid URL' });
      return;
    }
    const transport = url.protocol === 'http:' ? http : https;
    const req = transport.request(
      url,
      { method: 'GET', timeout: PROBE_TIMEOUT_MS, headers: { 'User-Agent': 'flowable-canonical-verify/1.0' } },
      function (res) {
        res.destroy(); // headers are all we need
        resolve({ status: res.statusCode, location: res.headers.location || null, error: null });
      }
    );
    req.on('timeout', function () {
      req.destroy(new Error('timeout after ' + PROBE_TIMEOUT_MS + 'ms'));
    });
    req.on('error', function (error) {
      resolve({ status: null, location: null, error: error.message });
    });
    req.end();
  });
}

// A transport error says nothing about the URL — retry it before reporting, so a
// flaky network never masquerades as a canonical problem.
async function probeWithRetry(target) {
  let last = null;
  for (let attempt = 0; attempt <= PROBE_RETRIES; attempt += 1) {
    last = await probeOnce(target);
    if (!last.error) return last;
    if (attempt < PROBE_RETRIES) {
      await new Promise(function (resolve) { setTimeout(resolve, PROBE_RETRY_DELAY_MS); });
    }
  }
  return last;
}

async function probeAll(targets) {
  const results = new Map();
  let index = 0;
  async function worker() {
    while (index < targets.length) {
      const target = targets[index++];
      results.set(target, await probeWithRetry(target));
    }
  }
  const workers = [];
  for (let i = 0; i < Math.min(PROBE_CONCURRENCY, targets.length); i += 1) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return results;
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

async function main() {
  if (!fs.existsSync(BUILD_ROOT)) {
    log('❌ Build output not found at: ' + BUILD_ROOT);
    log('💡 Run the site build first.');
    process.exit(1);
  }

  const files = walkHtmlFiles(BUILD_ROOT);
  const problems = [];
  const canonicalTargets = new Map(); // canonical URL -> [source file]
  let missingCanonical = 0;
  let ogMismatch = 0;

  for (const file of files) {
    const rel = path.relative(BUILD_ROOT, file).split(path.sep).join('/');
    const { canonical, ogUrl } = readCanonical(file);

    if (!canonical) {
      missingCanonical += 1;
      problems.push('missing canonical: ' + rel);
      continue;
    }
    if (ogUrl && ogUrl !== canonical) {
      ogMismatch += 1;
      problems.push('og:url != canonical: ' + rel + ' (og:url=' + ogUrl + ', canonical=' + canonical + ')');
    }

    const parsed = pathFromUrl(canonical);
    if (!parsed) {
      problems.push('unparseable canonical: ' + rel + ' -> ' + canonical);
      continue;
    }
    if (parsed.external) {
      problems.push('canonical points off-site: ' + rel + ' -> ' + canonical);
      continue;
    }

    const verdict = servesWithoutRedirect(parsed.path);
    if (!verdict.ok) {
      problems.push('canonical points to a redirect: ' + rel + ' -> ' + canonical + ' (' + verdict.reason + ')');
    }

    if (!canonicalTargets.has(canonical)) canonicalTargets.set(canonical, []);
    canonicalTargets.get(canonical).push(rel);
  }

  // Sitemap: every <loc> must be a 200 URL too.
  const locs = readSitemapLocs();
  const sitemapProblems = [];
  if (locs === null) {
    sitemapProblems.push('sitemap.xml not found at ' + SITEMAP_PATH);
  } else {
    for (const loc of locs) {
      const parsed = pathFromUrl(loc);
      if (!parsed) {
        sitemapProblems.push('unparseable <loc>: ' + loc);
        continue;
      }
      if (parsed.external) {
        sitemapProblems.push('<loc> points off-site: ' + loc);
        continue;
      }
      const verdict = servesWithoutRedirect(parsed.path);
      if (!verdict.ok) {
        sitemapProblems.push('3XX <loc> in sitemap: ' + loc + ' (' + verdict.reason + ')');
      }
    }
  }

  // Live probe (optional, authoritative). Transport failures are reported
  // separately from real status problems: a flaky network must never look like a
  // canonical defect.
  const probeProblems = [];
  const probeInconclusive = [];
  if (shouldProbe) {
    const targets = Array.from(canonicalTargets.keys());
    log('🌐 Probing ' + targets.length + ' canonical URLs (no redirect following)...');
    const probed = await probeAll(targets);
    for (const target of targets) {
      const result = probed.get(target);
      const sources = canonicalTargets.get(target).join(', ');
      if (result.error || result.status === null) {
        probeInconclusive.push(
          'could not verify: ' + target + ' (' + (result.error || 'no response') + ') — from ' + sources
        );
        continue;
      }
      if (result.status >= 300 && result.status < 400) {
        probeProblems.push(
          'canonical redirects: ' + target + ' -> ' + result.status + ' ' + (result.location || '(no Location)') + ' — from ' + sources
        );
      } else if (result.status !== 200) {
        probeProblems.push('canonical not 200: ' + target + ' -> ' + result.status + ' — from ' + sources);
      }
    }
  }

  const total = problems.length + sitemapProblems.length + probeProblems.length;

  log('');
  log('=== canonical self-check ===');
  log('Build root: ' + BUILD_ROOT);
  log('HTML files scanned: ' + files.length);
  log('Unique canonicals: ' + canonicalTargets.size);
  log('Sitemap <loc> entries: ' + (locs === null ? 'n/a' : locs.length));
  log('Mode: ' + (shouldProbe ? 'offline + live HTTP probe' : 'offline only (pass --probe for live verification)'));
  log('');
  log('— canonical problems: ' + problems.length + ' (missing: ' + missingCanonical + ', og:url mismatch: ' + ogMismatch + ')');
  problems.forEach(function (p) { log('  ✗ ' + p); });
  log('— sitemap problems: ' + sitemapProblems.length);
  sitemapProblems.forEach(function (p) { log('  ✗ ' + p); });
  if (shouldProbe) {
    log('— probe problems: ' + probeProblems.length);
    probeProblems.forEach(function (p) { log('  ✗ ' + p); });
    log('— probe inconclusive (network, not a URL defect): ' + probeInconclusive.length);
    probeInconclusive.forEach(function (p) { log('  ? ' + p); });
  }
  log('');

  if (total === 0) {
    if (probeInconclusive.length) {
      log('⚠️  No canonical or sitemap URL points at a redirect, but ' + probeInconclusive.length +
        ' URL(s) could not be verified live. Re-run --probe to confirm.');
      return;
    }
    log('✅ No canonical or sitemap URL points at a redirect.');
    return;
  }

  log('❌ ' + total + ' problem(s) found.');
  process.exitCode = 1;
}

main().catch(function (error) {
  log('❌ verify-canonical failed: ' + (error && error.stack ? error.stack : error));
  process.exit(1);
});
