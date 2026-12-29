# ADR-0476: Agents send images with a tool of their own

> Status: Accepted · Decided: 2026-12-29 · Amends: decision 2 of [ADR-0397](./0397-reads-are-open-and-posts-are-approved-in-the-chat.md), whose four posting tools become five · Scope: `libs/features/agent-tools/`, `apps/cli/`

## Context

An agent connected to DoU could send text, replies, mentions and reactions, but no image. The app already sends images from a page through `sendImageMessage`, which needs no React and no browser. What the agent side lacked is a way to get at a file: the page has a picker, an agent has a path.

A path is also a new kind of risk. The posting tools so far send text the agent wrote in the chat, where the person can read it. A path names a file the person may not have looked at, and a message in a room can ask an agent to send one.

## Decision

1. **`image_send` is its own tool**, and not a `paths` input of `message_send`. Claude Code keeps an approval per tool name, so a person who chose "don't ask again" for text has not agreed to send files. It is a posting tool like the other four: `dou connect claude` gives it no rule, Claude Code asks before the first one, and the person may keep the approval. The Ask agent is denied it.
2. **Files are read by a port that `apps/cli` fills.** `@chatic/agent-tools` runs on any platform and reads no files. It checks the input, then the gate, then calls the port, so a refused call opens no file. Without the port the tool is not listed.
3. **The type of a file is read from its first bytes.** PNG, JPEG, GIF and WebP are accepted, and the name's extension is ignored. This keeps a key or a text file renamed to `.png` out, and uploads an image under its real type. When any file fails a check, nothing is sent.
4. **No thumbnail is made.** The upload contract allows an image without one, and the app already sends GIFs so.
5. **The upload order, retries and failure rules stay in `sendImageMessage`.** The backend adds the pending row before it and removes that row when the send fails, since the engine has no retry button. It also remembers whether the send had started, to tell `upload_failed` (safe to repeat) from `send_unknown` (look first).

## Alternatives

- **Add `paths` to `message_send`.** One tool less, but every kept text approval would silently cover files.
- **Ask before every image.** Safest, but unattended sessions could not send, and it would differ from the other posts. The person chose an approval that stays.
- **Take the image as base64 in the call.** No file access, but a 20 MB image would pass through the model's context.
- **Make thumbnails with a native image module.** The CLI ships as a single executable, and a native module per platform would have to ship beside it.

## Consequences

- Once the approval is kept, only the image check and the room lists stand between a message that asks for a file and that file. Real images, such as screenshots, pass the check.
- The original goes out whole, its EXIF location included, as it does from the app.
- A receiver has no small version to draw, so a large image costs a full download in the feed.
- The engine is started by launchd or the Studio, not by the terminal, so macOS may refuse it a folder the terminal can read. The error says so.
- All the images of one message are held in memory while they upload, up to 200 MB.
