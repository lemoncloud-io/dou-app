---
name: guide
description: Give a short overview of using DoU with Claude and point to the DoU guide the person's team shares. Use when the person asks for the DoU guide or how to use DoU with Claude, for example "DoU guide", "두유 가이드 보기" or "dou 사용법".
---

# DoU guide

Answer in the person's language, in a few short lines:

1. **What it is.** DoU is a chat service. Connected through the `dou` command, Claude can see the person's room list, read
   messages in the rooms they choose and, only if they allow it, send messages there.
2. **Getting connected.** Install `dou` with the install script (the `connect` skill offers it), sign in by approving a code on a
   device that is already signed in, or with a code sent to their phone, then register it with Claude. The `connect` skill of this plugin walks through it.
3. **Checking it.** The `status` skill explains whether DoU is signed in, running and registered, and what Claude may
   do.
4. **Who decides what Claude sees.** Only the person, in their own terminal, with `dou rooms`: Claude starts with access
   to nothing, the `dou` command refuses to give it more without a person at a terminal who confirms, and Claude is told
   never to try.
5. **More detail.** The full DoU guide is the one the person's team shares. Ask the team where it is if they do not have
   it.

Do not invent features, links or install commands that are not listed here.
