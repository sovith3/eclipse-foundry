# Eclipse Foundry characters

![Nine character models](roster.png)

The original low-poly designs in [characters.ts](../../src/characters.ts) are the source for both the game and the GLBs. Run `node art/characters/export.mjs` from the repository root with Node 24 after installing dependencies to regenerate the nine files.

Each GLB is a static, Y-up model facing +Z with named rigid joint groups. The game poses those groups procedurally and batches matching shapes across actors. Element colors in the GLBs are examples. In combat they follow the recipe and enemy state. The offline build uses the same geometry code without downloading the GLBs.
