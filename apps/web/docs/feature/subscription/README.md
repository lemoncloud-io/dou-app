# subscription — the plan a user is on, and the clouds it allows

`apps/web/src/app/features/subscription` owns one product: **DoU Pro, sold as tiers 1 through 5,
where the tier number is the number of clouds the account may hold at once.** Around that it owns
four decisions — which tiers may be sold, which state the membership is in, whether another cloud
may be created, and what a tier change sends to the store — plus the in-app purchase flow that
executes them through the store, and, where the website sells, the hand-over to its checkout (§ 6).
Which of those this host does is its `checkout` port (`runtime.checkout`), chosen at boot
([bridge/host-ports.md](../../bridge/host-ports.md)); no file here asks the host what it is.

Every one of those decisions is a pure function in `lib/` with a hook in `hooks/` that feeds it
server data. Screens branch on the result; they never re-derive it, and no other feature derives it
at all.

## Responsibilities

This feature decides what to **offer** and what to **say**. It does not decide what is allowed —
the server does, and it is the only party that can:

- `guardQuota` is atomic and returns 409 when a cloud would overflow the allowance. The app's own
  quota check exists so the user is told why a button will not work, not to enforce anything.
- Receipts are validated server-side only. `POST /memberships/0` verifies against Apple or Google
  (backend-api → iap-api) before creating or renewing the membership; no client hits iap-api's
  `/validate/<platform>` route, which was never reachable with a client credential.
- Price is whatever the store says. `lib/price.ts` passes `displayPrice` through and formats
  nothing — a tax-inclusive local price is not something the app may compute. The server's USD
  reference value is never a fallback: with no `displayPrice` the price line is dropped, and the
  confirm screen refuses to proceed ("store unavailable") rather than sell at a price it cannot show.
  Where no store sells that is expected, since nothing can be bought there; in the app it means the shell
  handed over a product without its store price, so look at the shell's catalog mapping first.

It also refuses to execute anything irreversible. Clouds past the allowance are detected and named;
releasing one happens in `mypage`'s cloud management, at the user's hand.

## The shared contract

### 1. Every tier fact comes from the server catalog

`GET /products/plans` is the source of the sellable list, the allowance (`maxClouds`), the tier
order (`sort`) and the trial length (`trialDays`). None of it is duplicated as an app constant, so a
pricing change ships without an app release.

**`membership.product$` is a head.** The relay attaches the product with `asHead(model)`, so it
carries `{ id, name, nameEn, platform }` and no `maxClouds`, `sort` or `trialDays`. The read still
compiles — `MembershipView.product$` is typed as the wider `ProductView` — and is `undefined` at
runtime. Anything that reads an allowance off the membership is silently broken; `resolveMaxClouds`
against the catalog is the only correct lookup.

`productId` is stored `#`-prefixed (`#pro-tier-01`) and matches `product.id` once `stripPlanId`
removes the `#`. A raw `#pro-tier-01` on screen means the join failed — `planDisplayName` falls back
to the id deliberately, so the failure looks like one.

The catalog call sends **no `platform` filter**. The server filters by stage anyway, so one
unfiltered call returns both stores' tiers: the sellable list is narrowed to this build's platform
in `selectSellablePlans`, while the join still resolves a membership bought on the other store. A
platform-filtered list cannot — an iOS purchase read on an Android session would lose its allowance.

**The website's products are not in that list.** The relay lists a product the website sells
(`portone`, `stripe`) only to a call that names its provider, so the unfiltered list holds the stores'
tiers alone. A membership the website bills (§ 6) would otherwise join to nothing — its plan name
shown as the raw product id, its allowance unresolved, its trial unknown. `usePlanCatalog` therefore
reads that provider's list too, for that membership only (`webPlanPlatform`), and joins the plan, the
pending plan, the allowance and the trial from both lists; a store subscriber makes no second call. The
sellable list is still this build's store alone.

### 2. Five states, and the override that comes first

`summarizeMembership(membership, plan, now)` collapses a membership into exactly five states:

| State             | Means                                    | `isEntitled` | New cloud    |
| ----------------- | ---------------------------------------- | ------------ | ------------ |
| `none`            | Never subscribed, or `status === 'none'` | ✗            | ✗            |
| `active`          | Paid period running (payment retry too)  | ✓            | ✓            |
| `cancelScheduled` | Ending, paid period still running        | ✓            | if `isValid` |
| `expired`         | `validUntil` has passed                  | ✗            | ✗            |
| `blocked`         | An operator shut it off from the console | ✗            | ✗            |

Two rules hold this together, and both were bought with production bugs:

**Entitlement is not the server's `isValid`.** `cancelScheduled` covers two endings that read the
same on screen: the user turned auto-renew off (`autoRenewing === false`), or the purchase was
cancelled outright — a refund, a revocation, a cancellation the store made — which sets `canceledAt`
and `status === 'canceled'`. `isValid` goes false on that second kind (and on a passed `validUntil`)
while `validUntil` may still lie ahead. Reading it as entitlement zeroes the allowance of someone
whose period is still running and flags their clouds as excess. The paid window decides entitlement;
`isValid` only decides whether the server will provision (§ 3), which is why an ending subscription
keeps its allowance either way and may add a cloud only while `isValid` holds.

**`blocked` is not `expired`.** The store keeps charging through an operator block, so telling that
user their subscription expired is wrong in the direction that produces support tickets.

The admin override is read first and wins, matching the relay's own derivation: `adminStatus ===
'active'` grants (allowance from `adminProductId`), `expired`/`canceled` block. The judgement runs
off those raw fields, not off the stored `status` — the relay derives `status` once at write time
and nothing sweeps it afterwards, so a lapsed grant still reads `active` there. Comparing
`adminUntil` to the render clock is right the moment it passes. Both predicates,
`isAdminOverrideActive` and `resolveEffectiveProductId`, come from
[`@chatic/subscription`](../../../../../libs/core/subscription/README.md) and are shared with the admin console — the
same server contract is not implemented twice.

`isSuper` is **not** read. It was the earlier spelling of an indefinite grant, the relay stopped
deriving from it, and its holders were migrated onto overrides; reading it here would keep a second,
staler axis alive in one client.

Entitlement and the store also come apart, which is why `SubscriptionSummary` carries
`hasLiveReceipt` next to `isEntitled`. A grant is entitled with nothing at the store; a block leaves
the store charging with entitlement gone. Anything that talks to the store — replacing a plan,
naming an `oldPlanId` — follows `hasLiveReceipt`.

Whether a trial is **offered** is a separate question from how long one is: `usePlanCatalog.trialEligible`
is the server's `trialEligible` from `memberships/mine` (what the website's own `start` judges), or
`!trialUsed` for a server that omits it (`isTrialEligible`, the website's fallback too). The plan picker, the
confirm screen and the cloud guide show a trial badge or CTA only when it is true — and the confirm
screen freezes it with the rest of the purchase terms, because buying spends the trial. The backend
package's `MembershipView` does not list the field yet, so it is read through `TrialFields`.

`trialDaysLeft` is reported only when `validFrom + trialDays` measured against now lands inside
`(0, trialDays]`. The stores disagree subtly about what the receipt's start timestamp means, and a
wrong number here is a promise to the user.

### 3. The allowance

`useCloudQuota` is the one place that answers "may another cloud be added". `used` counts clouds
whose `status !== 'expired'`; `limit` is `currentPlan.maxClouds`, or `null` when the join could not
resolve it.

Whether the server will provision at all is the server's own judgement, and the app reads it
rather than re-deriving it: `guardQuota` refuses a membership whose `isValid` is false, and the
membership response carries the same `isValid`, so `evaluateCloudQuota` refuses on a definite
`false` (reason `canceled`, toast "구독이 취소되어 클라우드를 추가할 수 없어요."). Turning auto-renew off
does not set `canceledAt` — the receipt service records a cancellation time only for a revocation or
an involuntary cancellation — so an ending subscription adds clouds up to its allowance, as the
product defines a subscriber until the period ends. If the receipt service ever starts setting
`canceledAt` on a voluntary cancellation, that is the change that makes ending subscribers refused
again. An unread flag refuses nothing.

`null` is **not zero**. A granted membership with no product, or a catalog that has not loaded,
means the app does not know — so it does not refuse. The server says no if the answer is no.
Reasons are suppressed while the inputs are still loading: a "subscription required" line over a
half-loaded membership is worse than a moment of silence.

After a downgrade the relay decides which clouds go on hold, and the app never guesses it. It asks
the user first: `POST /memberships/0/drops` (`useMarkDrops`) records the clouds to give up when the
allowance shrinks, and `KeepCloudsPage` asks the opposite question — which to keep — and sends the
rest (`lib/keepClouds.ts`). The list is the final state: owned clouds not listed lose their mark,
an empty list clears them all, so the screen never sends one. A mark is read from
`state$.plan === 'drop'` only — `plannedAt` is stamped when a mark is set and left behind when it is
cleared. Unmarked clouds are held in the relay's own order if the user never chooses.

What the relay then holds is reported from `state$.hold === 'downgrade'` (`HeldCloudsBanner`), not
worked out from the allowance. A held cloud is still a candidate on the keep screen: the relay lets a
mark be withdrawn during the hold, which is how a held cloud is chosen back. After seven days a held
cloud that was marked loses its slot — it leaves the membership's `cloudIds`, and nothing on this
side brings it back, so no screen promises that. The banner has no delete button; releasing a cloud
stays in cloud management.

### 4. Buying a tier, and replacing one

Adjacency is **app policy**, not a store or backend rule. A tier change may move one step:

| Current                | Target                | Kind                          |
| ---------------------- | --------------------- | ----------------------------- |
| none                   | `sort === 1`          | `new`                         |
| none                   | any other             | `blocked` (`entryTier`)       |
| expired, tier N        | this store's tier N   | `new`                         |
| expired, tier N        | any other, tier 1 too | `blocked` (`resubscribeSame`) |
| a running tier         | the same tier         | `current`                     |
| a running tier         | one step up or down   | `upgrade` / `downgrade`       |
| a running tier         | two or more steps     | `blocked` (`tierJump`)        |
| the other store's tier | the same tier         | `current`                     |
| the other store's tier | any other             | `blocked` (`otherStore`)      |

The rule was set when each new cloud asked for its own email verification, so a tier 1 → 3 jump
would have collected two verifications before either cloud was usable; that half no longer holds,
since a cloud is now created without one. The other half — a multi-step drop stranding several
clouds at once — is unchanged. The refusal copy states the rule without a reason. `getTierRefusal`
splits the `blocked` cases because they read nothing alike to the user, and `nearestSelectablePlan`
offers the closest pickable tier instead (ties go to the cheaper one).

**An expired subscription comes back on the tier it lapsed from, not on tier 1.** The relay keeps
`productId` through an expiry, so `usePlanCatalog.resubscribePlan` (`findResubscribePlan`) still
knows the tier and picks this store's plan at that rank — a subscription bought on the other store
comes back as this store's equal, which is the same match-by-`sort` axis `isOtherStorePlan` uses.
Sending a returning subscriber to tier 1 would leave most of the clouds they already verified held
until they had climbed back. The picker opens with that plan already chosen. It is still a new
purchase: `replaceablePlan` stays `undefined` (there is no live receipt), so no `oldPlanId` is sent
and nothing is replaced at the store. The screens show a trial only for `none`; whether a returning
subscriber is offered one is the store's call. A lapsed tier the
catalog cannot resolve, or this store does not sell, falls back to the entry-tier rule. Only
`expired` gets this — a `blocked` membership is not a lapse, and the rule is the same before and
after the 30-day hold ends (only the cloud copy differs there).

**A subscription is changed only on the store that bills it** (ADR-0173 §6). The two stores' plan
ids differ, so `isOtherStorePlan` matches the plan in force by `sort` and refuses every other tier:
the other store has no record of the subscription, and a "change" there is a second one billed by
both. `usePlanCatalog.isOtherStore` tells the detail screen to replace "Change plan" and "Manage in
store" with a note naming the billing store — this device's store management cannot see it either.

The plan a change replaces is `replaceablePlan` — the **receipt's** plan, and only while
`hasLiveReceipt` holds. An admin grant must never be named as the plan the store is replacing.

The store join key differs per store, and getting it wrong fails silently: on Apple the config key
is the product id, while on Google every tier shares one parent SKU (`ProductView.planId`) and the
key is the _base plan_ id. `matchNativeProduct` is the only join, and `lib/nativeProducts.test.ts`
guards the parent-SKU regression.

`buildPurchaseProduct` then fixes two things for a replacement:

- the offer is always `base`. The free trial exists once, on the first tier-1 subscription; sending
  its token on a replacement is refused by the store or bills the wrong offer.
- `oldPlanId` (the `#`-stripped current product id) must be present on Android. The shell derives
  the replacement mode from old-vs-new plan rank, and without it the store books a brand-new
  subscription instead of an upgrade.

### 5. Two refusals before the store opens

`purchaseAndValidate` refuses ahead of the charge, because `validateMembership` runs _after_ the
store has taken the money — failing there would leave a paid subscription with nothing to attach to.

1. **Guest.** "Log in" is the actionable instruction. This is a backstop; both entry points route a
   guest to login first.
2. **No social credential.** A subscription attaches to a cloud and cloud ownership is
   social-account based. Only a definite `'absent'` blocks — `'unknown'` means the profile has not
   landed or the server never built the `link$` slot, and refusing on that would stop paying
   customers from renewing.

A third refusal comes **from the server, after the store charged or on restore**: while a website
subscription (portone/stripe) is running, the relay answers a store receipt with
`409 CONFLICT - <provider> subscription is active`, restores and re-sent receipts included. It is not a
payment failure, so `useSubscriptionIap.validate` turns it into `WebSubscriptionActiveError`
(`lib/webSubscriptionActive`, matched on the 409 _and_ the message — a bare 409 is not claimed).
`SubscriptionConfirmPage` and `useRestorePurchases` then raise the "you have a subscription paid on the
web" dialog (`useWebSubscriptionNotice`) whose button opens the website's subscription list through the
shell, instead of `purchaseFailed` / `restoreFailed`. A restore stops at the first such refusal — it
covers the whole account, so skipping receipts one by one would only repeat it.

### 6. Outside the app, the website sells

Where the website sells (`runtime.checkout.kind === 'web'` — a browser tab, unless its host
declares otherwise) there is no store, so this feature sells nothing itself: the website's checkout
(the landing app's `/subscription`, on the policy host — `WEB_SUBSCRIPTION_URL`) does. The relay
writes a subscription bought there into the same membership, with `platform` set to the website's
payment provider (`portone` or `stripe`, `isWebBilled`), so everything above reads it unchanged once
its plan is joined — from its provider's own list, which the unfiltered catalog leaves out (§ 1). The
detail leaves out the stores' tier-change notes ("moving up applies now, moving down at renewal") for
it: a change the website bills is made, and explained, on the website.

**Who is handed over.** `canCheckoutOnWeb` says yes to anyone a store is not billing right now: no
receipt, a lapsed one, an admin grant with no receipt, or a subscription the website bills. A running
App Store or Google Play subscription stays — the relay refuses a web purchase while one is live, and
§ 4's rule that a subscription changes only where it is billed holds for the website as for the
stores. A live receipt that names no platform counts as a store's; every receipt before the website
was one.

**Only a membership that was read decides.** One that failed to load, or is waiting on a connection,
would read as "no subscription" and send a store subscriber to a website that refuses them, so the
hand-off waits for a successful read and otherwise shows the screen behind it as before. A guest
account is the one membership answered without a request: a membership belongs to a signed-in
account, so `useMembershipInfo` answers a guest with none (`isValid: false`) as a successful read,
and the hand-off goes ahead as it would on the relay's own empty answer.

**Where.** `WebCheckoutHandoff` stands in front of `plans` and `confirm`, so every way in — MY's
list, the guide, home's banner and cloud switcher, the allowance dialog — reaches it without each
entry deciding. It replaces the history entry rather than pushing one (`leaveForWeb`), so back from
the website lands on the screen that led there, not on a picker that would send the reader out again.
The detail offers "change plan" (through the same picker) and, for a website subscription, "manage on
the web" (the website's list); its banners open the latter too. A store's subscription gets the
`otherStore` note naming the store instead of a button — or, when the membership names no store, the
`mobileOnly` line, which is true of it: only the app can change a store's subscription.

**The app sells it itself, with the app's sign-in** ([ADR-0373](../../../../../docs/adr/0373-a-web-checkout-sells-inside-the-app-through-a-shared-checkout-library.md)).
Where the web sells — a browser tab, or a virtual shell that declares the web — the hand-off replaces the
picker with `/subscription/checkout` (`InAppCheckoutRoute` → `pages/inAppCheckout/InAppCheckoutPage`)
instead of the website: a billing country, the plans, the payer fields the won provider needs, then a card
window and the start of the subscription, on the app's own session. Managing a subscription ("manage on the
web") still leaves for the website through `runtime.checkout.open`. The calls and the provider windows come
from [`@chatic/checkout-web`](../../../../../libs/checkout/web/README.md) and the rules from
[`@chatic/subscription`](../../../../../libs/core/subscription/README.md), both shared with the website;
the screen and its words are this app's. The server answers these calls for an account's main user only, so a
guest or a paired device is told to sign in with Google. Leaving the screen re-reads the membership.

The route loads the screen only when `runtime.checkout.kind === 'web'`; a store or an empty declaration (the
phone and desktop apps) is sent to the picker without loading it, so the store build never requests the chunk
(`InAppCheckoutRoute.test.tsx`). Only the screen's folder takes values from the library
(`inAppCheckoutBoundary.test.ts`), and no chunk the web loads at start carries a provider SDK
(`yarn check:web-payment-sdk` after `nx build web`). The sandbox has two sources, in this order: the virtual shell's harness value, then the
debug setting `checkout.sandbox` (debug overlay › Config), which only a dev or local build reads
(`checkoutSandbox` in `lib/inAppCheckout.ts`). With it on, payer calls carry `?sandbox=1` and the card window
is the library's stand-in; a dev build says on the screen where to change it.

**On production the website does not sell yet.** Its account pages open on dev hosts only; on the
production host `/subscription/plans` is the one subscription page, listing the published plans with
the stores' links in place of checkout. That is where a browser lands there, and it is the one page
the website lets others link to before checkout opens. "Manage on the web" cannot appear there: no
membership carries the website's platform until it sells.

**No sign-in here first.** The list's empty state leads a browser guest to the guide like anyone
else: the website signs the buyer in itself, and the purchase attaches to that account, not to this
tab's session. This tab learns of it only once it is signed in to the same account — a buyer who
picks another account on the website, or a guest who stays one, sees no subscription here.

**Where a store sells, the website is never offered.** The stores do not allow pointing a buyer at another
way to pay, so a running website subscription opened in the app gets a note (`detail.webBilled`) with
no link and no "manage it at …" line, and the tier picker refuses every tier as `otherStore`.
`isOtherStore` counts a running website subscription as another store's whether or not the catalog
lists its plan, and the picker refuses every tier when it has no plan to judge against, so a store sale
on top of the website cannot start. "Running" is the relay's own test for refusing a store receipt
(§ 5), which `isHeldByWeb` mirrors: a live receipt, an admin grant over a lapsed one, or a renewal
payment still being confirmed (`status: 'pending'`). Once none of those holds the website no longer
stands in the way, so the detail offers "subscribe again" through this store's picker, which reopens
the lapsed tier as this store's equal (§ 4). "Manage in store" never appears for it: the store has
nothing of it to manage.

## Boundaries

**Six screens, one walk.** `/subscription` lists the running subscription (or an empty state),
`detail` shows it with one status banner, `guide` argues _why_ a cloud, `plans` asks _which tier_,
`confirm` states what the change does before the store opens, and `keep` asks which clouds stay after
a downgrade. MyPage always lands on the list; the list's empty state leads to `guide`; the home promo
banner still lands on `guide` and the cloud switcher still goes straight to `plans` (ADR-0091 §4,
narrowed by ADR-0173).

**Only `confirm` talks to the store.** The picker chooses and nothing else, so the purchase answer
has exactly one listener. `confirm` shows current against new, when it applies and the amount, and
only then opens the sheet — an upgrade applies now and a downgrade waits for renewal, and that has to
be read before paying, not on a receipt. What "now" costs differs by store: Apple charges the new
plan in full and refunds the unused part; Google, in the time-proration mode the shell asks for,
charges nothing now and turns the unused part into time on the new plan, bringing the next billing
date forward. `purchaseTier` resolves to the membership the relay just
validated, and the completion dialog draws from it instead of waiting on the refetch. That refetch
still lands before `purchaseTier` resolves, and it turns the tier into the account's own — no longer
one to buy, with nothing to replace and no trial left. So `confirm` freezes the terms it showed when
the buy is tapped and keeps them until the purchase fails or is cancelled: its "not a tier you can
pick" redirect to `plans` applies to someone who opens the screen, not to a purchase it already
started, and the dialog describes the change that was bought. Leaving the dialog replaces the flow in
history, so back from the detail never returns to a confirm button.

**The status banner is one judgement.** `deriveBanner` (`lib/scene.ts`) picks a single banner by
priority — block, expiry, scheduled ending, restored, renewal reminder — and the info table's rows
come from `deriveInfoRows`, because `validUntil` is the next charge, the last day or the expiry date
depending on the state, and showing all three makes the reader work out which. Tapping the banner
opens the store's subscription management — in a browser, for a subscription the website bills, the
website's (§ 6); where neither applies it opens nothing. The "restored" banner has no relay signal behind it: the
app shows it only when it saw the state go from an ending to running within the session
(`stores/useRestoredSignal`), so a reinstall or another device never shows it. The expired banner
promises the old clouds back only within the relay's 30-day hold (`EXPIRED_HOLD_MS`, a copy of the
relay's own constant).

**What is not drawn.** The design also has a payment-failure banner, past subscriptions in the list
and a refunded amount. The relay has no grace-period signal, no history a user may read, and no
amounts on a membership, so none of the three is rendered.

**Cloud management reads the membership through this feature.** [mypage](../mypage/README.md)'s
cloud list shows the subscription's standing above the clouds, and it composes four exports rather
than re-deriving the plan join: `useCloudManageScene` (is there a subscription at all, and which
banner is up — `deriveCloudManageBanner`, narrower than `deriveBanner` because that screen is about
the clouds: a block, a lapse, or a queued downgrade that will hold some of them), `CloudManageBanner`
(that banner, with the keep-clouds pill on the queued downgrade), `CurrentPlanCard` (the plan with
its own status word) and `useCloudQuota` (the `used / limit` figure).

**A used-up allowance gets a dialog, not a toast.** `AddCloudFlowHost` opens `AddCloudLimitDialog`
when the quota's reason is `limitReached`: with a higher tier in the catalog (`hasHigherTier`, judged on
both stores' tiers so an off-native session, which has no store tiers of its own, is not told it is at the top) it offers
the plan picker; at the top tier there is no plan to change to — a dead "change plan" button would
read as broken — so it states the ceiling ("up to N clouds", N being the allowance in force, read
from the catalog rather than written into the copy) and offers the subscription list
(`ROUTES.subscription.root`, MyPage's own entry) where the clouds already held can be reviewed. The
toast it replaced could carry no action, which left the user to find either screen on their own.

**A purchase provisions exactly one cloud.** Every cloud past the first on a multi-cloud tier is
created by `useAddCloud`. The affordances for that live on other screens and features do not import
each other, so the request arrives through a store seam — `stores/useAddCloudRequest` (and
`stores/useEmailBindRequest` for binding an email to a cloud that has none). `AddCloudFlowHost` and
`EmailBindRequestHost` render `null`, and run no queries, until asked, so app boot does not gain a
membership fetch. Both mount on `PrivateShell` rather than `AppRuntime`: the flow navigates and
therefore needs router context, and `AppRuntime` is a sibling of the router, outside it.

**Adding a cloud is a stepped flow that asks for no email and no name up front.** A cloud reaches
`active` with no email bound, so `useAddCloud` sends neither. `AddCloudFlowHost` draws the flow on
the shared step frame ([create and edit frames](../../shell/create-and-edit-frames.md)):

| Step      | What it shows                                                             | What it sends                           |
| --------- | ------------------------------------------------------------------------- | --------------------------------------- |
| confirm   | the plan, the cloud count before and after, and the setup time            | `make`, on the button                   |
| preparing | that setup continues with the app closed; the only button closes the flow | nothing — it re-reads the cloud list    |
| ready     | "name it", or later                                                       | nothing                                 |
| failed    | a retry when `canRetryCloudSetup` allows one, otherwise where to look     | the relay's setup retry                 |
| name      | a 1–20 character name                                                     | `cloud.update` with the id and the name |
| done      | "create the first place", or later                                        | a cloud switch, then home's place flow  |

The verdict behind the confirm step is judged on fresh data only: the flow re-reads the clouds and
the membership on mount and waits for `useCloudQuota`'s `isFetching` to clear, because the cache it
answers from meanwhile may be out of date (another device may have used the last slot). Once the
person has pressed the button the quota is no longer consulted — `make` invalidates the queries the
quota reads, and the re-read verdict (now "full", counting the new cloud) would otherwise flash the
limit dialog over the flow. A refused `make` keeps the confirm step, says so there, and re-reads the
clouds and the membership (`useRefreshCloudQuota`) so that a slot another device took in the meantime
turns into the limit dialog rather than a second refusal, and the step counts from what it re-read. Once
offered, the step stays up through later background re-reads, with its button off until they settle.

The preparing step learns the outcome from the cloud's catalog row (`resolveCloudRowState`), which
the `cloud.activated` runner refreshes and `useCloudSetupRecheck` re-reads every five seconds while
the step is up. Nothing is announced as ready before that row says so, and closing the flow abandons
nothing: the cloud keeps being set up and the switcher shows its state. After a retry the relay's list
can still answer with the failure it had before; the flow ignores an `error` row whose `updatedAt` is
the one it saw when the retry was pressed, and reads a retry answered with `error` or no status as
refused. A retry whose answer was lost re-reads the list as well, and a row that is being set up again puts
the flow back on the preparing step. An error belongs to the step that raised it and is not carried into the
next one. The done step names the cloud only when a name was saved in this flow — the name the relay
gives an unnamed cloud is an internal label.

**A name counts as saved only when the answer carries it.** `useUpdateCloudProfile` compares the
`name` in the `cloud.update` answer with the one it sent and fails the save when they differ or the
answer has none — a relay that predates owner renames answers 200 and drops the name, and that must
not read as success. On success the cloud list cache receives the answered name, not the typed one. The save itself re-reads no list, and drops one that was already out: the relay's list
answers with the old name for up to about a second after a rename. A screen that mounts in that second
reads the list on its own; the cloud lists and the switcher keep showing the locally saved name over it
(the hold is described in [home](../home/README.md)).
The name step keeps its field and reports the failure in place; skipping it leaves the name the relay
gave the cloud.

A cloud's recovery email is registered from cloud management only
([mypage](../mypage/README.md)), through `stores/useEmailBindRequest` and `EmailBindRequestHost`,
whose `EmailVerifyDialog` always binds to an existing cloud (`check`, then `confirm` with its
`cloudId`). Nothing here nags for a missing one — no banner, no switcher prompt. What is not optional
once an address is given is uniqueness: `useCloudEmailGuard` refuses a reused address
on `send`/`resend`, before a code goes out, because the backend does not error — it silently
overwrites the first cloud's `verify$.cloudId` pointer and breaks that cloud's release cascade. A
released (`expired`) cloud frees its address again. An address **another user** registered is the
relay's to refuse, since the app cannot see other users' clouds: `send`/`resend` answer
`409 CONFLICT - alias[…] is already registered`, and the guard turns that into its own refusal
(`addAccount.emailAlreadyRegistered`) rather than the generic "failed to send", and
`useVerifyEmailCode` files it as a `warn`, since it is an answer rather than a breakage. Both apply to
`send`/`resend` only, where the relay raises it. `isEmailAlreadyRegistered` matches the leading
`409 CONFLICT` alone — the only conflict those steps raise — and anchors it at the start of the
message, because the rest echoes the address.

**`Purchase` is the bridge's one push-result command.** The store answers with `OnPurchaseSuccess` /
`OnPurchaseError` rather than a reply. The `checkout` port turns that back into a promise and is the
only place that logs a store failure — a `user-cancelled` code as `info`, because a cancellation is an
ordinary outcome and filing it as an error misreads the funnel. See
[bridge/host-ports.md](../../bridge/host-ports.md) for how it settles a purchase.
`useRestorePurchases` is the recovery path for the gap in the middle — the store charged, the
validation never landed — and is a hook because two screens reach it.

## What not to do

- **Do not read a product field off the membership.** `product$` is a head. Join the catalog.
- **Do not gate entitlement on `isValid`.** It goes false on a refund or revocation while the paid
  period may still run. It gates provisioning only — and there, read it rather than re-deriving it
  from `autoRenewing`, `status` or `canceledAt`.
- **Do not treat `limit === null` as zero.** It means unresolved; let the server refuse.
- **Do not call `useTierPurchase` to learn what the current plan is.** A second instance stands up a
  second `useSubscriptionIap` for nothing. Read `usePlanCatalog` directly — that is why
  `usePlanOptions` does.
- **Do not import this feature from another one.** Raise a request through `stores/useAddCloudRequest`
  or `stores/useEmailBindRequest`; for a read-only view of the membership, compose what the barrel
  exports for cloud management (`CloudManageBanner`, `CurrentPlanCard`, `useCloudManageScene`,
  `useCloudQuota`). The barrel re-exports `SubscriptionRoutes`, so importing it drags every
  subscription page into the calling chunk.
- **Do not surface a raw error message.** `throwIfApiError` throws backend strings and axios throws
  `"Request failed with status code 500"`; both would land in a toast. Only an `EmailVerifyRefusal`
  is shown verbatim, and `isEmailVerifyRefusal` matches by name so it survives chunk boundaries.
- **Do not disable a refused tier card with HTML `disabled`.** It swallows the tap and reads as a
  broken button. `PlanCard` stays tappable with `aria-disabled`, and the tap opens
  `TierRefusalDialog` with the actual rule.
- **Do not add a second plan picker.** `SubscriptionPlansPage` is the only screen that picks a tier,
  and `SubscriptionConfirmPage` the only one that buys it.
- **Do not judge a keep choice by `plannedAt`.** It outlives the mark. Read `state$.plan`.
- **Do not read the drops response's `excess` as "pick more".** It counts owned clouds against the
  current plan's allowance, not against the marks; the selection count is what makes a choice complete.

## Traps that the tests do not cover

```bash
npx jest --config apps/web/jest.config.js --testPathPatterns="features/subscription"
```

The suites cover the pure modules by value comparison — the five states and the admin override,
the `limit=null` rule, the `#` join and the Apple/Google key confusion, the parent-SKU regression,
the Android replacement payload, the banner and keep-choice rules, the keep screen's request, and the i18n
interpolations. What they cannot catch:

| Trap                       | What happens                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IS_DEV` dry run           | `useAddCloud` passes `dryRun` in dev, mirroring the membership route, so no real infrastructure is provisioned. Cloud creation on tiers 2–5 is therefore not exercised in dev.                                                                                                                                                                                    |
| Android plan order         | The Google strategy's `planOrder` (`libs/checkout/store/src/google.ts`, filled from `VITE_SUBSCRIPTION_IAP_PLANS_ANDROID` in `apps/mobile/src/config/families.ts`) derives an upgrade/downgrade rank from the env list's `indexOf`. If that order diverges from tier order, the direction flips — passing an exact `oldPlanId` is what keeps the judgement sound. |
| `make` returns early       | `POST /clouds/0/make` returns once the model exists (`status=init`); workspace assignment and deploy follow asynchronously with no SLA. The flow's preparing step means accepted, not ready — it and the switcher show the provisioning state until the catalog row turns `active`.                                                                               |
| One email per cloud, today | A recovery email is optional, but one address can back only one cloud (see `useCloudEmailGuard` above), so recovering all five clouds of tier 5 needs five addresses.                                                                                                                                                                                             |
| The website's side         | `subscription-web-checkout.spec.ts` (web-e2e, browser mode) proves the hand-off leaves for the right address on the dev host, and answers that address itself. Whether the website's page is open there, and what the production host shows, is the landing app's to test.                                                                                        |

The debug overlay's IAP screen maps 1:1 onto the bridge commands this feature uses, which is the
fastest way to exercise a purchase path without a real charge → [debug/](../debug/README.md).

## Further reading

- [purchase-and-restore.md](./purchase-and-restore.md) — the store price, the purchase handshake, restore,
  the keep-clouds choice and what is measured against the device clock.
- [cards.md](./cards.md) — the plan cards, status banner and key/value tables in `components/cards/`.
- [bridge/](../../bridge/README.md) — the single native ↔ web message seam.
- [state/stores.md](../../state/stores.md) — why the cross-feature request seams are zustand stores.
- [home/README.md](../home/README.md) — the banners and the cloud switcher that raise the requests.
- [mypage/README.md](../mypage/README.md) — cloud management, where a cloud is actually released.
- [`@chatic/data-*`](../../../../../libs/core/data/README.md) — `SubscriptionRepository` and `cloud.makeCloud`
  behind `runtime.data.useRuntimeRepositories()`.
