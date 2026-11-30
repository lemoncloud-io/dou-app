import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

import { noindexDevBuild } from '../../../scripts/noindex-dev-build.mjs';

import { ORIGIN, PAGES, canonicalOf, outputFileOf, robotsTxt, sitemapXml } from './pages.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const DIST = join(ROOT, 'dist/apps/landing');

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
};

const parseStage = () => {
    const index = process.argv.indexOf('--stage');
    const stage = index > 0 ? process.argv[index + 1] : undefined;
    if (stage !== 'prod' && stage !== 'dev') {
        console.error('usage: node apps/landing/prerender/prerender.mjs --stage <prod|dev>');
        process.exit(1);
    }
    return stage;
};

const serve = shell =>
    new Promise(done => {
        const server = createServer((req, res) => {
            const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
            const file = join(DIST, path);
            if (path !== '/' && file.startsWith(DIST) && existsSync(file) && extname(file)) {
                res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
                res.end(readFileSync(file));
                return;
            }
            res.writeHead(200, { 'content-type': TYPES['.html'] });
            res.end(shell);
        });
        server.listen(0, '127.0.0.1', () => done(server));
    });

const lastmodOf = page => {
    try {
        const date = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...page.sources], { cwd: ROOT })
            .toString()
            .trim();
        return date || undefined;
    } catch {
        return undefined;
    }
};

const headSpec = page => ({
    path: page.path,
    lang: page.lang,
    title: page.title,
    description: page.description,
    canonical: canonicalOf(page),
    ogLocale: page.lang === 'ko' ? 'ko_KR' : 'en_US',
    ogLocaleAlternate: page.lang === 'ko' ? 'en_US' : 'ko_KR',
    alternates: page.alternates,
    jsonLd: JSON.stringify(page.jsonLd).replace(/</g, '\\u003c'),
});

const applyHead = spec => {
    const head = document.head;
    const drop = selector => head.querySelectorAll(selector).forEach(node => node.remove());
    drop(
        [
            'title',
            'meta[name="description"]',
            'link[rel="canonical"]',
            'link[rel="alternate"][hreflang]',
            'meta[property="og:title"]',
            'meta[property="og:description"]',
            'meta[property="og:url"]',
            'meta[property="og:locale"]',
            'meta[property="og:locale:alternate"]',
            'meta[name="twitter:title"]',
            'meta[name="twitter:description"]',
            'script[type="application/ld+json"]',
        ].join(',')
    );
    const add = (tag, attrs, text) => {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
        if (text !== undefined) node.textContent = text;
        head.appendChild(node);
    };
    add('title', {}, spec.title);
    add('meta', { name: 'description', content: spec.description });
    add('link', { rel: 'canonical', href: spec.canonical });
    for (const alt of spec.alternates) add('link', { rel: 'alternate', hreflang: alt.hreflang, href: alt.href });
    add('meta', { property: 'og:title', content: spec.title });
    add('meta', { property: 'og:description', content: spec.description });
    add('meta', { property: 'og:url', content: spec.canonical });
    add('meta', { property: 'og:locale', content: spec.ogLocale });
    add('meta', { property: 'og:locale:alternate', content: spec.ogLocaleAlternate });
    add('meta', { name: 'twitter:title', content: spec.title });
    add('meta', { name: 'twitter:description', content: spec.description });
    const ld = document.createElement('script');
    ld.type = 'application/ld+json';
    ld.textContent = spec.jsonLd;
    head.appendChild(ld);
    document.documentElement.lang = spec.lang;
    document.documentElement.setAttribute('data-prerendered', spec.path);
    document.documentElement.classList.remove('prerender-stale');
};

const main = async () => {
    const stage = parseStage();
    const shell = readFileSync(join(DIST, 'index.html'), 'utf8');
    const server = await serve(shell);
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch();
    try {
        for (const page of PAGES) {
            const context = await browser.newContext({ locale: page.lang === 'ko' ? 'ko-KR' : 'en-US' });
            const tab = await context.newPage();
            const errors = [];
            tab.on('pageerror', error => errors.push(error.message));
            await tab.goto(base + page.path, { waitUntil: 'networkidle' });
            await tab.waitForSelector(page.waitFor, { timeout: 15000 });
            await tab.evaluate(applyHead, headSpec(page));
            const rendered = `<!doctype html>\n${await tab.evaluate(() => document.documentElement.outerHTML)}\n`;
            const html = rendered.replaceAll(base, '');
            if (/127\.0\.0\.1|localhost:/.test(html))
                {throw new Error(`${page.path}: the snapshot still names the prerender server`);}
            await context.close();
            if (errors.length) throw new Error(`${page.path}: ${errors.join('; ')}`);
            const out = join(DIST, outputFileOf(page));
            mkdirSync(dirname(out), { recursive: true });
            writeFileSync(out, html);
            console.log(`prerendered ${page.path} -> ${outputFileOf(page)} (${html.length} bytes)`);
        }
    } finally {
        await browser.close();
        server.close();
    }
    writeFileSync(join(DIST, 'shell.html'), shell);
    writeFileSync(join(DIST, 'sitemap.xml'), sitemapXml(PAGES, lastmodOf));
    if (stage === 'prod') writeFileSync(join(DIST, 'robots.txt'), robotsTxt());
    else noindexDevBuild(DIST, ORIGIN);
};

main().catch(error => {
    console.error(error);
    process.exit(1);
});
