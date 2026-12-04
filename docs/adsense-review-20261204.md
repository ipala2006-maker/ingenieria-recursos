# AdSense follow-up: 4 December 2026

This supersedes the operational recommendations in the November review notes.
Google again reported **Low value content**. Google has not supplied a failing
URL or its internal scoring, so the findings below are reproducible weaknesses,
not a claim that we know the exact reason for the editorial rejection.

## Policy and Decision

Official sources consulted on 4 December 2026:

- https://support.google.com/adsense/answer/12176698?hl=es
- https://support.google.com/adsense/answer/10015918?hl=es
- https://support.google.com/adsense/answer/81904?hl=es
- https://support.google.com/publisherpolicies/answer/11112688?hl=es
- https://adsense.google.com/start/resources/3-types-of-sites/
- https://www.rfc-editor.org/rfc/rfc5545.html (bounded calendar export)

Google explicitly recognizes free online tools as a possible AdSense site type.
It still requires useful original content and a usable, accessible site. There
is no documented mandatory blog, article count, word count, traffic threshold or
technical patch that guarantees approval. We will not invent reviews, users,
institutional endorsements, activity or review traffic.

## Verified Before Changes

- HTTPS, ads.txt (the existing publisher), robots.txt and the sitemap returned
  valid public responses. These were not the reported rejection and are retained.
- A fresh Chromium session saw the real InMobi SDK open a large blocking consent
  interface on Home and Materias while all advertising was disabled. In the
  default English browser fixture it also presented English copy. This blocked
  the first use of the actual product; it is not proof that consent caused the
  AdSense rejection or that Spanish browser profiles use that language.
- The public planner was functional but its visible result was mostly a sample
  timetable. Its .ics recurrence had no end date.
- About loaded the app's data catalog and productivity/authentication scripts.
  It exposed legal text for an active AI assistant and demonstration plans that
  did not describe the current release accurately.
- The old generic guides were still published, despite no longer being part of
  the product's navigation. They are not the intended identity of Estudiemos.

## Changes

1. **A usable public product, not a blog.** The existing planner now calculates
   daily/weekly reserved time and concrete conflicts, using the actual schedule
   rules. Overlapping minutes are counted only once, including triple overlaps.
   It has a complete worked result in static HTML, also visible without login or
   JavaScript. The same content is delivered to people and crawlers.
2. **A real course-period output.** A chosen start/end date bounds .ics export;
   dates are validated, no class precedes the selected interval, and recurrence
   stops inclusively. The existing local drafts survive. Print uses the browser,
   not a PDF service. Export is accurately described as a file, not live Google
   Calendar synchronization. Holidays/travel are not falsely inferred.
3. **No unnecessary consent wall during review.** No advertising or CMP SDK is
   automatically started while `release.features.ads` is false/unknown. Existing
   decisions are not deleted or altered. The explicit preferences page still
   loads the same real InMobi CMP, even with ads off. When advertising is enabled,
   CMP initialization returns; all approval, consent, account and audience gates
   remain in place. This does not grant or synthesize consent.
4. **Clear publisher information.** About explains actual personal/shared data,
   roles, optional Drive, .ics and anonymous/account use. It gives the established
   official project contact, not fabricated legal details. It no longer loads
   account/tool code. The terms retain student origin, launch-stage pricing
   transparency and the requirement of explicit consent to any future charge.
5. **Retired generic guides.** Their sources remain in Git, but are excluded from
   the public asset build. Known old URLs return HTTP 410 with a useful route back
   to the planner, for all user agents; unrelated URLs remain ordinary 404s. No
   personal notes, materials, classroom records or files are removed. This is
   product cleanup, not a crawler-only exclusion or a claim that noindex exempts
   any other page from AdSense's policies.
6. **Safe updates.** The new planner script tolerates previously prefetched HTML;
   internal navigation keeps consistent cross-document/reduced-motion behavior.
   The disabled AI block is hidden before its first render as well as at runtime.
7. **Build security.** CI identified GHSA-37g9-w4hg-h9qr in Miniflare's development
   WebSocket dependency. Pin its compatible `ws` dependency to the maintainer's
   patched 8.23.0 release. Do not bypass the audit, run an indiscriminate forced
   upgrade or change production service dependencies.

The first public check also reproduced Chrome's `ViewTransition opt-in disabled`
on Home > Planner, despite all controls working. Linked CSS was too late for the
arriving document's opt-in. A small CSS opt-in in the three study-view HTML heads
fixes it before external fonts/styles load; the existing reduced-motion styling
still applies. This was reproduced and corrected in an isolated live-response
experiment before changing the published pages. Reference:
https://developer.chrome.com/docs/web-platform/view-transitions/cross-document

## Boundaries and Cost

- AdSense remains **off**; `siteReady`, placement review, consent/audience and
  slot gates are not changed. No ad is requested to test approval or generate an
  impression. Existing exclusion of Pro, empty, unknown-consent and native
  contexts remains unchanged.
- No publisher ID, ads.txt, DNS, billing, Supabase schema, user data, provider
  configuration, token, secret or invitation/authentication permission changes.
- Public calculations/persistence/export run locally. No additional Supabase
  reads, writes, background polling or LLM requests. About removes app/API work.
  Only requests to known retired guide URLs need the small frontdoor handler;
  ordinary assets continue through Workers Static Assets/CDN.
- No broad firewall changes and no trusting a caller merely because it claims
  to be Googlebot. User-agent tests check equal delivery, not verified crawler
  identity or proof that Google's entire crawl has completed.

## Validation

- [x] Standalone unit regression, CSP check and both Workers' dry-run compilation.
- [x] Existing product/ad fixtures: no live ad requests, revocation, Pro, empty,
      guest, account ownership, audience and native exclusions.
- [x] Compiled public flows in Chrome and WebKit at desktop/tablet/mobile sizes:
      first use, editing, conflict results, export, persistence and legal links.

Deployment completion also requires the final public smoke flow, explicit real
CMP access and crawler-style HTTP checks. Run
`node tests/adsense-public-product.smoke.cjs --live` on the deployed origin;
the deployment report records the result.

Fixtures isolate account/API access; they do not mutate production accounts.
The live smoke uses real anonymous public requests without interception. Routing
live requests in the WebKit harness produced false prefetch access-control errors;
the direct public navigation did not. Compiled fixtures still isolate requests.
Browser-engine tests are not a claim of new physical iPhone/Android testing.

## Next AdSense Review

After the deployed pages are verified, open **Sites > estudiemos.ar**, read the
reported issue and request another review. Keep the public version stable;
do not remove/re-add the site, manufacture visits/clicks or enable ad serving to
force evaluation. The official review guidance allows a review to take days and,
in some cases, two to four weeks. No exact waiting period before requesting it,
word count or number of articles is being invented here.

These changes improve demonstrable product value and remove actual first-use
problems. They cannot guarantee Google's editorial decision, user demand,
advertising inventory acceptance or future revenue. If the same generic rejection
persists, provide Google the public planner URL and request more specific feedback
through the available account/community support channels rather than padding the
site with unrelated content or claiming a new technical problem without evidence.
