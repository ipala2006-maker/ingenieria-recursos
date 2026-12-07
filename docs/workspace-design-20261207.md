# Workspace Design: 7 December 2026

Visual reference inspected with the user's permission: miFACU's existing Home,
navigation and Materias views. Adopt its compact grouped navigation, neutral dark
surfaces, clear active state and short motion. Keep Estudiemos' identity, existing
Plus Jakarta Sans font, actual tools and release gates. No third-party branding,
mascot, private account content or application source was imported.

## Implementation

- `theme-init.js` loads one same-origin stylesheet and a small navigation script.
  Initial sidebar/caption geometry is established before Home's initial layout.
  If either asset fails, the existing navigation remains usable. Mounting waits
  for its stylesheet, and controls arriving in a different order are regrouped.
- `workspace-chrome.js` groups the **existing** tool buttons. Their listeners,
  IDs/data attributes, account session and modal implementations remain intact.
- Desktop: labelled navigation with an optional collapsed rail. Its presentation
  preference is local and separate from the user's synchronized data and layout.
- Touch: explicit menu button, a single vertically scrolling tool list, fixed
  account access, backdrop dismissal, Escape/keyboard focus, inert background and
  scroll containment. No hover is required.
- The tutorial exposes navigation targets before placing its spotlight; it does
  not persist a different menu preference or change tool/account data.
- Pomodoro/progress popovers clamp to the viewport and support the side rail.
  Timer logic, automatic cycles, native popouts and alarms are not changed.
- Native Windows widget pages keep their independent layout. The PWA's window
  controls overlay retains its caption area; this is tested as a browser fixture.
- The public planner/report palette matches the workspace. Their anonymous use,
  calendar export, static public content and AdSense review gates are preserved.

## Boundaries

No schema, data migration, permissions, authentication, DNS, billing, advertising
activation, CMP provider configuration or external API integration changes.
No framework or dependency added. New calculations/navigation do not send API
requests or introduce polling. Additional icons are MIT-licensed Lucide assets,
covered by `assets/icons/LUCIDE-LICENSE`.

## Verification

Run `node tests/workspace-chrome.smoke.cjs --built` after building the static
package. Repeat with `TEST_WEBKIT=1` and the local WebKit browser installation.
The smoke uses anonymous loopback fixtures, never a production user's account.
It covers 1440, 1024, 768, 390 and 320px, light/dark, reduced motion, navigation,
touch/keyboard, saved pin state, tool bounds, notes, timers, calendar, classroom
and friend dialogs, customization, account, Drive and public information.

Also run the tutorial, public product/ad, classroom and Pomodoro cycle suites,
the existing unit suite, CSP/security checks and Cloudflare dry-run compilation.
Browser-engine verification is not a new physical iPhone/Android device test.

For a local visual preview only, run
`node tests/helpers/workspace-preview.cjs --built` and open
`http://127.0.0.1:8192/`. Account APIs are disabled in this preview; it is not a
replacement for authenticated production use.
