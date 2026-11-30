import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROBOTS_META = /<meta\s+name="robots"[^>]*>/gi;
const NOINDEX_META = '<meta name="robots" content="noindex, nofollow" />';

const htmlFiles = dir =>
    readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return htmlFiles(path);
        return name.endsWith('.html') ? [path] : [];
    });

export const noindexHtml = html => {
    const withoutRobots = html.replace(ROBOTS_META, '');
    return withoutRobots.replace(/<head>/i, `<head>\n        ${NOINDEX_META}`);
};

export const devRobotsTxt = publishedOrigin =>
    [
        `# Not the published site: see ${publishedOrigin}.`,
        '# Crawling is allowed so the noindex in every page head is read.',
        'User-agent: *',
        'Allow: /',
        '',
    ].join('\n');

export const noindexDevBuild = (distDir, publishedOrigin) => {
    const files = htmlFiles(distDir);
    for (const file of files) writeFileSync(file, noindexHtml(readFileSync(file, 'utf8')));
    writeFileSync(join(distDir, 'robots.txt'), devRobotsTxt(publishedOrigin));
    return files.length;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const [distDir, publishedOrigin] = process.argv.slice(2);
    if (!distDir || !publishedOrigin) {
        console.error('usage: node scripts/noindex-dev-build.mjs <distDir> <publishedOrigin>');
        process.exit(1);
    }
    const count = noindexDevBuild(distDir, publishedOrigin);
    console.log(`noindex: ${count} html file(s) in ${distDir}`);
}
