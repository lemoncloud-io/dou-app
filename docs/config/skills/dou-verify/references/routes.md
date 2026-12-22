# Screens by address

The paths of the web app's main screens, and how each surface opens one. Use it to reach the screen under test
without pressing through the app ([`locating.md`](./locating.md#moving-between-screens)).

## Opening a path

| Surface                  | How to open a path                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------- |
| DoU Studio               | `page_navigate { path }`; the answer's `path` is where the app ended up                 |
| iOS simulator            | `open_url` with `chatic://<path>` on a prod build, `chatic-dev://<path>` on a dev build |
| Virtual shell scenario   | `deeplink` ([`shell.md`](./shell.md))                                                   |
| Browser pane (no Studio) | `navigate` to the web's origin plus the path                                            |

- `page_navigate` moves the page through the app's own router and never reloads it. It does not switch the cloud or
  place: a `cid` or `sid` in the query is read only when the path arrives as a deep link or a push tap. Switch with
  the app's own controls, or open the link on a surface that takes deep links.
- A path the signed-out app does not know sends the page to `/auth/login`, and a signed-in one to `/`. Read the
  answer's `path`, then confirm the screen with `page_expect` or `page_query`.
- Which links the phone app accepts, and how `/s`, `/i`, `/apps/<appId>` and `cid` / `sid` resolve, is in
  [`apps/mobile/docs/system/deeplink.md`](../../../../../apps/mobile/docs/system/deeplink.md). This page does not
  repeat it.

## Main screens

Source: `ROUTES` in [`apps/web/src/app/routes/paths.ts`](../../../../../apps/web/src/app/routes/paths.ts), mounted by
`apps/web/src/app/routes/PrivateRoutes.tsx`; each area's own `features/<area>/routes/index.tsx` lays out the screens
under it. When a path here and `ROUTES` disagree, `ROUTES` is right and this table is stale.

| Screen                 | Path                                             | Area (`apps/web/src/app/features/…`) |
| ---------------------- | ------------------------------------------------ | ------------------------------------ |
| Home (room list)       | `/`                                              | `home`                               |
| Room                   | `/channels/<channelId>/room`                     | `channels`                           |
| Thread                 | `/channels/<channelId>/thread/<rootNo>`          | `channels`                           |
| Room settings          | `/channels/<channelId>/settings`                 | `channels`                           |
| Room files             | `/channels/<channelId>/files`                    | `channels`                           |
| Start a direct message | `/channels/start-dm`                             | `channels`                           |
| Place                  | `/place/<placeId>`                               | `place`                              |
| Place settings         | `/place/<placeId>/settings`                      | `place`                              |
| Search                 | `/search`                                        | `search`                             |
| Notifications          | `/notifications`                                 | `notifications`                      |
| My page                | `/mypage`                                        | `mypage`                             |
| Account                | `/mypage/account`                                | `mypage`                             |
| Settings               | `/mypage/settings`                               | `mypage`                             |
| Notification settings  | `/mypage/settings/notifications`                 | `mypage`                             |
| Lab                    | `/mypage/settings/lab`                           | `mypage`                             |
| Cloud management       | `/mypage/cloud-manage`                           | `mypage`                             |
| Devices                | `/mypage/devices`                                | `pairing`                            |
| Subscription           | `/subscription`                                  | `subscription`                       |
| Help                   | `/help`, a topic at `/help/<slug>`               | `help`                               |
| Mini apps              | `/miniapps`, managing them at `/miniapps/manage` | `miniapps`                           |
| Sign in (signed out)   | `/auth/login`                                    | `auth`                               |

A room or place path needs an id from the screen: read it from the room list with `page_query`, or from the address
the app shows after opening the room once.
