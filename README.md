# Sakura After Dark — Milestone 1

React/Vite + D3 scaffold for the interactive Sakura data story.

## Included
- Six full-screen editorial sections
- Dark / neon-pink design system
- Real Kyoto bloom data exported from `Clean_Master`
- First working D3 visualization: full-bloom date × year
- Real correlation copy based on 800 overlapping rows (`r ≈ -0.38` against Aono et al.'s reconstructed March temperature — descriptive only, since the reconstruction is itself derived from flowering records)
- JMA Sakura data exported for the future map scene

## Run
```bash
npm install
npm run dev
```

## Next milestone
Implement the temperature layer and scroll-driven morph from timeline → correlation scatterplot.
