#!/usr/bin/env node

/**
 * Post-build step: drop the /en/ routes from the build output.
 *
 * website/pages/en/index.js and website/pages/en/all-javadocs.js are the only
 * source files for the homepage and /all-javadocs: Docusaurus v1 renders them at
 * both the root path and /en/. The /en/ copies were Chinese content tagged
 * lang="en" with no English counterpart, so the duplicate routes are removed
 * from the build output (the source files stay untouched) and 301'd to their
 * root equivalents via static/_redirects.
 *
 * Runs before scripts/fix-sitemap.js so the sitemap scan never sees /en routes.
 */

const fs = require('fs');
const path = require('path');

const siteConfig = require(path.join(__dirname, '../siteConfig.js'));

const BUILD_ROOT = path.join(__dirname, '../build', siteConfig.projectName);
const EN_DIR = path.join(BUILD_ROOT, 'en');
// cleanUrl can emit a sibling file next to en/index.html; drop those too so the
// redirect rules in static/_redirects are the only thing that can answer /en.
const EN_FILES = ['en.html', 'en.htm'];

function log(msg) {
  process.stdout.write(msg + '\n');
}

function removeRecursive(target) {
  if (typeof fs.rmSync === 'function') {
    fs.rmSync(target, { recursive: true, force: true });
    return;
  }
  // Node < 14.14 fallback.
  const stat = fs.lstatSync(target);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(target)) {
      removeRecursive(path.join(target, entry));
    }
    fs.rmdirSync(target);
  } else {
    fs.unlinkSync(target);
  }
}

function main() {
  if (!fs.existsSync(BUILD_ROOT)) {
    log('❌ Build output not found at: ' + BUILD_ROOT);
    log('💡 Run the site build first.');
    process.exit(1);
  }

  const removed = [];

  if (fs.existsSync(EN_DIR)) {
    removeRecursive(EN_DIR);
    removed.push('en/');
  }

  for (const name of EN_FILES) {
    const file = path.join(BUILD_ROOT, name);
    if (fs.existsSync(file)) {
      removeRecursive(file);
      removed.push(name);
    }
  }

  if (removed.length) {
    log('✅ Dropped /en routes from build output: ' + removed.join(', '));
    log('↪️  /en and /en/all-javadocs are 301 to their root pages via static/_redirects');
  } else {
    log('ℹ️  No /en routes in build output, nothing to drop');
  }
}

main();
