import type { Messages } from './messages';

const MANIFEST = 'public/.well-known/chatic-app.json';

export const en: Messages = {
    title: 'Chatic app check',
    groups: {
        meta: 'Name, icon and display (meta tags)',
        permissions: 'Permissions',
        code: 'Code',
        bundle: 'Bundle',
        start: 'Starting up',
        backAndClose: 'Back and close',
        display: 'Theme',
        lifecycle: 'Hiding and coming back',
        actions: 'Buttons',
        cloudData: 'Cloud data',
    },
    rules: {
        'meta/missing': {
            problem: () => 'The page does not say its name, icon or permissions',
            fix: () =>
                'write them as tags in the <head> of index.html: <meta name="application-name" content="…">, <meta name="description" content="…">, <link rel="icon" href="./icon.png">, <meta name="chatic:permissions" content="">',
        },
        'meta/name': {
            problem: () => 'The page has no usable name',
            fix: () => 'write <meta name="application-name" content="…"> in index.html, 1 to 100 characters',
        },
        'meta/description': {
            problem: () => 'The page has no description',
            fix: () => 'write <meta name="description" content="…"> in index.html: one line on what it does',
        },
        'meta/icon': {
            problem: icon => (icon ? `The icon ${icon} is not in the build` : 'The page has no icon'),
            fix: () => 'put the picture in public/ and point at it: <link rel="icon" href="./icon.png">',
        },
        'meta/permissions': {
            problem: () => 'The page does not say which permissions it asks for',
            fix: () => 'write <meta name="chatic:permissions" content=""> in index.html, empty when it asks for none',
        },
        'meta/unknown-permission': {
            problem: permission => `"${permission}" is not a permission the app knows`,
            fix: () => 'remove it from chatic:permissions, or fix its spelling',
        },
        'meta/display': {
            problem: () => '"chatic:display" is not one the app knows',
            fix: () => 'use "clean", "titled" or "immersive"',
        },
        'meta/orientation': {
            problem: () => '"chatic:orientation" is not one the app knows',
            fix: () => 'use "any", "portrait" or "landscape"',
        },
        'meta/script-only': {
            problem: tag => `The code adds the "${tag}" tag while the page runs; the app never sees it`,
            fix: () => 'write the tag in index.html itself, and take it out of the code',
        },
        'meta/unused-permission': {
            problem: permission => `The page asks for "${permission}" and never uses it`,
            fix: permission => `remove "${permission}" from chatic:permissions in index.html`,
        },
        'meta/missing-permission': {
            problem: permission => `The page uses something that needs "${permission}", and does not ask for it`,
            fix: permission => `add "${permission}" to chatic:permissions in index.html`,
        },
        'meta/manifest-only': {
            problem: () => 'The page says its name and permissions in a manifest only',
            fix: () =>
                `move them to tags in index.html (application-name, chatic:permissions, …); the app still reads ${MANIFEST}, for now`,
        },
        'meta/manifest-ignored': {
            problem: () => 'The page has tags and a manifest; the app reads only the tags',
            fix: () => `delete ${MANIFEST}`,
        },
        'manifest/invalid': {
            problem: () => 'The manifest cannot be read',
            fix: () => 'make it a JSON object, with permissions as a list',
        },
        'manifest/version': {
            problem: () => 'The manifest has the wrong manifestVersion',
            fix: () => 'set "manifestVersion": 1',
        },
        'manifest/name': {
            problem: () => 'The manifest has no usable name',
            fix: () => 'give "name" 1 to 100 characters',
        },
        'manifest/unknown-field': {
            problem: field => `The app ignores the manifest field "${field}"`,
            fix: () => 'remove it, or fix its spelling (manifestVersion, name, permissions, display, orientation)',
        },
        'manifest/unknown-permission': {
            problem: permission => `"${permission}" is not a permission the app knows`,
            fix: () => 'remove it, or fix its spelling',
        },
        'manifest/display': {
            problem: () => 'The manifest\'s "display" is not one the app knows',
            fix: () => 'use "clean", "titled" or "immersive"',
        },
        'manifest/orientation': {
            problem: () => 'The manifest\'s "orientation" is not one the app knows',
            fix: () => 'use "any", "portrait" or "landscape"',
        },
        'manifest/unused-permission': {
            problem: permission => `The page asks for "${permission}" and never uses it`,
            fix: permission => `remove "${permission}" from the manifest's permissions`,
        },
        'manifest/missing-permission': {
            problem: permission => `The page uses something that needs "${permission}", and does not ask for it`,
            fix: permission => `add "${permission}" to the manifest's permissions`,
        },
        'code/unknown-data-method': {
            problem: method => `${method} is not something the app lets a page read`,
            fix: () => 'use a method listed in the SDK README; the app refuses any other',
        },
        'code/local-storage': {
            problem: () => 'The page keeps data in localStorage, which the phone can clear',
            fix: () => 'use apps.storage instead',
        },
        'code/os-theme': {
            problem: () => "The page follows the phone's dark mode, not the app's",
            fix: () => 'use apps.context.theme and apps.onContextChange',
        },
        'code/history-routing': {
            problem: () => 'The page moves between screens with browser history',
            fix: () => 'keep screens in an in-memory list and use apps.onBack',
        },
        'code/popup': {
            problem: () => 'The page opens a popup or uses window.opener, which replaces it in the app',
            fix: () => 'use apps.openUrl for links, and a redirect for logging in',
        },
        'code/version-compare': {
            problem: () => 'The page compares version numbers',
            fix: () => 'ask apps.supports(…) whether a feature is there',
        },
        'code/error-message': {
            problem: () => "The page decides on an error's message text",
            fix: () => 'check error.code instead',
        },
        'bundle/missing': {
            problem: () => 'The page is not built yet',
            fix: () => 'run your build (npm run build), then verify again',
        },
        'bundle/layout': {
            problem: () => 'The build folder has no built index.html at its top',
            fix: () => 'build again (npm run build), and keep index.html at the top of the project',
        },
        'bundle/build-output-only': {
            problem: () => 'The build folder has files that are not build output (sources, maps, dotfiles)',
            fix: () => 'remove them, or turn source maps off in the build',
        },
        'bundle/mock': {
            problem: () => 'The stand-in for the app (the mock) is in the built page',
            fix: () => 'install it only inside if (import.meta.env.DEV) { … }',
        },
    },
    issues: {
        threw: {
            problem: issue => `The page crashed: ${issue.detail ?? ''}`,
            fix: 'catch the error, and check error.code',
        },
        reported: {
            problem: issue => `The page reported an error: ${issue.detail ?? ''}`,
            fix: 'find where it is thrown and handle it',
        },
        'not-ready': {
            problem: issue => `The page never showed ${issue.detail ?? 'its ready mark'}`,
            fix: 'check that the page starts, or fix "ready" in the scenario file',
        },
        'could-not-run': {
            problem: issue => `This check could not run: ${issue.detail ?? ''}`,
            fix: 'check the scenario file and the build',
        },
        'never-connected': {
            problem: () => 'The page never connects to the app',
            fix: 'call await connect() once when the page starts',
        },
        'no-data-connect': {
            problem: () => 'The page asks for cloud data and never connects to it',
            fix: 'call await apps.data.connect() before reading, or remove the cloud data permissions',
        },
        'root-back-taken': {
            problem: () => 'On its first screen the page keeps the Android back button, so back cannot close it',
            fix: 'call apps.onBack(null) on the first screen',
        },
        'selector-missing': {
            problem: issue => `${issue.screen ?? 'A step'}: ${issue.detail ?? 'a button'} is not on the page`,
            fix: 'fix the selector in chatic-apps.scenarios.ts, or the button',
        },
        'screen-no-back': {
            problem: issue => `${issue.screen}: on this screen, Android back closes the whole page`,
            fix: 'call apps.onBack(back) while a screen is open',
        },
        'back-closed': {
            problem: issue => `${issue.screen}: Android back closed the page instead of going back`,
            fix: 'call apps.onBack(back) while a screen is open',
        },
        'back-still-taken': {
            problem: issue => `${issue.screen}: after going back, the page still keeps the Android back button`,
            fix: 'call apps.onBack(null) when you are back on the first screen',
        },
        'stream-left': {
            problem: issue => `${issue.screen}: ${issue.count} live update(s) keep running after leaving the screen`,
            fix: 'call stop() on each subscription when the screen closes',
        },
        'listener-left': {
            problem: issue => `${issue.screen}: ${issue.count} event listener(s) stay after leaving the screen`,
            fix: 'remove them (removeEventListener) when the screen closes',
        },
        'interval-left': {
            problem: issue => `${issue.screen}: ${issue.count} timer(s) keep running after leaving the screen`,
            fix: 'call clearInterval when the screen closes',
        },
        'root-back-not-closing': {
            problem: () => 'Android back on the first screen does not close the page',
            fix: 'call apps.onBack(null) on the first screen, and do not push browser history',
        },
        'close-not-closing': {
            problem: () => 'The page cannot be closed',
            fix: 'return true from onCloseRequest, or use it only while there is unsaved work',
        },
        'theme-ignored': {
            problem: () => "The page does not change when the app's theme does",
            fix: 'apply the theme in apps.onContextChange',
        },
        'no-save-on-hide': {
            problem: () => 'The page does not save when the app hides it',
            fix: "save to apps.storage when document.visibilityState becomes 'hidden'",
        },
        'asked-again': {
            problem: () => 'After the user said no to sharing cloud data, the page asks again',
            fix: 'on CONSENT_REFUSED, explain why the page needs it and stop',
        },
        'cloud-streams-open': {
            problem: issue => `${issue.count} live update(s) keep running after the user changed cloud`,
            fix: 'stop subscriptions in apps.data.onCloudChanged',
        },
        'cloud-ignored': {
            problem: () => 'The page does not react when the user moves to another cloud',
            fix: 'in apps.data.onCloudChanged, show a notice or call apps.finish()',
        },
        'cloud-retries': {
            problem: () => 'After the user moved to another cloud, the page keeps asking for data',
            fix: 'stop reading in apps.data.onCloudChanged: nothing answers any more',
        },
        'big-list': {
            problem: issue => `${issue.screen}: with a long list the page draws ${issue.count} elements`,
            fix: 'keep and draw only the rows on screen',
        },
        'no-retry': {
            problem: issue => `When reading ${issue.detail} was refused for being too frequent, the page gave up`,
            fix: 'on RATE_LIMITED, wait error.details.retryAfterMs and try again',
        },
    },
    passed: '✓ Ready to hand over.',
    failed: count => `✗ ${count} thing(s) to fix.`,
    warned: count => `! ${count} warning(s) above: worth fixing, and they do not stop the hand-over.`,
    noScenarioFile: "Screen checks were skipped: add chatic-apps.scenarios.ts to try each screen's back and clean-up.",
    notBuilt: 'Behaviour checks were skipped: build the page first.',
    talksTo: hosts => `The page talks to: ${hosts} — check what each one receives.`,
    bundle: (files, kilobytes) => `Bundle: ${files} files, ${kilobytes} KB.`,
    detailsHint: 'Add --details to see the rule behind each line.',
    bundled: (file, files) => `✓ Packed ${files} files into ${file}. This is the zip to hand over.`,
    bundleFailed: reason => `✗ Could not pack the page: ${reason}`,
    init: {
        askName: fallback => `Name of the mini-app, as people will see it (Enter for "${fallback}"): `,
        description: 'One line on what this mini-app does.',
        notEmpty: dir => `${dir} already has files in it. Run init in an empty folder, or name a new one.`,
        unknownPermission: names => `Unknown permission(s): ${names}.`,
        sdkFileMissing: file => `${file} is missing: install @lemoncloud/chatic-apps-sdk 0.3.1 or later.`,
        created: (dir, files) => `✓ Created ${files} files in ${dir}.`,
        installFailed:
            'Something above did not finish. Paste the whole message into your AI tool and ask it what to do.',
        nodeTooOld: version =>
            `Node.js ${version} is too old for the project: install the LTS version from nodejs.org (20.19 or later), then run init again.`,
        next: folder => [
            ...(folder ? [`  cd ${/\s/.test(folder) ? `"${folder}"` : folder}`] : []),
            '  Open your AI tool in this folder and say "start".',
        ],
        agentsPointer: skill =>
            `> Starting a new mini-app, or \`MINIAPP.md\` names a stage as next? Follow the procedure in [${skill}](./${skill}).`,
        thisProject: facts =>
            [
                '## This project',
                '',
                `- Name: ${facts.name}`,
                `- Made with \`chatic-apps init\`, template \`${facts.template}\`; the plan and progress are in \`MINIAPP.md\`.`,
                `- Packages: ${facts.sdk}, ${facts.devtools}. \`GUIDE.md\` and \`README.md\` are in \`node_modules/@lemoncloud/chatic-apps-sdk/\`.`,
                '- Name, description, icon, permissions, display and orientation: the meta tags in `index.html` are the truth, not this file. Change them there; the app reads only the tags written in that file.',
                '- Done means `npm run build` and then `npm run verify` ends with "Ready to hand over".',
            ].join('\n'),
    },
};
