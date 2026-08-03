# Koba Friendly Validation Layout — Design

**Date:** 2026-08-02  
**Status:** approved  
**Scope:** simplify the Koba validation experience, starting with `/scenarios/:key`, without removing Dev/QA evidence or competing with Storybook

## 1. Outcome

The scenario route will become a target-first validation bench. The component under test,
its runtime, and its operational state must dominate the first viewport. Origin,
environment, metadata, and event evidence remain available, but their visual priority is
proportional to how often they change the Dev or QA decision.

The change is an information-architecture correction, not a cosmetic reskin. Today the
scenario mount starts at approximately 907 px in a 1440 × 900 viewport and at 1,498 px in
a 320 px viewport. No part of the component is initially visible at any measured width.

The selected layout must:

- expose the validation target and canvas in the first fold;
- let QA identify target, source, environment, runtime, and execution state within five
  seconds;
- keep failures and recovery actions visible without opening disclosures;
- preserve every existing URL, runtime, focus, iframe, settlement, and event contract;
- keep Storybook as the canonical API, variants, and component-documentation tool.

## 2. Evidence and constraints

The current scenario detail stacks the following before the component:

1. 64 px global header;
2. DS source bar, measuring about 130 px on desktop and 343 px at 320 px;
3. environment bar, measuring about 103 px on desktop and 85 px on mobile;
4. scenario heading and description;
5. six equally prominent metadata facts;
6. runtime selector and long help text;
7. canvas heading before the real mount.

Runtime is repeated in metadata, the selector, the canvas heading, adapter content, and
status. Readiness is repeated in metadata, border color, and status. The problem therefore
comes primarily from hierarchy and duplication rather than font size or spacing alone.

The layout must continue to support:

- the Dev-prepared and QA-consumed operating model;
- mutable source selection in Dev and read-only source evidence in QA/build;
- fixed and fluid viewports;
- WC, React, and Angular runtimes;
- locale, theme, brand, grid, and viewport environment changes;
- ready, running, blocked, error, unknown, and manifest-unavailable states;
- keyboard navigation, 200% zoom, 320 px reflow, forced colors, and reduced motion.

## 3. Alternatives considered

### A. Target-first bench with progressive disclosure — selected

Consolidate source and environment into one compact global context strip, then place
runtime and execution state in one local execution row. Keep the canvas dominant. Move
technical metadata and detailed evidence into native disclosures, while automatically
promoting actionable failures.

This gives the largest reduction in cognitive load while preserving a linear DOM, native
controls, stable focus, and straightforward mobile reflow.

### B. Canvas with a desktop side rail — rejected

A side rail would save vertical space on large screens, but would introduce a second
reading axis, require a different mobile composition, complicate 200% zoom, and increase
the risk that visual and DOM order diverge.

### C. Essential and diagnostic modes — rejected

A view-mode switch would reduce visible information, but would add another state for the
user to learn and could hide evidence when a link is shared between Dev and QA.

Purely cosmetic changes to radius, shadows, type, or spacing are explicitly insufficient:
they would repaint the density without reducing decisions or duplication.

## 4. Information hierarchy

### Persistent essentials

- back navigation, one `h1`, and a short scenario purpose;
- native runtime selector;
- one persistent execution state, using `Pronto para validar` rather than implying a QA
  verdict;
- one compact context group containing the environment summary and source identity, health,
  dirty provenance, stale-build state, and abbreviated fingerprint;
- one `Configurar contexto` button for both environment and source details;
- canvas and its accessible heading;
- blocked/error diagnostics and retry action;
- Event Inspector summary with event count;
- fixed-viewport focus action and named iframe when applicable.

### One-interaction context

- complete environment controls inside the context dialog;
- Dev-only source selection and reload action inside the same dialog;
- full, selectable source fingerprint and package integrity details;
- schema version, artifact identity, component count, and instance count;
- Event Inspector stream and structured details;
- long runtime and viewport instructions.

### Documentation-only material

Architecture explanations, package names, wrapper differences, authoring guidance, and
extended troubleshooting remain in `docs/how-to-use.md`. They do not occupy the scenario
first fold.

### Removed duplication

- `Runtime` and `Estado` leave the metadata definition list because the selector and status
  already own those facts;
- the scenario eyebrow is removed from the detail route;
- the canvas heading becomes the neutral `Área de validação`, avoiding another visible
  repetition of the runtime;
- the fixed-viewport child continues to hide context already owned by its parent.

## 5. Visual design

The interface is a professional test bench rather than a dashboard, component gallery, or
Storybook substitute.

```text
[ Global navigation ]
[ GOL · pt-BR · Claro · Janela atual · LOCAL · build atualizado ]
[ Configurar contexto ]

← Cenários                              Ação em card
Valida conteúdo, ações e eventos.

[ Web Component ▾ ] [ ● Pronto para validar ]

┌ Área de validação ─────────────────────────────────┐
│                                                   │
│              component under test                 │
│                                                   │
└───────────────────────────────────────────────────┘

[ Eventos · 0 ]                         [ Detalhes técnicos ]
```

On desktop, the global context strip and local execution row may each occupy one row when
their content fits. On mobile and at 200% zoom, each breaks independently by priority
without truncating accessible labels or compressing the runtime selector and state.

Visual rules:

- the canvas is the only dominant surface;
- the page dot grid is restricted to validation stages/canvases;
- purple identifies interaction and selection;
- runtime colors are small identifiers, not competing panels;
- repeated gradients, shadows, pills, borders, and decorative dots are reduced;
- separation primarily uses spacing and alignment;
- programmatically focused headings keep a visible focus indicator without resembling a
  permanently selected text field;
- runtime, context, source apply, close, retry, and other primary targets remain at least
  48 px high.

## 6. Components and ownership

### DS source controller

The current source snapshot is private to `mountDsSourceBar()`. Implementation must first
extract that closure into one UI controller; DOM scraping or a second source state are not
allowed. The controller owns inspection, selected candidate, activation, retry, progress,
reload marker, and the current immutable `DsSourceSnapshot`. Its presentation contract is:

```ts
interface DsSourceUiSnapshot {
  readonly source: DsSourceSnapshot;
  readonly selectedCandidateId: string;
  readonly busy: boolean;
  readonly canApply: boolean;
  readonly retryCandidateId?: string;
  readonly canRetry: boolean;
  readonly announcement?: ContextAnnouncement;
}

interface DsSourceController {
  getSnapshot(): DsSourceUiSnapshot;
  subscribe(listener: (snapshot: DsSourceUiSnapshot) => void): () => void;
  selectCandidate(candidateId: string): void;
  applySelection(): Promise<void>;
  retry(): Promise<void>;
  dispose(): void;
}

declare function createDsSourceController(): Promise<DsSourceController>;
```

The existing full source bar and the new compact context consume the same controller. Only
the controller calls the source client or writes the reload marker. This refactor changes a
UI/controller boundary, not the source domain protocol. The asynchronous factory resolves
after the initial inspect or fallback snapshot is available. `subscribe()` immediately
delivers that current snapshot, then every later immutable snapshot, so route presentation
changes cannot flash an empty or stale source state. `selectCandidate()` publishes a new UI
snapshot even before the source snapshot revision changes. `canApply` and `canRetry` are
derived only by the controller, so full and compact presenters cannot disagree about an
allowed action.

### Environment presentation port

The combined presenter must not duplicate the environment closure either. The existing
environment controller exposes one hostable presentation port:

```ts
interface EnvironmentUiSnapshot {
  readonly state: EnvironmentState;
  readonly availability: EnvironmentAvailability;
  readonly scenarioMode: boolean;
  readonly announcement?: ContextAnnouncement;
}

interface EnvironmentPresenterPort {
  getSnapshot(): EnvironmentUiSnapshot;
  subscribe(listener: (snapshot: EnvironmentUiSnapshot) => void): () => void;
  commit(next: EnvironmentState, announcement: string): void;
}
```

Subscription immediately emits the current immutable snapshot and later state,
availability, or scenario-mode changes. The port remains the only path to environment URL
commit and reconciliation.

### Context announcement broker

Source and environment snapshots may carry one correlated edge event:

```ts
interface ContextAnnouncement {
  readonly eventId: string;
  readonly correlationId: string;
  readonly producer: 'source' | 'environment';
  readonly sequence: number;
  readonly kind: 'progress' | 'success' | 'failure' | 'confirmation';
  readonly priority: 'polite' | 'assertive';
  readonly message: string;
}

interface ContextAnnouncementBroker {
  publish(event: ContextAnnouncement): void;
  setActiveSurface(surface: 'strip' | 'dialog'): void;
  dispose(): void;
}
```

A presentation-level broker deduplicates by `eventId`; each producer supplies a strictly
monotonic `sequence`. `correlationId` groups phases of one source operation or one
environment commit, while unrelated producer events never share a correlation. The broker
assigns receive order across producers and serializes polite messages. Pending progress may
be coalesced only by a newer sequence from the same producer and correlation. Terminal
success or failure removes pending progress from that same correlation and is delivered
exactly once; it never removes an event from another producer. A failure is assertive,
success/confirmation is polite, and neither is repeated in both channels. Initial snapshot
delivery contains no announcement edge, so mounting or changing presenters cannot replay
old text.

The strip and dialog each own stable, empty polite and assertive nodes. Only the currently
active surface receives writes. Opening or closing suspends broker writes, clears the
outgoing nodes, changes modal state, switches ownership, and publishes only newly queued
events on the next animation frame. Nodes are never moved and existing text is never
replayed. The strip nodes are inactive behind the modal; dialog nodes are cleared before it
closes. This transaction is covered by automated event-order tests and the manual
VoiceOver spot-check.

The existing `announceEnvironmentStatus` path publishes to this broker only after the same
settlement/ACK boundary used today. A consumed source return marker becomes one new,
revisioned source event after bootstrap and is removed before publication, so reload
confirmation is announced once and cannot replay during a presenter or dialog transition.

### Compact validation context and dialog

On scenario routes, the full source and environment bars are replaced by one compact
context strip before `main`. It presents three testable groups:

1. execution in the scenario shell: runtime selector plus execution state;
2. environment summary: brand, locale, theme, viewport, and grid when active;
3. source summary: kind, label, health, dirty provenance, stale-build state, and
   abbreviated fingerprint.

Environment and source share one `Configurar contexto` button. It opens one native modal
`dialog` using `showModal()`, labelled by an `h2`. The heading has `tabindex="-1"` and
receives initial focus. Escape dispatches `cancel`, which closes the dialog; the explicit
close button does the same; modal behavior makes the background inert; and `close` restores
focus to the opener. Snapshot refreshes update content in place and do not replace the
dialog, opener, or current open state.

The environment section applies the existing in-place changes. The source section displays
the full fingerprint as selectable text without relying on hover or a tooltip. In Dev it
also contains the candidate selector and the explicit `Aplicar origem e recarregar Koba`
action. In QA/build it is read-only. Package integrity may use a nested native `details`
whose summary states its purpose and failure count.

Source selection remains isolated because applying a source reloads Koba. Environment
changes to brand, locale, theme, grid, or one fixed preset to another preserve the current
scenario host. A `fluid ↔ fixed` transition intentionally changes browsing context and may
replace the host while preserving the canonical route, settlement, and focus contracts.

Source presentation uses the following normative classification:

| Source state | Persistent presentation | Recovery |
| --- | --- | --- |
| `ready`, published or clean local, fresh build | healthy compact summary | none |
| `ready`, dirty local, fresh build | compact provenance text `alterações locais`; still inside the 96 px budget | none |
| `buildFresh: false` | promoted warning outside the closed dialog | Dev rebuild guidance; QA asks the preparing Dev |
| busy phase | compact progress and the single live status | no competing action |
| `failed`, `fatal`, or `lastFailure` | promoted alert outside the closed dialog | retry only when Dev, retryable, and a retry candidate exists; otherwise explicit next step |
| fallback/unavailable identity | promoted unavailable alert and `Fingerprint indisponível` | verify the Koba supervisor or preparation |

When fields overlap, presenters use one shared precedence derived by the controller:
`lastFailure/fatal/failed > busy > stale build > dirty provenance > healthy`. Full and
compact presentations consume this derived classification; they do not reimplement it.

Busy source/context groups set `aria-busy="true"` and disable unavailable actions with
their native `disabled` attribute. Progress and successful changes publish only through the
broker's polite `role="status"` node. A newly actionable failure publishes only through the
assertive `role="alert"` node; its persistent visible alert and retry/next-step container has
no live-region role and remains after the one announcement. Dirty provenance and
stale-build warnings use visible text and an icon, never color alone; dynamically introduced
stale state is polite and describes the next step. The promoted message is associated with
its recovery control using `aria-describedby`.

Dirty provenance never grants a height-budget exception. Source labels may be visually
ellipsized in the strip only when the visible fragment is `aria-hidden` and an adjacent
screen-reader-only span contains the full value; the dialog also shows the full value as
selectable text. The same rule applies to an abbreviated fingerprint. The
96 px budget is measured at 100% zoom; 200% zoom may reflow vertically but must not clip,
truncate accessible content, or create document-level horizontal overflow.

### Technical details disclosure

A native `details` element owns the remaining scenario metadata. Its summary exposes only
the useful counts, for example `Detalhes técnicos · 3 componentes · 4 instâncias`. The
internal `dl` retains the semantic name/value relationships.

### Canvas and execution state

The canvas remains a named section with `aria-busy`. The execution state remains a single
polite, atomic live region outside every closed disclosure. Ready copy is `Pronto para
validar` or `Execução pronta`, never `Aprovado`, `Passou`, or another QA verdict. Ready
state is visually compact. Blocked and error states display diagnostics and recovery inline
without user action.

### Event evidence

The Event Inspector remains a native disclosure immediately after the canvas. Its summary
shows the current count without turning the count into a live region. Incoming events are
stored while closed and revealed in order when opened.

## 7. Data flow and interaction contracts

No domain or protocol contract changes are required.

1. Source, environment, route, and scenario controllers each produce their immutable
   snapshots.
2. Compact presenters render those snapshots without duplicating their mutation logic.
3. Runtime and environment changes continue updating canonical URL state before focusless
   execution snapshots.
4. Source application continues through its explicit reload boundary.
5. Scenario settlement continues owning ready/error correlation and focus decisions.
6. Event evidence continues using the current correlated scenario event ledger.

Opening and closing the context dialog restores focus to the opener. A runtime change
preserves focus on the native selector. In DOM and visual order, `Configurar contexto`
belongs to the compact global strip before `main`; after `h1`, the runtime selector is the
only shell Tab stop before the first component control. Execution state and context
summaries are not focusable. Fixed viewports preserve the existing parent/child ownership:
the parent summarizes context, the child owns scenario readiness, and only one document
announces a given execution state.

Interaction-count criteria count intentional activations or committed value changes, not
Tab or arrow-key navigation. Opening the context makes every context control reachable in
one activation. An environment change completes in at most two actions (open, change).
A safe source change completes in three actions (open, select, apply); the third action is
required to preserve the explicit reload boundary.

## 8. Error and exceptional states

- dirty local source remains compact provenance; stale build, failed/fatal phase,
  `lastFailure`, and fallback unavailability are promoted according to the normative source
  table, with only actionable Dev retry rendered as an action;
- blocked runtime and execution error automatically expose diagnostics and recovery;
- ready warnings show an explicit warning count and remain reachable in one interaction;
- unknown scenario and unavailable manifest preserve their dedicated headings, status,
  canvas, and navigation;
- a fixed-viewport timeout keeps its preset, named iframe, focus action, and one parent
  announcement;
- no live region is placed under `details`, `hidden`, `inert`, or `aria-hidden` content.

## 9. Responsive and accessibility requirements

- visual order and DOM reading order remain identical;
- the shell has no document overflow at 320, 390, 768, 1,023, 1,024, or 1,440 px;
- only the fixed-viewport scroller may intentionally scroll on both axes;
- all controls work by keyboard without a custom toolbar model;
- native `select` and `details` behavior is required; the context surface is a modal native
  `dialog` with the focus contract defined in section 6;
- skip link, heading hierarchy, focus restoration, and visible focus are preserved;
- text, non-text controls, state colors, and focus indicators pass normal and forced-color
  contrast expectations;
- reduced motion removes non-essential transitions;
- the layout survives 200% zoom and WCAG text-spacing overrides without clipped content.

## 10. Acceptance criteria

1. Geometry uses `card-action-smoke` as the normative fixture. In the top-level fluid
   document at 1,440 × 900, `[data-koba-scenario-mount].getBoundingClientRect().top` is at
   most 600 px.
2. In top-level fluid routes with the browser resized to 320 × 900 and 390 × 844, the same
   mount top is at most 630 px. The latter reuses the real mobile preset dimensions without
   activating fixed mode. Its initially visible height is at least
   `min(214px, mount rect height)` at 390 × 844 and `min(270px, mount rect height)` at
   320 × 900, using the intersection of its rect with `window.innerHeight`.
3. In a mobile fluid document, mount width is at least
   `ownerDocument.defaultView.innerWidth - 72px`. Fixed-mode geometry is evaluated inside
   the iframe against that child document's `innerWidth`; intentional scrolling remains in
   the parent viewport scroller.
4. For a healthy top-level fluid scenario at 100% zoom, the top of
   `#koba-main-content` is at most
   160 px: the 64 px header plus a compact context strip no taller than 96 px. Fixed parent
   and embedded child keep their existing dedicated first-fold geometry checks plus the
   outer/inner artifact intersections in criteria 16 and 17.
5. Runtime is visible in no more than two shell locations per document: control and
   execution state.
   Text authored inside the component/adapter is outside this count. Readiness has one
   persistent textual owner per document.
6. In healthy and non-actionable-warning states, before the canvas there are exactly three
   named operational groups: execution,
   environment, and source. Across the compact strip and scenario shell they expose two
   focusable controls before the component: `Configurar contexto` before `main`, then the
   runtime selector after `h1`. Runtime is the only Tab stop between `h1` and the component.
   An actionable source failure may add one promoted retry control before `main`; the
   expected exceptional order is `Configurar contexto → Tentar novamente → runtime →
   component`, and has its own keyboard assertion.
7. Context controls are reachable after one opener activation. An environment change takes
   at most two intentional actions; a safe source change takes exactly three: open, select,
   apply. Tab and arrow navigation do not count as actions.
8. Runtime, context, source apply, close, retry, and comparable primary targets satisfy
   `getBoundingClientRect().height >= 48` at every normative viewport and state.
9. When a fingerprint exists, the context dialog exposes its complete value as selectable
   text in one opener activation, without tooltip or hover, and its accessible text contains
   that complete value. A missing fingerprint renders the explicit text
   `Fingerprint indisponível` rather than an empty or fabricated value.
10. Failures, blocking diagnostics, and retry never require opening a disclosure or dialog.
    Busy, success, warning, and failure fixtures assert `aria-busy`, native `disabled`,
    polite `role=status`, assertive `role=alert`, textual state, and `aria-describedby`
    according to the mapping in section 6.
11. Computed `background-image` is `none` on `body`, `#koba-main-content`, and the scenario
    shell outside validation stages; only the canvas owns the stage dot pattern. Closed
    Event Inspector and technical-details summaries have `box-shadow: none`. The focused
    `h1` uses no border or box shadow and its focus indicator has at least 3:1 contrast.
    Before/after screenshots at 320, 390, and 1,440 px are reviewed by the layout gate to
    confirm that the canvas is the only dominant surface inside `main`.
12. URL, reload, back/forward, environment reconciliation, event capture, viewport ACK,
    focus, and settlement behavior remain unchanged.
13. Unit and E2E tests cover ready, blocked, error, unknown, and unavailable states; runtime
    change; disclosures; dialogs; fluid and fixed viewports; and event arrival while the
    inspector is closed. Source fixtures cover ready-clean local, ready-dirty fresh local,
    published read-only, stale build, failure, fallback without fingerprint, and a 120
    character source label.
14. Automated accessibility evidence includes Axe, keyboard paths, 320 px reflow, 200%
    zoom, WCAG text-spacing overrides, forced colors, reduced motion, and outer/inner
    fixed-frame checks.
15. Announcement-broker tests interleave source and environment progress, success, failure,
    dialog open, dialog close, and presenter swaps. Every terminal success, failure, and
    confirmed change `eventId` is delivered exactly once in the correct priority channel.
    Progress superseded within the same `producer + correlationId` is delivered zero or one
    time; non-superseded progress is delivered once. Initial/historical events are delivered
    zero times. No event from another producer/correlation is preempted, and no event is
    replayed after a surface or presenter transition.
16. A manual VoiceOver spot-check covers dialog open/close, ready/error settlement, runtime
    switch, fixed ACK/timeout, focus restoration, and absence of duplicate announcements.
    If real assistive technology is unavailable, the delivery records that limitation and
    never represents automation as a manual result.
17. For every fixed preset, the intersection of the parent
    `.koba-viewport__scroller` rect with the outer viewport rect
    `{ top: 0, bottom: window.innerHeight }` is at least
    `min(270px, scroller rect height)`. The independent intersection of the
    `#koba-viewport-frame` rect with that same outer viewport rect meets the same formula.
    Inside the child document, the first real
    `[data-koba-scenario-node]` intersects `window.innerHeight` by at least
    `min(48px, node rect height)`.
18. In fluid mode, the first real `[data-koba-scenario-node]`, not only the empty mount
    container, intersects the outer viewport by at least `min(48px, node rect height)` in
    the normative desktop and mobile fixtures.
19. A non-blocking five-second spot-check asks a Dev/QA reader to identify the target,
    source, environment, runtime, and execution state from the healthy first fold.
    Automated gates remain the objective completion criteria.

## 11. Delivery boundaries

This delivery does not:

- add component API documentation, variants, controls, stories, or code examples;
- change scenario schema, compiler, adapters, or event protocol;
- start or publish a production environment;
- redesign the three runtime adapters;
- remove deep links or compatibility with current URLs;
- complete the broader navigation-taxonomy question of mixing runtime destinations with
  task destinations. That remains a separate information-architecture follow-up.

Implementation must remain on a `codex/` branch. The final delivery updates
`docs/how-to-use.md`, records the result in Obsidian, and is reviewed independently for
layout, accessibility, and regressions before commit.
