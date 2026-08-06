# Koba Validation Context Screen — Design

**Date:** 2026-08-05
**Status:** approved
**Scope:** replace the persistent source and environment control bars with a compact active-source summary and a dedicated `/context` configuration screen

## 1. Outcome

Koba validation routes will dedicate their first viewport to the component, comparison, or
scenario being validated. Source and environment configuration remain globally available,
but move to one organized screen opened by an explicit **Ambiente e origem** link with a
sliders icon.

The validation surface will show only the minimum provenance needed for confidence:

```text
[ LOCAL ] Origem ativa: Checkout local       [sliders] Ambiente e origem
```

When the active source needs attention, one short status and recovery link remain visible:

```text
[ LOCAL ] Origem ativa: Checkout local · build defasado
                                          Revisar origem
```

This is an information-architecture change. It does not remove source integrity,
environment controls, runtime selection, or recovery flows; it moves their detail to the
place where the user intends to configure them.

## 2. Goals

- make the validation target visually dominant on every Koba validation route;
- provide one predictable place to inspect or change global source and environment;
- keep the active source recognizable without exposing technical detail by default;
- preserve the current validation execution, mounted component, evidence, and scroll state
  while `/context` is open;
- preserve the Dev-prepared and QA-consumed operating model;
- keep source changes explicit because applying a source reloads Koba;
- keep environment changes immediate under the existing URL/state contract;
- meet keyboard, screen-reader, reflow, zoom, forced-colors, and target-size requirements;
- replace the current full-outside-scenarios and compact-dialog-inside-scenarios split with
  one consistent shell experience.

## 3. Non-goals

- Koba will not become an API catalogue, component documentation system, or Storybook
  replacement;
- no new Design System controls or component examples are introduced;
- code examples by programming language remain out of scope;
- no production deployment or production-environment preparation is included;
- the environment state schema, profile contract, source transaction protocol, runtime
  adapters, and evidence model do not change;
- runtime selection local to a scenario does not move into the global context screen;
- this work does not redesign the validation canvas itself.

## 4. Evidence and current problem

The current shell places two control-heavy regions before the validation target:

1. a source bar with active identity, branch/commit state, candidate selection, apply, and
   details;
2. an environment bar with brand, locale, viewport, theme, grid, and runtime toggles.

Together they consume approximately 220 px on the captured desktop state and substantially
more after mobile reflow. Their controls have equal visual priority even though users spend
most of their time validating rather than changing global context. Scenario routes already
use a different compact presenter and dialog, so the same global concept currently has two
interaction models.

The new design treats the validation surface as the primary workspace and global context as
a secondary, explicit destination.

## 5. Alternatives considered

### A. Dedicated `/context` route with a retained validation outlet — selected

The explicit route gives the settings a stable URL, page title, heading hierarchy, native
link semantics, browser navigation, responsive page layout, and enough space for source
diagnostics. A retained validation outlet keeps the previous validation screen mounted but
hidden and inert while the context page is visible.

### B. Modal or full-screen dialog — rejected

A dialog can preserve state easily, but overloads a transient surface with page-sized
content, weakens browser history, and recreates the scenario-only interaction the change is
intended to replace.

### C. Drawer — rejected

A drawer preserves visual proximity but offers insufficient width for source identity,
package integrity, and responsive form groups. It also creates difficult focus, overflow,
and 400% zoom behavior.

### D. Collapsible controls in the existing bars — rejected

Collapsing the existing bars would preserve two competing structures and would not create a
clear configuration destination.

## 6. Information architecture

### Validation routes

Every visible validation route receives one compact shell summary after the global header:

- source kind badge: `LOCAL` or `PUBLICADO`;
- visible text `Origem ativa:` followed by the source display name;
- an explicit sliders/tune icon and visible link label `Ambiente e origem`;
- one short exceptional status when the source is loading, stale, dirty, or failed;
- `Revisar origem` when a source state needs an action.

The summary does **not** show brand, locale, viewport, theme, grid, runtime selection,
fingerprint, branch, commit, package versions, or integrity detail. Those belong to the
configuration page. Dirty provenance may be stated compactly as `alterações locais`; it is
not presented as a failure.

Recommended source copies:

- `Local · Checkout local`;
- `Local · Checkout local · alterações locais`;
- `Local · Checkout local · build defasado`;
- `Publicado · Alpha integrada`;
- `Identificando origem…` while loading.

### `/context`

The dedicated screen contains:

```text
← Voltar para a validação

Configurações de validação
Defina a origem do Design System e o ambiente usado pelo Koba.

┌ Origem do Design System ───────┐  ┌ Ambiente do componente ─────┐
│ origem ativa e integridade     │  │ marca                       │
│ branch, commit e estado        │  │ idioma                      │
│ selecionar outra origem        │  │ viewport                    │
│ Aplicar origem e recarregar    │  │ tema e grid                 │
│ ▸ Detalhes de pacotes          │  │ mudanças imediatas          │
└────────────────────────────────┘  └─────────────────────────────┘

┌ Runtimes da comparação ─────────────────────────────────────────┐
│ Web Component   React   Angular                                 │
└─────────────────────────────────────────────────────────────────┘
```

Above approximately 1100 px, source and environment use two balanced columns. Below that
width they stack in DOM order. Runtime configuration follows as a full-width section. At
320 px and 400% zoom, all controls occupy available width without horizontal page scroll.

The source section appears first because it determines which artifact is being validated.
Package and fingerprint diagnostics use native `details`/`summary` and remain collapsed by
default. Long fingerprints wrap with `overflow-wrap: anywhere` and remain selectable.

On scenario routes, runtime is selected locally for the scenario. The runtime section then
explains that behavior and does not duplicate the scenario selector. On routes that use the
global comparison-runtime state, the existing WC, React, and Angular choices remain here.

## 7. Interaction model

### Entering the screen

`Ambiente e origem` is a real same-origin link to `/context`. Its icon is decorative
(`aria-hidden="true"`, `focusable="false"`) and the visible label is part of its accessible
name. The target is at least 48 × 48 CSS px and has a visible keyboard focus indicator.

Before navigating, the shell stores a sanitized return URL containing the current path,
query, and hash. The route uses the browser history normally; the user can return using the
page link or browser Back.

On entry:

- document title becomes `Configurações de validação · Koba`;
- the navigation link receives `aria-current="page"`;
- focus moves to the page `h1` without scrolling unexpectedly;
- the previous validation outlet becomes `hidden`, `inert`, and unavailable to assistive
  technology, but is not unmounted;
- opening the page does not inspect the source again, commit environment state, reset a
  scenario, reload an iframe, or clear evidence.

### Returning

`Voltar para a validação` is a real link whose `href` is the sanitized stored return URL,
falling back to `/`. It is not a history-only button. Returning removes the context page,
reactivates the retained outlet, and restores focus to the connected `Ambiente e origem`
link that opened it. If that link no longer exists, focus follows the shell's existing route
heading fallback.

A direct visit to `/context` uses `/` as its retained validation route and return target.
Cross-origin, malformed, recursive `/context`, or otherwise unsupported return URLs are
discarded.

### Source changes

In Dev mode, selecting a candidate creates a pending selection but does not immediately
reload. The primary action remains `Aplicar origem e recarregar Koba`. Busy, success,
failure, rollback, retry, stale-build, and local-change behavior continue through the
existing source controller.

In QA/read-only builds, candidate and apply controls are absent rather than disabled. Active
identity, provenance, package integrity, and recovery information remain readable.

### Environment changes

Brand, locale, viewport, theme, grid, and global comparison runtimes continue to commit
immediately through the existing environment port and URL reconciliation. The page does not
add an `Aplicar ambiente` action. When the retained validation uses a fixed viewport, its
hidden iframe remains connected and the environment snapshot is delivered on return, when
the frame once again has layout dimensions it can acknowledge reliably.

## 8. Retained-route architecture

The browser must display `/context` while Single-SPA continues to regard the previous
validation route as active. Otherwise the existing application, DOM, iframe, event stream,
and evidence would unmount.

### Effective location

After `constructRoutes()`, the shell decorates the layout route predicates once. For a real
location other than `/context`, predicates receive the real `Location`. For `/context`,
predicates receive an immutable, same-origin synthetic location built from the sanitized
stored return URL. The same decorated route objects are used by `constructApplications()`
and `constructLayoutEngine()`, so application activity and layout DOM resolve from one
effective location.

Conceptually:

```ts
function effectiveLocation(actual: Location, returnUrl: URL): LocationLike {
  return actual.pathname === '/context' ? toLocationLike(returnUrl) : actual;
}
```

The context page itself is intentionally **not** a Single-SPA layout route. A shell-owned
`ContextRouteController` renders it in a sibling outlet and controls visibility of the
retained validation outlet.

### DOM ownership

The shell owns two sibling regions:

```html
<main id="koba-main-content">…retained Single-SPA layout…</main>
<main id="koba-context-main" hidden>…shell context page…</main>
```

Exactly one `main` is exposed at a time. When context is active, the validation `main` is
`hidden` and `inert`; when validation is active, the context `main` is removed or hidden and
inert. Hiding does not destroy the validation subtree.

### History state

The stored contract is versioned and shell-owned:

```ts
interface KobaContextHistoryState {
  readonly kobaContext: {
    readonly version: 1;
    readonly returnUrl: string;
    readonly openerId?: string;
  };
}
```

It is merged with existing `history.state` rather than replacing unrelated fields. A
session-scoped fallback may preserve the last valid return URL across a hard refresh on
`/context`, but history state remains authoritative. The current environment query is kept
inside `returnUrl`; the context URL itself stays stable and does not leak component-local
scenario state.

### Proof checkpoint

Because effective-location routing touches shell lifecycle, implementation begins with a
focused prototype test proving:

1. an app active on `/scenarios/:key` remains mounted after navigation to `/context`;
2. its DOM identity, input value, scroll position, and event evidence remain unchanged;
3. browser Back and the page return link reactivate the same outlet;
4. direct `/context` navigation retains `/` without a redirect loop;
5. dispose removes listeners and restores neither stale focus nor stale route state.

If the installed Single-SPA layout version cannot share decorated predicates between its
application and layout engines, implementation must stop and revise this spec rather than
silently accepting unmounting.

## 9. Components and ownership

### `ContextRouteController`

Owns `/context` detection, return URL validation, effective-location projection, history
state, two-outlet visibility, document title, navigation state, and entry/exit focus. It
does not own source or environment data.

### `ValidationContextSummaryPresenter`

Renders the compact source summary and exceptional status on visible validation routes. It
subscribes to the existing immutable source UI snapshot and announcement broker. It has no
form controls, source-selection state, or environment state rendering.

### `ValidationContextPagePresenter`

Renders the three page sections from the existing `DsSourceController` and
`EnvironmentPresenterPort`. It delegates all mutations to those owners and does not create
a second source inspect, source transaction, or environment URL writer.

### `ValidationContextCoordinator`

The coordinator continues to own one durable source controller, one environment port, and
one announcement broker at shell level. Its old `full | compact` presenter mode is removed.
It keeps the summary presenter mounted for the retained validation outlet and mounts the
page presenter only while `/context` is visible.

Source and environment state therefore survive navigation without DOM scraping, duplicated
stores, or route-local reinitialization.

### Announcements

The announcement broker surface model changes from `strip | dialog` to `summary | page`.
Each surface has stable polite and assertive live regions, but only the visible surface may
receive a write. Initial subscription, page open, page close, and presentation transfer do
not replay historical announcements. Source failure is assertive; progress, success, and
environment confirmation are polite and delivered once.

Persistent visible error text is not itself an additional live region. Recovery actions are
associated with the message using ordinary structure or `aria-describedby`.

## 10. State presentation

| State | Validation summary | Context page |
| --- | --- | --- |
| loading | `Identificando origem…`, `aria-busy="true"` | skeleton-free text state; controls unavailable until snapshot |
| healthy local | `LOCAL · Checkout local` | active identity and Dev controls |
| dirty local | `LOCAL · Checkout local · alterações locais` | provenance detail, not an error |
| published | `PUBLICADO · Alpha integrada` | read-only active identity or Dev candidates per build mode |
| stale build | short `build defasado` + `Revisar origem` | explanation and applicable recovery |
| pending candidate | active source remains visible | selected candidate and explicit apply action |
| applying/reloading | short progress state | busy action and stable form state |
| retryable failure | short failure + `Revisar origem` | alert plus `Tentar novamente` where permitted |
| non-retryable failure | short failure + `Revisar origem` | alert and diagnostic detail without false action |
| QA/read-only | same active summary | no source mutation controls |

Environment availability and invalid runtime combinations retain their existing messages
inside the page. Critical source failure or stale state remains briefly visible in the
summary so moving controls does not hide an operational blocker.

## 11. Accessibility and responsive behavior

- one visible `main`, one page `h1`, and section `h2` headings;
- native `label` associations for individual controls and `fieldset`/`legend` for grouped
  toggles;
- active source facts use `dl`, while expandable diagnostics use native
  `details`/`summary`;
- visible link text and accessible name both contain `Ambiente e origem`;
- icon meaning is not conveyed by color, tooltip, or icon shape alone;
- all actionable targets are at least 48 × 48 CSS px;
- DOM order is source, environment, then runtimes at every viewport;
- layout reflows without two-dimensional scrolling at 320 CSS px and 400% zoom;
- keyboard focus remains visible in default and forced-colors modes;
- no transition is required; any decorative motion honors `prefers-reduced-motion`;
- loading, success, and failure announcements occur exactly once and never in two live
  regions;
- hidden retained content is both `hidden` and `inert`, so it cannot be tabbed to or reached
  by assistive technology;
- environment state is not encoded only by icons or color;
- the page remains usable with long locale labels, a 120-character source label, and long
  fingerprints.

## 12. Migration and compatibility

1. Prove effective-location and retained-outlet behavior with focused tests.
2. Add the shell context route controller and sibling context outlet without changing the
   existing presenter UI.
3. Build the page presenter on existing source/environment ports.
4. Replace full source/environment bars and the scenario compact dialog with the summary
   presenter.
5. Remove obsolete `full | compact` mode and dialog-only CSS/tests after equivalent route
   coverage is green.
6. Update shell navigation titles, active-link synchronization, and focus management.
7. Update the user guide and Obsidian delivery note.

Existing validation URLs, environment query parameters, scenario runtime behavior, source
reload markers, package integrity, evidence capture, and embedded Koba behavior remain
compatible. Embedded child documents continue to omit the global shell/context UI because
their parent owns it.

## 13. Verification

### Unit and integration

- return URL sanitization, history merge, direct `/context`, recursive URL rejection;
- effective-location predicates for `/`, WC, React, Angular, compare, scenarios, and
  inventory;
- retained DOM identity and no source/environment reinitialization;
- summary copies and actions for all source states;
- page form rendering and mutations in Dev and QA/read-only modes;
- scenario runtime explanation versus global runtime controls;
- announcement surface transfer and exactly-once delivery;
- dispose during inspect/apply/navigation and zero late listeners/emissions;
- shell title, `aria-current`, heading focus, and focus restoration.

### Browser and accessibility

- enter, return link, Back, Forward, refresh, and direct `/context`;
- retained scenario execution, component input, iframe, event stream, evidence, scroll, and
  selected runtime;
- environment updates followed by return to the same validation URL;
- source apply/reload and retry paths;
- QA/read-only absence of mutation controls;
- keyboard order, Escape independence, focus restoration, and no hidden focus targets;
- Axe on validation summary and `/context` in healthy, loading, stale, failure, and
  read-only states;
- viewport checks at 320, 390, 768, 1024, 1100, and 1440 px;
- 200%/400% zoom, text spacing, forced colors, reduced motion, and horizontal overflow;
- visual snapshots for desktop and mobile with long labels and expanded diagnostics.

### Regression gates

- root-config unit suite;
- accessibility suite;
- build;
- existing source, environment, viewport, comparison, scenario, and navigation E2E suites;
- independent layout, accessibility, and agnostic code reviews with no unresolved P0, P1,
  or P2 findings.

## 14. Documentation

`docs/how-to-use.md` will document:

- what the compact origin summary means;
- how to open and navigate `/context`;
- which settings apply immediately and which reload Koba;
- Dev versus QA/read-only behavior;
- scenario-local versus global runtime selection;
- loading, stale, dirty, failure, retry, and package-detail states;
- how Back/Forward and return navigation preserve the validation in progress;
- accessibility and keyboard behavior;
- troubleshooting for direct `/context` access and invalid return URLs.

The completed task will also update the Koba project note in Obsidian with the delivered
behavior, verification evidence, known limitations, branch, and commit. No production
environment will be started or published as part of this work.

## 15. Acceptance criteria

- no validation route displays the old full source and environment control bars;
- every validation route displays only the brief active-source summary and the explicit
  `Ambiente e origem` link;
- the link opens a stable `/context` page with organized source, environment, and runtime
  sections;
- the prior validation application and evidence remain mounted while `/context` is open;
- returning restores the same validation state and appropriate focus;
- environment changes remain immediate; source changes remain explicit and reload-aware;
- source mutation controls are absent in QA/read-only builds;
- scenario runtime is not duplicated as a global control;
- critical loading, stale, and error status remains perceivable outside the page;
- responsive, keyboard, focus, live-region, forced-colors, and Axe gates pass;
- `docs/how-to-use.md` and the Obsidian Koba note reflect the final behavior;
- no production deployment occurs and no Storybook responsibility moves into Koba.
