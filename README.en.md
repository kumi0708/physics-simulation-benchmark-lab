<p align="right"><a href="README.md">日本語</a> | <b>English</b></p>

# 2D Physics Simulation Lab

[![Building implosion](docs/images/hero.webp)](https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en)

Thirteen browser scenes of rigid bodies, fracture, water, smoke and cloth, drawn **entirely in 2D**. The physics engine and the renderer are written from scratch, with no libraries, no image assets and no build step.

### ▶ [Play in your browser](https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en)

Any desktop or phone with WebGL2 will do. There is nothing to install.

**Contents**: [Scenes](#the-13-scenes) · [Overview](#overview) · [Physics](#how-the-physics-works) · [Rendering](#how-the-picture-is-made) · [Benchmarks](#benchmarks) · [Controls](#controls) · [Run locally](#run-locally) · [Limitations](#limitations) · [Credits](#credits-and-licence)

---

## The 13 scenes

Click a picture to open that scene.

<table>
<tr>
<td width="50%"><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#implosion"><img src="docs/images/scene-implosion.webp" width="100%" alt="Implosion"></a><br><b>Implosion</b><br>About 1,200 breakable bonds hold the frame together, and charges cut it from the lower floors. The collapse is not scripted: bonds snap when their load exceeds their strength. The dust is a grid fluid.</td>
<td width="50%"><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#tower"><img src="docs/images/scene-tower.webp" width="100%" alt="Solver split"></a><br><b>Solver split: wrecking balls</b><br>Two identical buildings, two ways of solving. The left one is solved naively once per frame, the right one with eight TGS substeps. The left sags under its own weight before the ball arrives.</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#water"><img src="docs/images/scene-water.webp" width="100%" alt="Dam break"></a><br><b>Dam break</b><br>Around 4,000 particles of position based fluid. There is no buoyancy formula: crates and ducks float on the reaction from the particles they displace.</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#campfire"><img src="docs/images/scene-campfire.webp" width="100%" alt="Campfire"></a><br><b>Campfire</b><br>The GPU solves a flow field every frame. The swinging log is an obstacle in that flow, and the flame lights its surroundings.</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#dominoes"><img src="docs/images/scene-dominoes.webp" width="100%" alt="Domino wave"></a><br><b>Domino wave</b><br>450 dominoes on six switchback shelves. Each one sleeps until it is touched, so a frame costs around 0.2 ms.</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#avalanche"><img src="docs/images/scene-avalanche.webp" width="100%" alt="Avalanche"></a><br><b>Avalanche</b><br>About 1,100 convex boulders wreck a cabin, with up to about 2,700 contact pairs. The powder cloud is fed by the speed of the rocks.</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#rube"><img src="docs/images/scene-rube.webp" width="100%" alt="Rube Goldberg machine"></a><br><b>Rube Goldberg machine</b><br>Ball, dominoes, paddle wheel, gears, chained weight and gate. Hinge, distance and gear constraints pass the motion along, powered only by gravity.</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#market"><img src="docs/images/scene-market.webp" width="100%" alt="Supermarket"></a><br><b>Supermarket</b><br>Boxes, cans and bottles simply rest on the shelves. The trolley breaks the shelf bonds and the stock collapses through contact and friction alone.</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#bowling"><img src="docs/images/scene-bowling.webp" width="100%" alt="Bowling pyramid"></a><br><b>Bowling pyramid</b><br>91 pins stacked 13 rows high. Each pin is a compound of a convex polygon and a circle, hit by a much heavier ball.</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#galton"><img src="docs/images/scene-galton.webp" width="100%" alt="Galton board"></a><br><b>Galton board</b><br>1,500 balls bounce left or right at every pin and pile up into a bell. The white line is the normal curve for the measured mean and variance.</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#cloth"><img src="docs/images/scene-cloth.webp" width="100%" alt="Laundry and a flag"></a><br><b>Laundry and a flag</b><br>About 2,600 nodes solved with XPBD. Wind acts according to which way the cloth faces, and the Cut tool tears it.</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#earthquake"><img src="docs/images/scene-earthquake.webp" width="100%" alt="Earthquake"></a><br><b>Earthquake</b><br>Brick, stone, timber and concrete on one shake table. Only shape, density and bond strength differ. The trace shows the motion of the table.</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/?lang=en#jenga"><img src="docs/images/scene-jenga.webp" width="100%" alt="Jenga"></a><br><b>Jenga</b><br>A gripper pulls blocks one at a time. Three extractions balance. The fourth leaves the centre of mass unsupported.</td>
<td></td>
</tr>
</table>

---

## Overview

The CPU (JavaScript) handles the physics. The GPU (WebGL2) handles smoke and rendering.

```mermaid
flowchart LR
  subgraph CPU["CPU: every 1/60 s"]
    A[Uniform grid<br>finds candidate pairs] --> B[SAT<br>finds contact points]
    B --> C[TGS Soft<br>solves in substeps]
    C --> D[Bond breaking<br>and sleeping]
    D --> E[PBF water<br>XPBD cloth]
  end
  subgraph GPU["GPU: WebGL2"]
    F[G-buffer] --> G[Distance field<br>by JFA]
    G --> H[Shadow, occlusion<br>point lights]
    S[Smoke solver] --> I
    H --> I[Composite water,<br>smoke and fire]
    I --> J[Bloom and<br>tone mapping]
  end
  E --> F
  E --> S
```

## How the physics works

### 1. Test only the pairs that might touch: uniform grid

![Uniform grid](docs/images/tech-grid.webp)

Checking 1,100 boulders against each other would mean about 600,000 pairs. The engine divides space into cells and tests only bodies that share one. Cells are filled with a counting sort, which is cheap enough to redo every frame. Blue cells are occupied (denser is brighter), and orange lines join pairs in contact. Large shapes such as terrain are handled separately.

→ [`src/physics/world.js`](src/physics/world.js)

### 2. Where and which way they touch: SAT and clipping

![Contact points and impulses](docs/images/tech-contacts.webp)

For convex polygons the **separating axis theorem (SAT)** gives the direction of least overlap. Clipping the opposing edge then yields up to two contact points. Red dots are contacts and orange lines are the forces there. Bodies that are still apart but could meet within the next frame get a contact early (speculative contact), which prevents tunnelling.

→ [`src/physics/collide.js`](src/physics/collide.js)

### 3. Stacks that do not sag: TGS Soft

![Solver comparison](docs/images/tech-solver.webp)

Contacts and bonds all affect one another, so the solver corrects them a little at a time. For the same work, **taking smaller time steps** converges better than iterating more within one frame. The engine combines four ideas.

| Technique | What it does |
|---|---|
| Substeps | Splits 1/60 s into 4 to 10 parts, depending on the scene, and solves once in each |
| Soft constraints | Pushes overlap out like a spring and damper, avoiding a kick |
| Relax | Removes the extra velocity that position correction added |
| Warm starting | Starts from last frame's forces, matched through a hash table |

The graph shows how far the roof drops in the solver split scene. After three seconds the naive solver has sagged **242 cm** and eight substeps **2.2 cm**. The naive side also has warm starting and relax switched off for illustration. It does not represent any particular existing engine.

### 4. Breaking under load: breakable bonds

![Load on each bond](docs/images/tech-bonds.webp)

Buildings are parts welded by **bonds**. Each bond gets a strength proportional to the length of the shared edge and snaps when force or torque exceeds it. Blue has capacity to spare, orange is moderately loaded, and red is about to fail. When a column goes, its load moves to its neighbours and the failure spreads.

### 5. Convincing fragments: Voronoi fracture

![Voronoi fracture](docs/images/tech-voronoi.webp)

Seed points (red) are scattered over a slab, which is divided into the region nearest each seed. Every fragment is convex, so it goes straight into SAT. The concrete gateway in the earthquake scene uses this: the pieces are cut in advance and bonded, then come apart in natural shapes when the shaking breaks the bonds.

→ [`src/physics/geometry.js`](src/physics/geometry.js)

### 6. Water: PBF coupled both ways with rigid bodies

![Water particles by speed](docs/images/tech-fluid.webp)

When the density around a particle rises above the rest density, the particles are pushed apart until it does not. This runs for three substeps of three iterations per frame. Colour shows speed, from slow blue to fast orange.

Particles that enter a body are pushed out, and **an equal force is returned to the body**. Deeper water pushes harder, so light objects float and heavy ones sink without any buoyancy formula.

→ [`src/physics/fluid.js`](src/physics/fluid.js)

### 7. Smoke and fire: a grid fluid on the GPU

| Final | Density (green) and heat (red) | Velocity (hue is direction) |
|---|---|---|
| ![Campfire, final](docs/images/pass-smoke-final.webp) | ![Density and heat](docs/images/pass-smoke-density.webp) | ![Velocity field](docs/images/pass-smoke-velocity.webp) |

Fragment shaders run the Stable Fluids steps.

1. **Advect**: carry velocity, density and heat along the flow
2. **Apply forces**: lift hot gas and strengthen swirls (vorticity confinement)
3. **Solve pressure**: 28 Jacobi iterations to cancel divergence
4. **Project**: subtract the pressure gradient, leaving a swirling flow

The shape and velocity of rigid bodies are written into the grid, so logs and debris part the smoke. The smoke does not push back on them.

### 8. Cloth: XPBD

![Cloth nodes and constraints](docs/images/tech-cloth.webp)

Nodes are joined along the weave, diagonally and to the next node but one, then solved in ten substeps. A strictly planar cloth cannot wrinkle, so cloth nodes alone carry **a depth value z, making this part 2.5D**. Colour shows z in the figure. The renderer drops z when placing the cloth and uses it only for the normals that shade it.

→ [`src/physics/cloth.js`](src/physics/cloth.js)

---

## How the picture is made

There are no 3D models, no 3D camera and no perspective. Everything is a flat shape, but every pixel stores **a normal and a height** that lighting can use. The Render pass menu in the app shows each stage below live.

| 1. Albedo (base colour) | 2. Normals | 3. Distance field |
|---|---|---|
| ![Albedo](docs/images/pass-albedo.webp) | ![Normals](docs/images/pass-normal.webp) | ![Distance field](docs/images/pass-sdf.webp) |
| Wood, concrete and metal drawn by formula | Bevels and round surfaces stored as directions | Distance from each point to the nearest object |

| 4. Shadow and occlusion | 5. Light only | 6. Final image |
|---|---|---|
| ![Shadow](docs/images/pass-shadow.webp) | ![Light](docs/images/pass-light.webp) | ![Final](docs/images/pass-final.webp) |
| Marching the field gives shadows and dark corners | Sun, sky, ground and point lights added up | Backdrop, light shafts and bloom on top |

- **G-buffer**: bodies are drawn as quads in one instanced call. A per-pixel SDF cuts the outline, so edges stay smooth at any zoom.
- **Jump flooding (JFA)**: builds a distance field for the whole screen in about ten passes, growing only with the logarithm of the resolution.
- **2D shadows with height**: the ray climbs as it marches towards the light, so low objects cast short shadows and tall ones cast long shadows.
- **Firelight**: flames are also point lights, blocked through the same distance field.

| Light and shadow from the fire | Water thickness and foam | Water, final |
|---|---|---|
| ![Firelight](docs/images/pass-smoke-light.webp) | ![Water thickness](docs/images/pass-water-field.webp) | ![Water, final](docs/images/pass-water-final.webp) |

Water particles are blurred, summed and thresholded into one surface (metaballs). The slope of that thickness refracts the background, then depth absorption, reflection, caustics and foam are added.

Backdrops are painted procedurally with Canvas2D. Bloom and an ACES-style tone map finish the frame.

→ [`src/render/shaders.js`](src/render/shaders.js), [`src/render/renderer.js`](src/render/renderer.js)

---

## Benchmarks

Physics only, **without rendering**, over 12 simulated seconds (720 frames) on an Apple M2 with Node.js v24. The budget for 60 fps is 16.7 ms per frame.

| Scene | Size (peak) | Contacts (peak) | Mean ms | 95% ms | Max ms |
|---|---:|---:|---:|---:|---:|
| Implosion | 492 bodies | 363 | 0.60 | 1.19 | 14.3 |
| Solver split: wrecking balls | 378 bodies | 328 | 0.52 | 0.70 | 6.5 |
| Dam break | 4,060 particles | 23 | 7.76 | 8.00 | 34.2 |
| Campfire | 13 bodies | 18 | 0.02 | 0.05 | 0.2 |
| Domino wave | 456 bodies | 153 | 0.14 | 0.22 | 0.3 |
| Avalanche | 1,158 bodies | 2,727 | 4.03 | 4.76 | 5.6 |
| Rube Goldberg machine | 183 bodies | 332 | 0.17 | 0.43 | 0.8 |
| Supermarket | 418 bodies | 894 | 1.57 | 2.13 | 2.3 |
| Bowling pyramid | 109 bodies | 267 | 0.34 | 0.42 | 0.6 |
| Galton board | 1,080 bodies | 1,730 | 0.99 | 1.74 | 2.0 |
| Laundry and a flag | 2,634 nodes | 11 | 6.37 | 6.73 | 25.2 |
| Earthquake | 231 bodies | 310 | 0.55 | 0.67 | 0.8 |
| Jenga | 36 bodies | 72 | 0.08 | 0.13 | 0.5 |

Mean and 95th percentile stay within budget in every scene. Water and cloth have worst frames above 16.7 ms, so they can hitch briefly. Smoke runs on the GPU and is not included. The Galton board figure is the ball count reached at 12 seconds. Raw data: [`docs/benchmark.json`](docs/benchmark.json).

---

## Controls

| Input | Action |
|---|---|
| Grab (`1`) | Drag bodies and cloth |
| Drop ball (`2`) | Drop a heavy ball where you click |
| Blast (`3`) | Blow away bodies, water, smoke and cloth |
| Cut (`4`) | Cut the cloth and bonds you drag across |
| `Space` / `R` | Pause / restart |
| `←` `→` | Previous / next scene |

The panel at the top right changes the render pass, speed, gravity and quality. If the display falls behind, quality drops one level automatically.

## Run locally

```bash
git clone https://github.com/kumi0708/physics-simulation-benchmark-lab.git
cd physics-simulation-benchmark-lab
npm start        # http://localhost:8123
npm test         # 12 physics checks
npm run bench    # measure the table above again
```

Node.js is the only requirement, and `npm install` is not needed. The tests cover free fall against theory, a 20-block stack, friction angle, restitution, a pendulum, Voronoi area, floating and sinking, cutting cloth, determinism and more.

```text
src/physics/   rigid bodies, water and cloth (no DOM, also runs in Node.js)
src/render/    WebGL2 renderer and shaders (including the smoke solver)
src/scenes/    layout and backdrop of the 13 scenes
src/sim.js     links the solvers, emits dust and sparks
tools/         dev server, benchmark, README image generator
```

## Limitations

- This is a demo built for looks and speed. Do not use it to assess real buildings or safety.
- In the supermarket, goods can visibly overlap each other or the floor during the most violent moments (up to about 0.7 m measured).
- Water is not perfectly incompressible and shrinks by roughly 10% at depth. A few layers of particles can remain under sunken objects.
- Cloth does not collide with other cloth, and only round bodies push it.
- WebGL2 and `EXT_color_buffer_float` are required. Unsupported browsers show a message.

## Credits and licence

The choice of scenes was inspired by the examples in [voyager-so/physika](https://github.com/voyager-so/physika), a physics engine for Blender and Python. This is a separate 2D implementation written from scratch. **It contains no Physika code, models or images**, and it is not an official project.

Methods referenced:

- Erin Catto, [Solver2D](https://box2d.org/posts/2024/02/solver2d/) (TGS Soft)
- Macklin and Müller, *Position Based Fluids* (2013)
- Macklin, Müller and Chentanez, *XPBD* (2016)
- Jos Stam, *Stable Fluids* (1999)
- Rong and Tan, *Jump Flooding in GPU* (2006)

[MIT License](LICENSE)
