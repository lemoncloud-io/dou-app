# Feedback

## `LoadingFallback`

The full-screen loading state both web apps show while a lazy screen or the session is on its way:
`apps/web` as its top-level `<Suspense>` fallback, `apps/desktop-web` as its route fallback before sign-in.

- **It names its `status` region from `common.loading` with an English default,** because it renders while
  the locales are still on their way.
- **It draws no logo:** in the app the launch splash is the only screen that does.
- An optional `message` is shown above the dots.

## `ERROR_MESSAGES`

The English title, description and two action labels of each error screen (`network`, `auth`, `server`,
`client`, `unknown`, `notFound`). The screens in
[`@chatic/design-system-patterns-mobile`](../../../patterns/mobile/docs/components/error-screens.md) read
their copy from the app's locale files and use these as defaults, because they render when something already
failed — possibly the `/locales` request itself — and a raw key there would be worse than English.
`apps/landing`'s route error screen reads `ERROR_MESSAGES.unknown` directly.
