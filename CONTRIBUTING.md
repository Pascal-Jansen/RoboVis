# Contributing

Bug reports, questions, and pull requests are welcome. Please open an issue before a larger change.

## Set up

```bash
npm ci
npm run dev
```

## Before a pull request

```bash
npm run validate   # scene files
npm test           # rules and geometry of the concepts
npm run build      # type check and production build
```

- Keep one concept in one model file (`src/concepts`) and one layer file (`src/scene`).
- State the unit and the source of every threshold in the code, and add it to `docs/CONCEPTS.md`.
- Add a test for every new rule.
- Do not commit recordings, tracks, or images of real people. The folder `public/private/` is ignored by git.

## Add a concept

1. Add the model to `src/concepts/` and an entry to `CONCEPTS` in `src/concepts/index.ts`.
2. Add the layer to `src/scene/` and update it from `src/scene/Viewport.tsx`.
3. Add the legend to `src/ui/ConceptLegend.tsx`.
4. Describe its data in `docs/DATA_FORMAT.md` and check it in `scripts/validate-scenes.mjs`.
