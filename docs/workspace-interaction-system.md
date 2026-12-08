# Workspace Interaction System

Reference inspection: miFACU Home, Materias and its detail sheet, Calendar,
Mis archivos and its add dialog, Groups and its new-group dialog, Profile.
Only visible UI, computed presentation and normal navigation were inspected.
No data was saved, no paid feature was unlocked, and no application source,
third-party branding, mascot or private account content was imported.

## Pattern Mapping

| Reference pattern | Estudiemos implementation |
| --- | --- |
| Gabarito headings and rounded outline symbols | Local variable Gabarito, Geist home text, system UI/control text, rounded Lucide icons and Estudiemos' own Sigma mark |
| Persistent navigation during section changes | Native cross-document view-transition names for the existing rail and main, with ordinary navigation as fallback |
| Soft shared selection highlight | One CSS indicator following actual ARIA states in Calendar, Files, charts, Friends and Classroom tabs |
| Side detail sheet | Desktop Account sheet, keeping native modal focus, Escape, scroll containment and session handling |
| Compact rounded forms and contextual controls | Existing dialogs with consistent surfaces, focus and press feedback; content remains unchanged |
| Short color feedback and softer panel movement | 150ms control colors, 240-280ms ease-out entry/selection, 120ms native dialog exit |

## Safety And Performance

`workspace-interactions.js` is presentation-only. It does not handle clicks or
touches, cancel events, write storage, navigate, fetch, poll, authenticate or
change permissions. It observes narrowly defined ARIA/open/hidden attributes,
batches work with requestAnimationFrame, tracks size changes and releases
detached groups. No animation library is added.

The display font is a same-origin 34KB variable WOFF2 with font-display swap and
an included SIL OFL license. Its failure falls back to the existing body font.
Geist is also served locally with its SIL OFL license; the initial preload now
targets Geist rather than downloading an unused Jakarta font. Jakarta remains a
fallback for older views and unavailable font assets.
The optional interaction script can fail without disabling the original tools.
Native widget pages are not opted into the workspace design. Reduced motion and
tutorial previews suppress the new selection/content effects.

No schema, account data, credentials, DNS, billing, API integrations, paid-plan
gates, consent-provider configuration or advertising activation changes.

## Verification

- Unit contracts for no requests/storage/event interception, detached-view
  cleanup, real ARIA state, reduced motion, tutorial guards and local font/license.
- Chrome and WebKit workspace smoke at desktop, tablet, 390px and 320px, including
  indicator geometry, both themes, reduced motion, tool actions and layout editing.
- Actual HTTP/SQL Classroom fixtures, Pomodoro cycles, public planner/ad fixtures,
  tutorial previews/replay/skip and slow-start geometry checks.
- Public post-deployment check in fresh anonymous browser contexts, without
  logging into a real user's account or writing production data.

Browser-engine checks are not a new physical iPhone/Android device certification.
