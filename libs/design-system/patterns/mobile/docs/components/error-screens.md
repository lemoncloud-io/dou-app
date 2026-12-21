# Error screens

`apps/web` mounts these around its routes:

```text
apps/web
  ├─ app.tsx     <ErrorBoundary FallbackComponent={ErrorFallback}>
  ├─ routes/     errorElement: <RouterErrorFallback onError={…}>
  └─ runtime/    useGlobalLoader() → <GlobalLoader/> · useVersionCheck() → <VersionUpdateBanner/>
```

- **They bring no translations with them.** `VersionUpdateBanner` reads `version.*` keys and the three error
  screens read `error.screen.*` (`error/useErrorScreenText.ts`), all from the consuming app's locale files.
  Every error-screen lookup carries its English default from `ERROR_MESSAGES`
  ([`@chatic/design-system-components`](../../../../components/docs/feedback/README.md#error_messages)).
  `useErrorScreenText` never suspends: the app's top-level error boundary sits outside its `<Suspense>`.
- **`ErrorFallback`** is a `react-error-boundary` fallback: it classifies the error by substring — both
  English and Korean, so a Korean connection message reads as a network failure the same as `'network'` —
  and focuses its own container so a screen reader lands on the error. It matches Korean substrings but no
  bare English words such as `token`, `server` or `request`, which appear in ordinary crashes ("reading
  'accessToken'", "Unexpected token '<'") and would send a plain bug to the login screen.
- **`RouterErrorFallback`** is the router's `errorElement` and classifies `isRouteErrorResponse` by status;
  a 404 renders `NotFoundPage` and, deliberately, does **not** call `onError`.
- **`GlobalLoader`** portals the logo over the page while its `isLoading` prop is true; `apps/web` feeds
  it from `useGlobalLoader` (`@chatic/runtime-react/react-utils`), which a UI library may not import.
- **`VersionUpdateBanner`** is `fixed`, so it caps itself at the host's `--app-width`; the host renders it
  when `useVersionCheck` finds a newer build.
