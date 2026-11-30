# @chatic/composer-drafts

**What was left unsent in a composer, per conversation.** `apps/web` and `apps/desktop-web` keep their
drafts in a store made here, so the rules are the same on both: what counts as a draft, how many are kept,
and what is never stored. Each app only says where the store lives (ADR-0183 for why drafts exist).

Tags: `layer:feature` · `platform:any` · `formfactor:any`. It depends on `zustand` and nothing else; the
storage comes from the app, so the package needs no DOM.

## Making a store

```ts
import { createComposerDraftStore } from '@chatic/composer-drafts';

export const useComposerDraftStore = createComposerDraftStore<HeldFileDraft>({
    persist: { name: 'chatic.composer.drafts', storage: asDomStorage(deviceStore) },
});
```

| Option    | Default | Means                                                                                                                                                                                                   |
| --------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `persist` | none    | `{ name, storage }`, `storage` a key-value `StateStorage`: the texts are written there as JSON and come back with the next store, keeping only string values. Without it the drafts live in memory only |
| `max`     | `50`    | how many conversations keep a draft; the oldest write is dropped first                                                                                                                                  |
| `F`       | `never` | the type of a held file, for an app whose composer holds files before sending                                                                                                                           |

The state is `texts` and `held`, keyed by scope: the app's own key for a conversation, such as a channel
id, or `channelId#rootNo` for a thread so a thread's draft is its own.

| Action                  | Does                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------- |
| `setText(scope, text)`  | keeps the text and moves the scope to the newest end; an empty text drops the draft |
| `clear(scope)`          | drops one scope's text                                                              |
| `setHeld(scope, files)` | keeps the files waiting to be sent; an empty list drops the scope                   |
| `clearAll()`            | drops every text and every held file, for a sign-out                                |

`hasComposerDraft(state, scope)` is true for text that is not blank or for a held file — what desktop-web's
channel list marks with a pencil.

## Rules

1. **An emptied field is no draft.** `setText(scope, '')` removes the scope, so clearing the field after a
   send clears the draft. Writing the same text, clearing a scope that has none, or emptying a scope
   that is already empty does nothing: the state object stays as it was and nothing is written to storage.
2. **Held files are never stored.** Only `texts` reaches `persist`: a page `File` cannot be serialised,
   and a shell file is a copy its folder sweeps, so a stored one could be gone by the send.
3. **Storage is the app's choice and its failures are the app's storage's.** Both apps pass a tolerant
   device store, so a full or blocked storage costs the draft, never the composer.
4. **Sign-out is the app's to wire.** The store has no session; each app registers `clearAll()` with the
   runtime's logout callbacks, which run on every sign-out, a forced one included, so the next account never
   opens a room onto another person's unsent words.

| App                | `persist`                              | Held files                                 |
| ------------------ | -------------------------------------- | ------------------------------------------ |
| `apps/web`         | device store, `chatic.composer.drafts` | `{ id, source }` per scope                 |
| `apps/desktop-web` | device store, `chatic.composer.drafts` | none (the attachments are its own panel's) |
