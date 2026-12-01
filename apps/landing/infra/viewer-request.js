const PAGES = ['/', '/ko', '/policy/terms', '/policy/privacy', '/policy/child', '/subscription/plans'];

const APP_ROUTES = ['/s', '/i', '/apps', '/policy', '/subscription'];

const PASSTHROUGH_PREFIXES = ['/.well-known/', '/assets/'];

const FILE_EXTENSIONS = [
    '.html',
    '.js',
    '.mjs',
    '.css',
    '.map',
    '.json',
    '.webmanifest',
    '.xml',
    '.txt',
    '.ico',
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.svg',
    '.webp',
    '.avif',
    '.woff',
    '.woff2',
    '.ttf',
    '.otf',
    '.mp4',
    '.webm',
    '.mp3',
    '.pdf',
    '.lottie',
];

const APP_SHELL = '/shell.html';

const MISSING = '/__not-found__';

// eslint-disable-next-line @typescript-eslint/no-unused-vars, unused-imports/no-unused-vars -- CloudFront calls the global handler
function handler(event) {
    const request = event.request;
    let uri = request.uri;
    if (uri.length > 1 && uri.charAt(uri.length - 1) === '/') {
        uri = uri.substring(0, uri.length - 1);
        request.uri = uri;
    }

    if (PAGES.indexOf(uri) !== -1) {
        return request;
    }

    for (let i = 0; i < PASSTHROUGH_PREFIXES.length; i++) {
        if (uri.indexOf(PASSTHROUGH_PREFIXES[i]) === 0) {
            return request;
        }
    }

    const segment = uri.substring(uri.lastIndexOf('/') + 1);
    const dot = segment.lastIndexOf('.');
    if (dot > 0 && FILE_EXTENSIONS.indexOf(segment.substring(dot).toLowerCase()) !== -1) {
        return request;
    }

    for (let i = 0; i < APP_ROUTES.length; i++) {
        if (uri === APP_ROUTES[i] || uri.indexOf(APP_ROUTES[i] + '/') === 0) {
            request.uri = APP_SHELL;
            return request;
        }
    }

    request.uri = MISSING;
    return request;
}
