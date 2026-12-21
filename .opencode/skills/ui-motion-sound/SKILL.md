---
name: UI Motion & Sound
description: Design attractive animated interfaces with tasteful motion and optional sound feedback, respecting accessibility
---

# UI Motion & Sound

Use this skill when the UI should feel alive: animated, polished, and optionally with sound feedback.

## Motion

- **Purposeful:** animate to communicate state change (enter/exit, success, attention), not to decorate everything.
- **Fast and subtle:** 120-280ms for micro-interactions; 300-500ms for larger transitions; ease-out for entrances, ease-in for exits.
- **Performant:** animate `opacity` and `transform` only when possible; avoid layout-thrashing properties (`top/left/width/height`) for frequent animations.
- **Patterns:** fade/slide on mount, staggered list reveal, button press feedback, skeleton/loading shimmer, success check pulse, soft page/section transitions.
- **Reduced motion:** always respect `prefers-reduced-motion: reduce` (disable non-essential motion, keep instant state changes).

```css
@media (prefers-reduced-motion: reduce) {
  * { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
}
```

## Sound (optional, tasteful)

- **User-initiated only:** play sounds after a user gesture (click/tap/keyboard action); never autoplay on load.
- **Subtle & short:** small UI cues (success, error, notification) < 400ms; keep volume low.
- **Controllable:** provide a mute/toggle (and remember preference, e.g. localStorage) when sounds are part of the UX.
- **Accessible:** sound complements visual feedback; never the only signal. Respect reduced-motion/user preference when appropriate.
- **Implementation:** prefer Web Audio API for tiny synthesized cues, or `HTMLAudioElement` for small assets. Handle play() promise rejection gracefully.

```ts
// Tiny click/success cue (Web Audio API) - call inside a user event
function playTone(freq = 660, ms = 120, volume = 0.03) {
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = freq;
  gain.gain.value = volume;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ms / 1000);
  osc.stop(ctx.currentTime + ms / 1000);
}
```

## Checklist

- Motion supports understanding and feels smooth.
- No essential info is conveyed only by animation/sound.
- Reduced-motion users get a usable, non-distracting experience.
- Sounds are optional, short, and triggered by interaction.
- No janky animation on common devices.
