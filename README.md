# Gun Is Done

A browser 3D sandbox: assemble toy blaster constructions from modular blocks and try them on an arcade range.
This is an abstract block-building game, not a model of real firearms.

**Play:** https://gun-is-done-demo.onrender.com

## Features
- Workshop: 8 parts, grid snapping, move / turn / tilt / delete, undo and redo, 5 materials, 7 colors
- First-person play with your own construction
- Modes: Arcade (targets), Zombies (waves), Duel vs bot (first to 5; offline, no online PvP yet)
- Maps: Ancient ruins, Night depot, Desert town
- Hit, damage, reload and death animations, synthesized sounds
- Russian and English interface, saves, JSON export/import, Low / Medium / High graphics

## Zombie model
`public/assets/zombies/Xbot.glb` comes from the three.js examples (MIT, see `THREE-LICENSE.txt`).
The character was originally made with Mixamo. Check Mixamo's terms before publishing it on a public site.
Attack and death poses are added in code; the model has idle, walk and run animations.
If the model fails to load, the game falls back to the primitive figures.

## Stack
TypeScript, Three.js, Vite, plain HTML/CSS. Hosted as a Render Static Site.

## Run
    npm install
    npm run dev        # http://127.0.0.1:5173
    npm run build      # type check + production build into dist/
    npm test           # headless simulation of the three modes

## Deploy
Render Static Site, build command `npm ci && npm run build`, publish directory `dist`.
Pushes to `main` deploy automatically.

## Structure
`src/core` game loop, renderer, camera · `src/workshop` building · `src/components` parts ·
`src/materials` · `src/arena` · `src/physics` · `src/storage` · `src/ui` · `src/graphics` rendering

## Status
Playable prototype. Desktop only (keyboard and mouse).

## Roadmap
Online PvP (needs a server), unlockable parts, more enemies; later an Unreal Engine 5 version.
