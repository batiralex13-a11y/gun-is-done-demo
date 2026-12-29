# Gun Is Done

A browser 3D sandbox: assemble toy blaster constructions from modular blocks and try them on an arcade range.
This is an abstract block-building game, not a model of real firearms.

**Play:** https://gun-is-done-demo.onrender.com

## Features
- 8 parts, grid snapping, placing, moving, turning, tilting, deleting, undo/redo
- 5 materials (wood, steel, aluminum, plastic, copper) and 7 colors
- Construction stats
- Shooting range: 30 s test, moving targets, energy bolts, score and accuracy
- Russian and English interface, sound effects
- Third-person range: combo multiplier, best score, A/D to step sideways
- Saved projects, autosave, JSON export/import (localStorage)
- Instancing, procedural PBR textures, planar reflections, bloom, light beams, color grading
- Low / Medium / High graphics settings

## Stack
TypeScript, Three.js, Vite, plain HTML/CSS. Hosted as a Render Static Site.

## Run
    npm install
    npm run dev        # http://127.0.0.1:5173
    npm run build      # type check + production build into dist/

## Deploy
Render Static Site, build command `npm ci && npm run build`, publish directory `dist`.
Pushes to `main` deploy automatically.

## Structure
`src/core` game loop, renderer, camera · `src/workshop` building · `src/components` parts ·
`src/materials` · `src/shooting-range` · `src/physics` · `src/storage` · `src/ui` · `src/graphics` rendering

## Status
First playable prototype. Desktop only.

## Roadmap
Part upgrades, more parts and range modes; later an Unreal Engine 5 version with multiplayer.
