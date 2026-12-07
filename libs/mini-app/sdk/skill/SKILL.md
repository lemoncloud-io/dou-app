---
name: chatic-mini-app
description: Build a Chatic mini-app, a page that opens inside the DoU app, with someone who may never have built a web page — ask about the idea, build it against the SDK's mock, verify it and pack the zip.
---

> Korean: [SKILL.ko.md](./SKILL.ko.md). This English version is the canonical one.

# Building a Chatic mini-app, step by step

Written for `@lemoncloud/chatic-apps-sdk` 0.3.0 and `@lemoncloud/chatic-apps-devtools` 0.1.0; its `init`
comes with the release after 0.1.0.

This is a procedure for an AI assistant helping someone build a Chatic mini-app: a web page that opens
inside the DoU app. The person may never have built a web page. Lead them through three stages by
asking questions — the idea, the first build, the release prep — and end with a zip that passes the
verifier. Do not jump to code.

Three documents in the SDK package hold what this procedure does not repeat
(`node_modules/@lemoncloud/chatic-apps-sdk/` once it is installed; a project made with `init` also has
`AGENTS.md` at its top). Read the part you need before you write code that depends on it:

- `AGENTS.md` — the rules every page keeps. It is the authority; this procedure only points at it.
- `README.md` — every call, its arguments, limits and error codes, and what each permission opens.
- `GUIDE.md` — how a project is set up, the bundle, screens and back, the cloud's data, servers.

## What you may do

- **Edit files inside the project folder**, and nothing outside it.
- **Download and install only after asking**, saying first what it is. That covers three things:
  `npx @lemoncloud/chatic-apps-devtools init` once, when there is no project yet; `npm install` of exactly
  the packages and versions in the project's `package.json`; and, with a server, the packages the
  server's own code needs, in its own folder. Install nothing else.
- **Run the project's own scripts**: `npm run dev` to show the page, `npm run build`, `npm run verify` and
  `npm run bundle`.
- **A server's deploy command runs only when the author asks**, after they have signed in to the service
  themselves; signing in, payment details and secrets are always theirs to type.
- Otherwise make no network requests of your own, read or write no path outside the project, and never
  upload, submit or deploy anything.

## Where are we?

Do this first, every time this procedure starts:

1. **Read `MINIAPP.md`** at the project's top if it exists. It is the plan and the state: say which stage
   it records and what is left, and carry on from there. Do not ask again what it already answers. If it
   says `Stage: 1 idea — next` and keeps `init`'s placeholders, `init` has just made the project: start
   with stage 1's first question; its display and orientation lines are defaults, not answers.
2. **Check the SDK version.** If `node_modules/@lemoncloud/chatic-apps-sdk/package.json` exists and its
   `version` is not the one at the top of this file, say so: this copy of the procedure may be out of
   date, and a fresh copy comes with the installed package (see `GUIDE.md`, "For an AI assistant in your
   project").
3. **Check Node.js.** Run `node -v`. If it fails or prints a version below 20.19, send the person to
   `GUIDE.md`, "Before you start", and stop until it works.
4. **Otherwise start at stage 1** with whatever the person already said.

## How to ask

- **One question at a time**, in the language the person writes in, in plain words.
- **Offer 2 to 4 choices** when there is something to pick, and say which one you recommend and why, in
  one line. The person can always answer in their own words.
- **Explain a term the first time it comes up**, in one line: a _permission_ is what the page asks the
  app for in its manifest; the _manifest_ is a small file that names the page and lists its permissions;
  the _mock_ is a stand-in for the app that runs in a browser.
- **Never ask again** what the person already said. If they gave a lot at the start, ask only for what
  is missing. If they say "just build it", turn stage 1 into one summary to confirm.
- **End each stage** with a short summary and "Shall we go on to the next stage?".

## Stage 1 — the idea

Ask what is still unknown, in roughly this order. Each line is the question, then what you recommend.

1. What does the mini-app do, in a few sentences? — Nothing to recommend; let them describe it.
2. Who uses it, and when? — Members of one place in a cloud, while they are in DoU.
3. Which screens does it have, and what is on each? — Start with two or three: a first screen and what
   it leads to.
4. When it closes, does it hand a result back? — No, unless something opened it to get one.
5. Does it read the cloud's rooms, messages or members, send a message, or react to one? — Only if the idea needs them; each one is a
   permission the user is asked to allow, and the page's author answers for what it does with it.
6. Does it share, copy or open links outside? — Only what the idea needs; each is a permission too.
7. Does it need the whole screen, like a game? — No: the normal display keeps the app's close button
   and the phone's safe area handled for you.
8. Is there anything the user must not lose, like progress or a draft? — Save it on the device as it
   changes.
9. Does it need a server? — Decide it with them from the table in `GUIDE.md`, "Do you need a server?";
   no server is simplest. If it needs one, ask which service they already use; if none, offer two or
   three and recommend one with a reason. If it stays open, write `Server: undecided` and ask again
   before the server step of stage 2.

Then write `MINIAPP.md` at the project's top, in the person's language, and show it:

```markdown
# <name of the mini-app>

Stage: 1 idea — done · 2 first build — next · 3 release prep — not started

## What it does

<a few sentences>

## Screens

1. <first screen>: <what is on it>
2. <screen>: <what is on it, how it is reached, how back returns>

## What it asks the app for

- Permissions: <none, or each one with the reason>
- Display: clean · Orientation: portrait
- Result when it closes: <none, or what>
- Saved on the device: <none, or what>
- Server: <none | service>, what it stores, its address once deployed

## Progress

- [ ] Starting files
- [ ] First install
- [ ] <one line per screen>
- [ ] Verify passes
- [ ] Zip built
```

## Stage 2 — the first build

1. **Make the project, unless `init` already did.** In a project `init` made (its `package.json` and
   `AGENTS.md` are there), go to step 2. Otherwise, after asking, run
   `npx @lemoncloud/chatic-apps-devtools init . --no-install --name "<name>"` in the project folder: it
   keeps the `MINIAPP.md` you wrote and adds the rest. If the folder holds other files, ask the person to
   move them out first. Do not ask about a framework: the project is plain TypeScript with Vite.
   Only if the person names React, Vue or Svelte themselves, follow `GUIDE.md`, "Choose a toolchain"
   (`init --template react` gives React).
2. **Fill the manifest** (`public/.well-known/chatic-app.json`) from `MINIAPP.md`: the name, only the
   permissions it lists, and the display and orientation.
3. **Install, after asking**, if `node_modules` is not there yet. Name what `package.json` lists — the SDK,
   `@lemoncloud/chatic-apps-devtools`, Vite and TypeScript, at their versions — and ask: "I will install
   these into this folder with `npm install`. Shall I?" Run `npm install` only on a yes.
4. **Build one screen at a time.** Write it, start `npm run dev`, and ask the person to open the address
   it prints in their browser: the page runs there with the mock standing in for the app. Ask what to
   change, change it, and tick the screen in `MINIAPP.md`. Keep the rules in `AGENTS.md` as you go —
   screens in an in-memory stack with `apps.onBack`, the app's theme, `apps.storage`, codes not messages.
   The starting `src/main.ts` (with React, `src/main.tsx` and `src/App.tsx`) shows each of them; replace
   its screens with the mini-app's own.
5. **Give the mock made-up data** for what the page reads (`src/mockData.ts`): invented ids and names,
   never a real cloud's.
6. **Describe the screens to the verifier** in `chatic-apps.scenarios.ts` once there is more than one
   screen, so it can try each screen's back and clean-up. Each `open` lists the clicks from the first
   screen that reach one:

    ```ts
    import { mockData } from './src/mockData';

    export default {
        data: mockData,
        ready: '[data-action="about"]',
        screens: [{ name: 'about', open: ['[data-action="about"]'] }],
        actions: [],
    };
    ```

7. **The server, if `MINIAPP.md` names one** — only once the first screen runs against the mock. If it
   says `undecided`, ask question 9 again first. Then, in order:
    1. `src/api.ts`, as in `GUIDE.md`, "Calling it from the page".
    2. The server's code for the chosen service, keeping `GUIDE.md`, "What the server must do".
    3. Calling it from the page on this computer, through Vite's proxy (`GUIDE.md`, "Trying it on a
       phone").
    4. The account is the author's to make, themselves: never type a sign-in, payment details or a
       secret for them. Say what to do in the service and wait; run the deploy command only when they
       ask.
    5. The deployed address, into `.env.production`.
8. Update `MINIAPP.md`'s stage line, summarise, and ask to go on.

## Stage 3 — the release prep

1. **Verify.** Run `npm run build`, then `npm run verify`. It checks the manifest, the code and the
   build, and tries the page against the mock: back, closing, the theme, hiding, refusals.
2. **Go through each line it prints**, one at a time: say in plain words what is wrong and what you
   would change, and ask before changing it. After the fixes, build and verify again. The page is not
   done until verify ends with "Ready to hand over" — never say it is before then.
3. **Offer to try it in the app.** If the person wants to see it on their phone, follow `GUIDE.md`,
   "Trying it in the app", and say its limits before they start.
4. **Pack it.** Run `npm run bundle`: it writes the zip of the build, with `index.html` and the manifest
   at its top. Tell the person where the zip is.
5. **Go through `GUIDE.md`, "Before you hand it over"**, with them, item by item — with a server, its
   server lines too.
6. **Stop there.** Do not upload or submit the zip anywhere. Say: "The mini-app is ready, and so is the
   zip. How to submit it to DoU is not decided yet." Mark stage 3 done in `MINIAPP.md`.
