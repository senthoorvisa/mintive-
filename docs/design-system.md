# Design system

Tracefold uses a sky-blue surround, ink-colored navigation, and rounded neutral work surfaces. The layered blue request funnel shows four successive stages of a synthetic request cohort.

## Materials and hierarchy

Use charcoal for the public masthead and primary actions, blue for activity and focus, and mint for selection in the Platform menu. Follow the system light/dark preference by default. Persist an explicit appearance choice locally. Use locally bundled Geist with system monospace for diagram labels. Headings use tight tracking, prose has a comfortable measure, and labels use clear verbs.

Use thin borders, an internal top highlight and a restrained backdrop blur on navigation and floating panels. Keep content cards and future data tables opaque. Future findings require a text label and icon alongside their severity color. Reserve red for critical states and avoid green indicators that imply live security coverage.

## Layout and behavior

The public shell uses a compact header, two-column workspace preview and responsive module directory. The Platform menu groups products and team shortcuts in three columns. The application overview arranges modules in four workflow columns with a search field. The application uses persistent desktop navigation, a mobile drawer, section-level links and route-specific content. At narrow widths, stack columns and retain real touch targets.

Controls transition over 180 ms. Panels use 300 ms opacity and transform transitions. Cards and section headings fade upward once as they enter the viewport. Content is visible before JavaScript runs. Respect reduced motion in CSS and Motion configuration. All labels and diagram meaning remain available at rest.

## Accessibility

Use landmarks, a skip link, a single page heading, visible keyboard focus, descriptive link names and current-page semantics. Modal navigation traps focus, closes on Escape and returns focus to its trigger. Include a text alternative for the request funnel. Keep layout and navigation usable at 320 CSS pixels.
