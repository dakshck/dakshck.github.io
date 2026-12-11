# Component provenance

The December migration retains the authored layouts, Lucide SVGs and the footer movement switch. The earlier source and component attributions are preserved at Git checkpoint c74c42c.

| Portion | Implementation and source |
| --- | --- |
| Footer motion control | Adapted SVG, mask and CSS keyframes from [Type-Delta's switch](https://uiverse.io/Type-Delta/smart-fox-47). Markup is in content/footer.html and styles/motion-toggle.css. |
| Interface icons | Inline [Lucide](https://lucide.dev/) icons from the preceding design. See licenses/. |
| Command palette and project filters | Keyboard interactions migrated from the earlier shadcn/ui and beUI adaptations to a native HTML dialog and a Leptos search component. |
| Calendar | Original Rust renderer. The reference’s small numbered intensity cells, weekday rail, month labels and horizontal overflow informed the layout. Data comes directly from GitHub. [Athrix](https://athrix.me/) |
| Audio | Original synthesized four-chord loop using the Web Audio API. No music stream or recorded sample is bundled. |
