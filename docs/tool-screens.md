# Tool Screens

Main workspace tools use one opaque page surface, with the existing navigation
available beside it and a consistent Back command. They do not use a blurred
home screen as their background. The underlying home layout remains mounted so
its geometry, preferences and timer are not reset.

## Navigation

`scripts/tool-screens.js` owns the allowlisted `pantalla` query parameter. It
preserves the current path, invitation parameters and hash. Browser Back/Forward
resolve the intended tool without refetching the home document; reload reopens
the requested screen. Direct tool links have a local return path instead of sending a
new visitor back to WhatsApp or another external origin.

Native dialogs are shown non-modally for main tools, with region semantics.
Existing close controls and their listeners are reused, not cloned; their
original parent, type, contents and accessibility metadata are restored when
leaving. This also preserves the original fallback when the optional module or
style fails to load, during the tutorial, and in independent desktop widgets.

Existing module callbacks continue to own loading, saving, permissions and
cleanup. Page navigation never saves an unfinished task or stops the timer.
Mobile floating timer mode is explicitly released from the full-page surface.
Small destructive confirmations retain their native modal safety, without
background blur. Secondary editors use opaque full-window surfaces.

## Color

Blue identifies organization, teal identifies shared work, and amber identifies
study/progress. Neutral surfaces, unframed headings and soft neutral dividers keep
the shell coherent without rectangular header bands. The five existing user-selected note/course colors are unchanged;
semantic file and completion colors still describe actual content/state.

Home widgets use the existing tool-panel radius of 22px, a quiet neutral surface
and a thin border. Styling applies to the original `data-home-space` elements;
it does not add wrappers, change padding or change the placement/resize model.
Full-screen tool pages remain unframed, and headings do not regain color bands.

## Verification

`tests/tool-screens.test.js` covers the fixed route vocabulary, context-preserving
URLs, boundaries and presentation-only contract. `tests/tool-screens.smoke.cjs`
exercises desktop/mobile Chrome and WebKit: Back/Forward, reload, direct links,
draft/timer continuity, sidebar changes, Escape, touch inert restoration, bounds,
and absence of writes. It uses isolated local data, never production accounts.
