# Reference Component States

## Evidence

The 7 December recording and a read-only comparison of visible miFACU controls
show a broader visual system than a flat neutral canvas: colored status surfaces,
inset highlights, restrained colored elevation, 150ms control feedback and 250ms
ease-out hover movement. Measured examples: 14px/900 primary buttons, 17px/700
editor inputs with 18px corners, Gabarito display text and system-font dense UI.

No private application source or third-party branding is imported. Reference
forms were opened and cancelled without saving. The user's original tab was not
modified. Decorative background glows and constant attention-seeking animations
are not reproduced; meaningful color and interaction feedback carry the design.

## Coverage

| Component family | Rest / selected state | Interaction states |
| --- | --- | --- |
| Main commands | High-contrast pill, inset edge, soft elevation | Lift, press, focus, disabled |
| Secondary commands | Recessed neutral surface, strong type | Surface/edge feedback, lift, press |
| Icon tools | Circular recessed controls, fixed hit areas | Color, scale, keyboard focus |
| Tabs / modes | Existing shared active indicator, inset group | Sliding selection, bold labels |
| Data fields | 17px/700 desktop, 16px touch, 18px corners | Focus ring, real invalid state |
| Switches | Same 42x26 track and 18px thumb | Checked color, translated thumb, focus |
| Notes / dates | Actual selected color, tinted raised surfaces | Border/elevation feedback |
| Completed neutral items | Green status fill, dark readable ink | Existing checkbox and completion behavior |
| Catedras | Actual course palette and selected outline | Color elevation, fixed geometry |
| Drive | MIME-derived semantic file colors | Elevation and icon feedback; no permission changes |
| Friends | Existing avatar identity colors | Row and command feedback |
| Draft summary | Chosen note color, high-contrast real title/date | Follows the draft without saving it |
| Pomodoro | Real running/break state colors | Existing timer controls and cycles |
| Dialogs | Shared inset edge and elevation | Existing native focus/dismissal/scroll behavior |

All changes stay in the presentation layer. No request, polling, synchronization,
Auth, schema, permission, advertising or billing behavior is added. MIME labels
are derived from metadata already downloaded; drafts and files are not changed.
Reduced-motion and tutorial guards remain in place. Hover-only effects are
limited to fine pointers; touch uses the same real selected/pressed states.

Component rules explicitly require the existing workspace frame. This both
preserves independent native widget layouts and gives the actual component
states priority over older light/compact view styles, without global important
background overrides. Week/month date markers retain their original visibility.
