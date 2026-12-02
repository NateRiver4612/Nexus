# Frontend

## SSR-safe media queries

### Symptom

A component that reads `window.matchMedia` to decide layout broke during server render (no
`window` on the server), and guarded versions could still throw a hydration mismatch — the
server painted one branch and the first client render picked another, causing a visible flicker.

### Root cause

Reading the query with `useState` + `useEffect` makes the correct value appear only on the
second render, so anything branching on it before hydration renders the server's default. And
reading `window` at init/module time throws outright during SSR.

### Fix

`useMediaQuery` (`apps/web/hooks/useMediaQuery.ts`) goes through `useSyncExternalStore` and
supplies a server snapshot of `false`. `getServerSnapshot` is used for SSR _and_ the first
hydration render, so server and client agree on `false`; React then swaps in the real match
after hydration and re-reads it on every `change`. The initial `false` is the deliberate
tradeoff — pick your breakpoint so the server-safe answer is the collapsed/mobile default.

### Verify

Toggle the breakpoint in devtools: no hydration warning in the console, and the value flips
after hydration without a mismatch.

## Chat re-rendering on view-mode switch

### Symptom

Switching the artifact view mode (split ↔ replace) or opening/closing the artifact panel made
the whole AI conversation re-render — with a reply streaming, the message list re-rendered on
every mode change, and the extra work showed up as stutter during the panel transition.

### Root cause

The view mode is state owned by the assistant panel, so changing it re-rendered the parent and,
with it, `ChatPanel`. `ChatPanel` wasn't memoized, and the artifact callbacks it received
(`onOpenArtifact`, etc.) were recreated on each parent render — so adding `memo` alone wouldn't
have helped, because a new callback prop breaks the shallow compare.

### Fix

- `ChatPanel` is wrapped in `memo`.
- Artifact-panel state moved into `useArtifactPanel`, which returns its callbacks from
  `useCallback` (`openArtifact`, `closePanel`, `togglePanel`, `clearSelection`, `resetArtifact`,
  `onArtifactResize`, `onGroupLayoutChanged`), so their identities are stable across mode
  changes and the memo can bail out.
- The tab switcher reads its active mode from context and the header element is memoized, so
  switching Note ↔ AI hides the inactive pane with `invisible` instead of re-rendering or
  remounting `ChatPanel` (which would drop the stream and scroll position).

### Verify

With a reply streaming, toggle split/replace and open/close the artifact panel — the message list
keeps its DOM and scroll, and the stream doesn't restart. React DevTools "Highlight updates"
shouldn't flash the chat on mode changes.

## Dev-only chat cancel: StrictMode aborts the mount-time send

### Symptom

Clicking Generate on a deliverable opened the assistant, briefly showed the user message, then
the first `POST /conversations/:id/messages` showed `(canceled)` in the Network tab with no
assistant reply. Sending the same prompt again by hand worked. Only happened under `next dev`.

### Root cause

The `?deliverable=…` deep-link becomes `initialMessage`, and `ChatPanel` auto-sends it once on
mount behind `sentInitialRef`. `useSendMessage` aborted its in-flight stream on unmount:

```ts
useEffect(() => () => controllerRef.current?.abort(), []);
```

In development React StrictMode runs mount effects as setup → cleanup → setup. The cleanup fired
that abort against the POST the send effect had just started; the second setup then saw
`sentInitialRef.current === true` and returned without resending. A manual send happens outside
the mount cycle, so it wasn't affected — which is why "try again" worked.

In practice, on the first mount in dev:

```
setup #1   → body runs, returns cleanup fn (timer NOT created yet — returning ≠ calling)
cleanup #1 → React calls fn → setTimeout(abort, 0) queued as a macrotask
setup #2   → sees timer id → clearTimeout() cancels it before the 0ms callback runs
```

A real unmount skips setup #2, so nothing cancels the timer and it aborts. Note `clearTimeout`
lives in the effect body (setup); `setTimeout` lives in the returned function (cleanup).

### Fix

Defer the abort one macrotask and cancel it when the effect re-runs, so StrictMode's simulated
unmount cancels its own abort while a real unmount still aborts (`apps/web/hooks/useAi.ts`):

```ts
useEffect(() => {
  if (abortTimerRef.current) {
    clearTimeout(abortTimerRef.current);
    abortTimerRef.current = null;
  }
  return () => {
    abortTimerRef.current = setTimeout(() => {
      abortTimerRef.current = null;
      controllerRef.current?.abort();
    }, 0);
  };
}, []);
```

The deep-link conversation auto-creation is also guard-railed with a ref
(`apps/web/components/AIAssistantView.tsx`) so a project with no threads can't create two and
remount the keyed `ChatPanel` mid-stream.

### Verify

In `next dev`, Generate a deliverable for a project with no conversations and for one with
existing conversations: the first POST stays open and streams, the reply appears, and no
duplicate thread is created. Stop still cancels mid-stream, and navigating away still aborts
(now ~0ms later).
