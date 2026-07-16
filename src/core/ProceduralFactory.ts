import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOARD, COLORS } from '../config/GameConfig';

type Part = { geo: THREE.BufferGeometry; color: number };

/**
 * ProceduralFactory — builds a stylized stand-in mesh for any asset key, so the game looks
 * good and plays before a single GLB exists. Everything here is deliberately composed from
 * lathe-turned profiles, beveled extrusions, stacked cones and faceted solids — never a bare
 * BoxGeometry or SphereGeometry as a final entity. When a real Trellis export appears in
 * public/assets/models/, AssetManager uses it instead and these builds are ignored.
 *
 * Authoring conventions (match the manifest): +Y up, origin at base-center, the model's top
 * surface / footprint sized in tile units.
 */
export class ProceduralFactory {
  private readonly matCache = new Map<string, THREE.MeshStandardMaterial>();

  build(key: string): THREE.Object3D {
    let obj: THREE.Object3D;
    switch (key) {
      case 'env_board_frame': obj = this.boardFrame(); break;
      case 'tile_grass': obj = this.grassTile(); break;
      case 'tile_path': obj = this.pathTile(); break;
      case 'deco_border_corner': obj = this.borderCorner(); break;
      case 'deco_border_edge': obj = this.borderEdge(); break;
      case 'env_spawn_portal': obj = this.spawnPortal(); break;
      case 'env_core_keep': obj = this.coreKeep(); break;
      case 'res_gold_crystal': obj = this.goldCrystal(); break;
      case 'res_wood_bundle': obj = this.woodBundle(); break;
      case 'res_ore_chunk': obj = this.oreChunk(); break;
      case 'prop_tree': obj = this.tree(); break;
      case 'prop_rock': obj = this.rock(); break;
      case 'prop_mushroom': obj = this.mushroom(); break;
      case 'prop_banner': obj = this.banner(); break;
      case 'tower_archer': obj = this.towerArcher(); break;
      case 'tower_harvester': obj = this.towerHarvester(); break;
      case 'tower_cannon': obj = this.towerCannon(); break;
      case 'tower_lumbermill': obj = this.towerLumberMill(); break;
      case 'tower_quarry': obj = this.towerQuarry(); break;
      case 'trap_frost': obj = this.trapFrost(); break;
      case 'trap_spike': obj = this.trapSpike(); break;
      case 'enemy_goblin': obj = this.enemyGoblin(); break;
      case 'enemy_golem': obj = this.enemyGolem(); break;
      case 'enemy_drone': obj = this.enemyDrone(); break;
      case 'enemy_sprite': obj = this.enemySprite(); break;
      case 'enemy_brute': obj = this.enemyBrute(); break;
      case 'enemy_wraith': obj = this.enemyWraith(); break;
      case 'proj_arrow': obj = this.projArrow(); break;
      case 'proj_cannonball': obj = this.projCannonball(); break;
      case 'proj_ice_shard': obj = this.projIceShard(); break;
      default: obj = this.unknown(); break;
    }
    obj.name = `proc:${key}`;
    return obj;
  }

  // === Materials ==============================================================

  private std(
    color: number,
    o: { rough?: number; metal?: number; emissive?: number; emissiveIntensity?: number; flat?: boolean } = {},
  ): THREE.MeshStandardMaterial {
    const key = [color, o.rough, o.metal, o.emissive, o.emissiveIntensity, o.flat].join('|');
    let m = this.matCache.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness: o.rough ?? 0.85,
        metalness: o.metal ?? 0.0,
        emissive: o.emissive ?? 0x000000,
        emissiveIntensity: o.emissiveIntensity ?? 1,
        flatShading: o.flat ?? true,
      });
      this.matCache.set(key, m);
    }
    return m;
  }

  private vcMat(o: { rough?: number; metal?: number } = {}): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: o.rough ?? 0.85,
      metalness: o.metal ?? 0.0,
    });
  }

  // === Geometry helpers =======================================================

  /** Trace a centered rounded rectangle into a Shape or Path. */
  private traceRoundedRect(ctx: THREE.Shape | THREE.Path, w: number, d: number, r: number): void {
    const x = -w / 2;
    const y = -d / 2;
    r = Math.min(r, w / 2, d / 2);
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + d - r);
    ctx.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    ctx.lineTo(x + r, y + d);
    ctx.quadraticCurveTo(x, y + d, x, y + d - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
  }

  private roundedRectShape(w: number, d: number, r: number): THREE.Shape {
    const s = new THREE.Shape();
    this.traceRoundedRect(s, w, d, r);
    return s;
  }

  private roundedRectPath(w: number, d: number, r: number): THREE.Path {
    const p = new THREE.Path();
    this.traceRoundedRect(p, w, d, r);
    return p;
  }

  /** A flat slab lying in XZ with its top face at y = 0 and body below (y in [-thickness, 0]). */
  private slabGeo(w: number, d: number, thickness: number, radius: number, bevel = true): THREE.BufferGeometry {
    const shape = this.roundedRectShape(w, d, radius);
    const bt = bevel ? Math.min(0.05, thickness * 0.3) : 0;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: bevel,
      bevelThickness: bt,
      bevelSize: bt,
      bevelSegments: 2,
      steps: 1,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -thickness, 0);
    return geo;
  }

  /** LatheGeometry from a [radius, height] profile, revolved around +Y. */
  private lathe(profile: Array<[number, number]>, segments = 12): THREE.BufferGeometry {
    return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);
  }

  private paint(geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
    const c = new THREE.Color(color);
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  }

  /**
   * Merge parts (each tinted) into one vertex-colored mesh — great for many small pieces.
   * Geometries are normalized to non-indexed first so indexed primitives (cones, icosahedra)
   * and non-indexed ones (extrusions) can be combined.
   */
  private mergeColored(parts: Part[], mat: THREE.MeshStandardMaterial): THREE.Mesh {
    const geos = parts.map((p) => {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
      return this.paint(g, p.color);
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) throw new Error('mergeColored: incompatible geometry attributes');
    return new THREE.Mesh(merged, mat);
  }

  private setShadow(obj: THREE.Object3D, cast: boolean, receive: boolean): THREE.Object3D {
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = cast;
        m.receiveShadow = receive;
      }
    });
    return obj;
  }

  // === Environment builds =====================================================

  private boardFrame(): THREE.Object3D {
    const innerW = BOARD.cols * BOARD.tile + 0.3;
    const innerD = BOARD.rows * BOARD.tile + 0.3;
    const outerW = innerW + 2 * BOARD.frameMargin * BOARD.tile;
    const outerD = innerD + 2 * BOARD.frameMargin * BOARD.tile;
    const group = new THREE.Group();

    // Felt playfield the tiles sit into.
    const felt = new THREE.Mesh(this.slabGeo(innerW, innerD, 0.35, 0.2, true), this.std(COLORS.felt, { rough: 0.95 }));
    group.add(felt);

    // Wooden picture-frame rim (rounded outer, rounded hole).
    const shape = this.roundedRectShape(outerW, outerD, 0.7);
    shape.holes.push(this.roundedRectPath(innerW + 0.02, innerD + 0.02, 0.35));
    const rimGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.09,
      bevelSegments: 2,
      steps: 1,
    });
    rimGeo.rotateX(-Math.PI / 2);
    rimGeo.translate(0, -0.36, 0);
    const rim = new THREE.Mesh(rimGeo, this.std(COLORS.frameWood, { rough: 0.7 }));
    group.add(rim);

    // Brass corner studs on the rim.
    const hx = outerW / 2 - 0.35;
    const hz = outerD / 2 - 0.35;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const stud = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), this.std(COLORS.frameBrass, { rough: 0.35, metal: 0.6 }));
        stud.position.set(sx * hx, 0.34, sz * hz);
        group.add(stud);
      }
    }

    return this.setShadow(group, false, true);
  }

  private grassTile(): THREE.Object3D {
    const w = BOARD.tile - BOARD.tileGap;
    const parts: Part[] = [{ geo: this.slabGeo(w, w, 0.32, 0.13, true), color: COLORS.grass }];
    // A few grass tufts poking up.
    const spots: Array<[number, number]> = [[-0.22, -0.14], [0.19, -0.21], [0.06, 0.23]];
    for (const [ox, oz] of spots) {
      const t = new THREE.ConeGeometry(0.055, 0.2, 5);
      t.translate(ox, 0.09, oz);
      parts.push({ geo: t, color: COLORS.grassTuft });
    }
    const mesh = this.mergeColored(parts, this.vcMat({ rough: 0.92 }));
    const g = new THREE.Group();
    g.add(mesh);
    return this.setShadow(g, false, true);
  }

  private pathTile(): THREE.Object3D {
    const w = BOARD.tile - BOARD.tileGap;
    const parts: Part[] = [{ geo: this.slabGeo(w, w, 0.24, 0.12, true), color: COLORS.pathStone }];
    // Scattered embedded pebbles.
    const spots: Array<[number, number, number]> = [
      [-0.18, -0.12, 0.09],
      [0.2, 0.06, 0.07],
      [0.02, 0.22, 0.06],
      [-0.05, -0.24, 0.05],
    ];
    for (const [ox, oz, r] of spots) {
      const peb = new THREE.IcosahedronGeometry(r, 0);
      peb.scale(1, 0.6, 1);
      peb.translate(ox, -0.02, oz);
      parts.push({ geo: peb, color: COLORS.pathStoneDark });
    }
    const mesh = this.mergeColored(parts, this.vcMat({ rough: 0.95 }));
    const g = new THREE.Group();
    g.add(mesh);
    return this.setShadow(g, false, true);
  }

  private borderCorner(): THREE.Object3D {
    const group = new THREE.Group();
    const post = new THREE.Mesh(
      this.lathe([[0, 0], [0.17, 0], [0.13, 0.08], [0.1, 0.55], [0.15, 0.65], [0.12, 0.78], [0.16, 0.82], [0, 0.85]], 12),
      this.std(COLORS.frameWood, { rough: 0.7 }),
    );
    group.add(post);
    const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), this.std(COLORS.crystalGold, { emissive: COLORS.crystalGoldDeep, emissiveIntensity: 0.7, rough: 0.25 }));
    gem.position.y = 0.95;
    group.add(gem);
    return this.setShadow(group, true, false);
  }

  private borderEdge(): THREE.Object3D {
    const group = new THREE.Group();
    const bar = new THREE.Mesh(this.slabGeo(0.9, 0.24, 0.18, 0.06, true), this.std(COLORS.frameWoodDark, { rough: 0.7 }));
    bar.position.y = 0.18;
    group.add(bar);
    for (const sx of [-0.25, 0.25]) {
      const stud = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), this.std(COLORS.frameBrass, { rough: 0.35, metal: 0.6 }));
      stud.position.set(sx, 0.2, 0);
      group.add(stud);
    }
    return this.setShadow(group, true, false);
  }

  private spawnPortal(): THREE.Object3D {
    const group = new THREE.Group();
    const stone = this.std(COLORS.portalStone, { rough: 0.9 });

    const base = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.09, 6, 18), stone);
    base.rotation.x = Math.PI / 2;
    base.position.y = 0.06;
    group.add(base);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.13, 8, 22), stone);
    ring.rotation.y = Math.PI / 2;
    ring.position.y = 0.62;
    group.add(ring);

    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(0.44, 24),
      new THREE.MeshBasicMaterial({ color: COLORS.portalGlow, transparent: true, opacity: 0.85, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    glow.rotation.y = Math.PI / 2;
    glow.position.y = 0.62;
    glow.name = 'PortalGlow';
    group.add(glow);

    return this.setShadow(group, true, false);
  }

  private coreKeep(): THREE.Object3D {
    const group = new THREE.Group();
    const stone = this.std(COLORS.keepStone, { rough: 0.85 });

    const body = new THREE.Mesh(
      this.lathe([[0, 0], [0.55, 0], [0.52, 0.15], [0.5, 0.95], [0.58, 1.05], [0.58, 1.2], [0, 1.2]], 14),
      stone,
    );
    group.add(body);

    // Crenellations around the top rim.
    const merlonMat = this.std(COLORS.keepStoneDark, { rough: 0.85 });
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const merlon = new THREE.Mesh(this.slabGeo(0.16, 0.16, 0.22, 0.03, false), merlonMat);
      merlon.position.set(Math.cos(a) * 0.52, 1.42, Math.sin(a) * 0.52);
      merlon.rotation.y = -a;
      group.add(merlon);
    }

    // Conical roof.
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.66, 0.72, 10), this.std(COLORS.keepRoof, { rough: 0.6 }));
    roof.position.y = 1.62;
    group.add(roof);

    // Door.
    const door = new THREE.Mesh(this.slabGeo(0.3, 0.05, 0.42, 0.14, true), this.std(COLORS.keepDoor, { rough: 0.8 }));
    door.rotation.x = Math.PI / 2;
    door.position.set(0, 0.28, 0.53);
    group.add(door);

    // Flag pole + pennant.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 6), this.std(COLORS.treeTrunk, { rough: 0.7 }));
    pole.position.y = 2.28;
    group.add(pole);
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(0.34, -0.09);
    flagShape.lineTo(0, -0.18);
    flagShape.lineTo(0, 0);
    const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), this.std(COLORS.bannerRed, { rough: 0.7, flat: false }));
    (flag.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    flag.position.set(0.02, 2.5, 0);
    group.add(flag);

    return this.setShadow(group, true, true);
  }

  private goldCrystal(): THREE.Object3D {
    const group = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), this.std(COLORS.rockBase, { rough: 0.9 }));
    rock.scale.set(1.2, 0.7, 1.2);
    rock.position.y = 0.1;
    group.add(rock);

    const gemMat = this.std(COLORS.crystalGold, { emissive: COLORS.crystalGoldDeep, emissiveIntensity: 0.75, rough: 0.2, metal: 0.1 });
    const shards: Array<[number, number, number, number, number]> = [
      // x, z, height, scale, tilt
      [0, 0, 0.5, 1.0, 0],
      [0.14, 0.05, 0.34, 0.7, 0.4],
      [-0.13, 0.08, 0.3, 0.6, -0.5],
      [0.04, -0.15, 0.26, 0.55, 0.3],
    ];
    for (const [x, z, h, s, tilt] of shards) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), gemMat);
      shard.scale.set(s, (h / 0.24) * s, s);
      shard.position.set(x, 0.12 + h * 0.5, z);
      shard.rotation.set(tilt, Math.random() * Math.PI, tilt * 0.5);
      group.add(shard);
    }

    // Invisible, generously-sized raycast target — the visible crystal is small (~0.3-0.4u across
    // vs. a 1u tile), which made it a genuinely hard click/tap target. This doesn't change how it
    // looks, just makes hitting it far more forgiving.
    const hitArea = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 8, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hitArea.position.y = 0.22;
    group.add(hitArea);

    const built = this.setShadow(group, true, false);
    hitArea.castShadow = false; // an invisible mesh casting a visible shadow would look like a bug
    return built;
  }

  private woodBundle(): THREE.Object3D {
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), this.std(COLORS.woodLogDark, { rough: 0.9 }));
    base.scale.set(1.1, 0.5, 1.1);
    base.position.y = 0.07;
    group.add(base);

    const stickMat = this.std(COLORS.woodLog, { rough: 0.85 });
    const sticks: Array<[number, number, number, number]> = [
      // x, z, length, tilt
      [0, 0, 0.42, 0.15],
      [0.09, 0.04, 0.36, -0.25],
      [-0.08, -0.05, 0.32, 0.3],
      [0.02, 0.09, 0.3, -0.15],
    ];
    for (const [x, z, len, tilt] of sticks) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, len, 6), stickMat);
      stick.rotation.set(Math.PI / 2 + tilt, Math.random() * Math.PI, 0);
      stick.position.set(x, 0.14 + len * 0.15, z);
      group.add(stick);
    }
    const glint = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.055, 0),
      this.std(COLORS.woodAmber, { emissive: COLORS.woodAmber, emissiveIntensity: 0.6, rough: 0.25 }),
    );
    glint.position.set(0.02, 0.28, 0.03);
    group.add(glint);

    // Invisible, generously-sized raycast target — see goldCrystal()'s comment above.
    const hitArea = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 8, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hitArea.position.y = 0.2;
    group.add(hitArea);

    const built = this.setShadow(group, true, false);
    hitArea.castShadow = false;
    return built;
  }

  private oreChunk(): THREE.Object3D {
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), this.std(COLORS.oreRock, { rough: 0.85 }));
    base.scale.set(1.15, 0.6, 1.15);
    base.position.y = 0.09;
    group.add(base);

    const glintMat = this.std(COLORS.oreGlint, { emissive: COLORS.oreGlint, emissiveIntensity: 0.6, rough: 0.25, metal: 0.6 });
    const nuggets: Array<[number, number, number, number]> = [
      // x, z, height, scale
      [0, 0, 0.42, 1.0],
      [0.11, 0.06, 0.3, 0.65],
      [-0.1, -0.04, 0.26, 0.55],
      [0.03, -0.1, 0.22, 0.5],
    ];
    for (const [x, z, h, s] of nuggets) {
      const nugget = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), glintMat);
      nugget.scale.setScalar(s);
      nugget.position.set(x, 0.12 + h * 0.4, z);
      nugget.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      group.add(nugget);
    }

    // Invisible, generously-sized raycast target — see goldCrystal()'s comment above.
    const hitArea = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 8, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hitArea.position.y = 0.2;
    group.add(hitArea);

    const built = this.setShadow(group, true, false);
    hitArea.castShadow = false;
    return built;
  }

  private tree(): THREE.Object3D {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.36, 6), this.std(COLORS.treeTrunk, { rough: 0.9 }));
    trunk.position.y = 0.18;
    group.add(trunk);
    const tiers: Array<[number, number, number]> = [
      [0.42, 0.42, 0.34],
      [0.34, 0.4, 0.62],
      [0.24, 0.36, 0.88],
    ];
    tiers.forEach(([r, h, y], i) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), this.std(i === 1 ? COLORS.treeFoliageDark : COLORS.treeFoliage, { rough: 0.85 }));
      cone.position.y = y;
      group.add(cone);
    });
    return this.setShadow(group, true, false);
  }

  private rock(): THREE.Object3D {
    const group = new THREE.Group();
    const a = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), this.std(COLORS.rock, { rough: 0.95 }));
    a.scale.set(1.1, 0.75, 0.9);
    a.position.y = 0.16;
    a.rotation.set(0.2, 0.6, 0.1);
    group.add(a);
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), this.std(COLORS.rock, { rough: 0.95 }));
    b.scale.set(1, 0.8, 1);
    b.position.set(0.24, 0.1, 0.1);
    group.add(b);
    const moss = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), this.std(COLORS.rockMoss, { rough: 0.95 }));
    moss.scale.set(1.2, 0.4, 1.2);
    moss.position.set(-0.03, 0.3, 0.02);
    group.add(moss);
    return this.setShadow(group, true, false);
  }

  private mushroom(): THREE.Object3D {
    const group = new THREE.Group();
    const spots: Array<[number, number, number]> = [
      [0, 0, 1.0],
      [0.18, 0.1, 0.7],
      [-0.15, 0.12, 0.6],
    ];
    for (const [x, z, s] of spots) {
      const m = new THREE.Group();
      const stem = new THREE.Mesh(this.lathe([[0, 0], [0.06, 0], [0.055, 0.14], [0.07, 0.18], [0, 0.2]], 8), this.std(COLORS.mushroomStem, { rough: 0.85 }));
      m.add(stem);
      const cap = new THREE.Mesh(this.lathe([[0, 0.16], [0.06, 0.14], [0.11, 0.09], [0.15, 0.03], [0.17, 0]], 10), this.std(COLORS.mushroomCap, { rough: 0.6 }));
      cap.position.y = 0.18;
      m.add(cap);
      for (let i = 0; i < 3; i++) {
        const dot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 0), this.std(COLORS.mushroomSpot, { rough: 0.7 }));
        const a = (i / 3) * Math.PI * 2 + 0.5;
        dot.position.set(Math.cos(a) * 0.09, 0.28, Math.sin(a) * 0.09);
        m.add(dot);
      }
      m.position.set(x, 0, z);
      m.scale.setScalar(s);
      group.add(m);
    }
    return this.setShadow(group, true, false);
  }

  private banner(): THREE.Object3D {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.0, 6), this.std(COLORS.treeTrunk, { rough: 0.85 }));
    pole.position.y = 0.5;
    group.add(pole);
    const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), this.std(COLORS.frameBrass, { rough: 0.35, metal: 0.6 }));
    cap.position.y = 1.02;
    group.add(cap);
    const cloth = new THREE.Shape();
    cloth.moveTo(0, 0);
    cloth.lineTo(0.46, -0.1);
    cloth.lineTo(0.4, -0.24);
    cloth.lineTo(0.46, -0.4);
    cloth.lineTo(0, -0.5);
    cloth.lineTo(0, 0);
    const flag = new THREE.Mesh(new THREE.ShapeGeometry(cloth), this.std(COLORS.bannerRed, { rough: 0.75, flat: false }));
    (flag.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    flag.position.set(0.04, 0.92, 0);
    group.add(flag);
    return this.setShadow(group, true, false);
  }

  // === Towers & traps =========================================================

  private towerArcher(): THREE.Object3D {
    const g = new THREE.Group();
    const wood = this.std(COLORS.frameWood, { rough: 0.75 });
    const woodDark = this.std(COLORS.frameWoodDark, { rough: 0.8 });

    const base = new THREE.Mesh(this.slabGeo(0.74, 0.74, 0.18, 0.06, true), woodDark);
    base.position.y = 0.18;
    g.add(base);

    const body = new THREE.Mesh(
      this.lathe([[0, 0], [0.3, 0], [0.27, 0.08], [0.22, 0.58], [0.27, 0.66], [0, 0.66]], 10),
      wood,
    );
    body.position.y = 0.18;
    g.add(body);

    const platform = new THREE.Mesh(this.slabGeo(0.56, 0.56, 0.1, 0.05, true), woodDark);
    platform.position.y = 0.92;
    g.add(platform);

    // Rotating turret (code aims it in M4). Faces +Z.
    const turret = new THREE.Group();
    turret.name = 'Turret';
    turret.position.y = 0.98;
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.1, 10), this.std(COLORS.iron, { rough: 0.5, metal: 0.4 }));
    pivot.position.y = 0.05;
    turret.add(pivot);
    const stock = new THREE.Mesh(this.slabGeo(0.14, 0.4, 0.1, 0.03, true), wood);
    stock.position.set(0, 0.18, 0.02);
    turret.add(stock);
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 6), woodDark);
    bow.rotation.z = Math.PI / 2;
    bow.position.set(0, 0.16, 0.2);
    turret.add(bow);
    const bolt = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.24, 6), this.std(COLORS.brass, { rough: 0.4, metal: 0.5 }));
    bolt.rotation.x = Math.PI / 2;
    bolt.position.set(0, 0.16, 0.32);
    turret.add(bolt);
    g.add(turret);

    return this.setShadow(g, true, false);
  }

  private towerHarvester(): THREE.Object3D {
    const g = new THREE.Group();
    const wood = this.std(COLORS.frameWood, { rough: 0.75 });
    const brass = this.std(COLORS.brass, { rough: 0.4, metal: 0.5 });

    const base = new THREE.Mesh(this.slabGeo(0.74, 0.74, 0.18, 0.06, true), this.std(COLORS.frameWoodDark, { rough: 0.8 }));
    base.position.y = 0.18;
    g.add(base);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      this.std(COLORS.crystalGold, { emissive: COLORS.crystalGoldDeep, emissiveIntensity: 0.85, rough: 0.2 }),
    );
    crystal.scale.set(1, 1.5, 1);
    crystal.position.y = 0.42;
    g.add(crystal);

    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.82, 6), wood);
      leg.position.set(sx * 0.28, 0.59, sz * 0.28);
      g.add(leg);
    }

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 16), brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.98;
    g.add(ring);

    // Spinning auger (idles in M3, works in M4).
    const drill = new THREE.Group();
    drill.name = 'Drill';
    drill.position.y = 0.92;
    const auger = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 7), brass);
    auger.rotation.x = Math.PI;
    auger.position.y = -0.12;
    drill.add(auger);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 8), this.std(COLORS.iron, { rough: 0.5, metal: 0.4 }));
    cap.position.y = 0.16;
    drill.add(cap);
    g.add(drill);

    const gear = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.04, 6, 10), brass);
    gear.position.set(0.31, 0.7, 0);
    gear.rotation.y = Math.PI / 2;
    g.add(gear);

    return this.setShadow(g, true, false);
  }

  private towerLumberMill(): THREE.Object3D {
    const g = new THREE.Group();
    const wood = this.std(COLORS.frameWood, { rough: 0.75 });
    const woodDark = this.std(COLORS.frameWoodDark, { rough: 0.8 });
    const log = this.std(COLORS.woodLog, { rough: 0.85 });
    const logDark = this.std(COLORS.woodLogDark, { rough: 0.85 });
    const amber = this.std(COLORS.woodAmber, { emissive: COLORS.woodAmber, emissiveIntensity: 0.4, rough: 0.3 });

    const base = new THREE.Mesh(this.slabGeo(0.74, 0.74, 0.18, 0.06, true), woodDark);
    base.position.y = 0.18;
    g.add(base);

    // A stacked log pile — the "resource" read, parallel to the harvester's crystal.
    const logGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.5, 8);
    for (const [ox, oy, oz, rz] of [
      [-0.14, 0.42, 0, Math.PI / 2],
      [0.14, 0.42, 0, Math.PI / 2],
      [0, 0.62, 0.02, Math.PI / 2],
    ] as const) {
      const l = new THREE.Mesh(logGeo, ox === 0 && oz === 0.02 ? logDark : log);
      l.rotation.z = rz;
      l.position.set(ox, oy, oz);
      g.add(l);
    }
    for (const [ox, oz] of [[-0.14, 0.25], [0.14, 0.25], [0, -0.23]] as const) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 10), amber);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(ox, 0.42, oz);
      g.add(ring);
    }

    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.82, 6), wood);
      leg.position.set(sx * 0.28, 0.59, sz * 0.28);
      g.add(leg);
    }

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 16), this.std(COLORS.brass, { rough: 0.4, metal: 0.5 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.98;
    g.add(ring);

    // Spinning circular saw blade (named 'Drill' so Tower.ts's idle-spin animation applies as-is).
    const drill = new THREE.Group();
    drill.name = 'Drill';
    drill.position.set(0, 0.92, 0.28);
    const blade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.04, 10),
      this.std(COLORS.iron, { rough: 0.35, metal: 0.6 }),
    );
    blade.rotation.x = Math.PI / 2;
    drill.add(blade);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 8), this.std(COLORS.brass, { rough: 0.4, metal: 0.5 }));
    hub.rotation.x = Math.PI / 2;
    drill.add(hub);
    g.add(drill);

    return this.setShadow(g, true, false);
  }

  private towerQuarry(): THREE.Object3D {
    const g = new THREE.Group();
    const wood = this.std(COLORS.frameWood, { rough: 0.75 });
    const woodDark = this.std(COLORS.frameWoodDark, { rough: 0.8 });
    const iron = this.std(COLORS.iron, { rough: 0.5, metal: 0.4 });
    const ore = this.std(COLORS.oreRock, { rough: 0.75 });
    const glint = this.std(COLORS.oreGlint, { emissive: COLORS.oreGlint, emissiveIntensity: 0.5, rough: 0.25, metal: 0.6 });

    const base = new THREE.Mesh(this.slabGeo(0.74, 0.74, 0.18, 0.06, true), woodDark);
    base.position.y = 0.18;
    g.add(base);

    // A cluster of raw ore chunks — the "resource" read, parallel to the harvester's crystal.
    for (const [ox, oy, oz, s, rot] of [
      [-0.1, 0.44, 0.02, 0.19, 0.4],
      [0.11, 0.4, -0.05, 0.15, 1.1],
      [0, 0.58, 0.04, 0.13, 2.2],
    ] as const) {
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), ore);
      rock.position.set(ox, oy, oz);
      rock.rotation.set(rot, rot * 0.7, 0);
      g.add(rock);
      const vein = new THREE.Mesh(new THREE.IcosahedronGeometry(s * 0.32, 0), glint);
      vein.position.set(ox + s * 0.35, oy + s * 0.25, oz + s * 0.3);
      g.add(vein);
    }

    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.82, 6), wood);
      leg.position.set(sx * 0.28, 0.59, sz * 0.28);
      g.add(leg);
    }

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 16), this.std(COLORS.brass, { rough: 0.4, metal: 0.5 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.98;
    g.add(ring);

    // Spinning mining auger (named 'Drill' so Tower.ts's idle-spin animation applies as-is).
    const drill = new THREE.Group();
    drill.name = 'Drill';
    drill.position.y = 0.92;
    const auger = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 7), iron);
    auger.rotation.x = Math.PI;
    auger.position.y = -0.12;
    drill.add(auger);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 8), this.std(COLORS.brass, { rough: 0.4, metal: 0.5 }));
    cap.position.y = 0.16;
    drill.add(cap);
    g.add(drill);

    return this.setShadow(g, true, false);
  }

  private towerCannon(): THREE.Object3D {
    const g = new THREE.Group();
    const wood = this.std(COLORS.frameWood, { rough: 0.75 });
    const iron = this.std(COLORS.iron, { rough: 0.5, metal: 0.5 });
    const ironDark = this.std(COLORS.ironDark, { rough: 0.6, metal: 0.4 });

    const carriage = new THREE.Mesh(this.slabGeo(0.8, 0.58, 0.2, 0.06, true), wood);
    carriage.position.y = 0.26;
    g.add(carriage);

    for (const sx of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 8, 14), ironDark);
      wheel.position.set(sx * 0.36, 0.2, 0);
      g.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8), iron);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(sx * 0.36, 0.2, 0);
      g.add(hub);
    }

    // Tilting barrel (aims + recoils in M4). Faces +Z.
    const barrel = new THREE.Group();
    barrel.name = 'Barrel';
    barrel.position.set(0, 0.52, -0.02);
    barrel.rotation.x = -0.3;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.82, 12), iron);
    tube.rotation.x = Math.PI / 2;
    tube.position.z = 0.28;
    barrel.add(tube);
    const bandRing = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 14), this.std(COLORS.brass, { rough: 0.4, metal: 0.5 }));
    bandRing.position.z = 0.62;
    barrel.add(bandRing);
    g.add(barrel);

    const ballPositions: Array<[number, number, number]> = [
      [-0.26, 0.42, -0.16],
      [-0.14, 0.42, -0.18],
      [-0.2, 0.52, -0.12],
    ];
    for (const [x, y, z] of ballPositions) {
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), ironDark);
      ball.position.set(x, y, z);
      g.add(ball);
    }

    return this.setShadow(g, true, false);
  }

  private trapFrost(): THREE.Object3D {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.12, 18), this.std(COLORS.pathStoneDark, { rough: 0.9 }));
    plate.position.y = 0.06;
    g.add(plate);

    const rune = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.035, 8, 24),
      this.std(COLORS.frost, { emissive: COLORS.rune, emissiveIntensity: 0.9, rough: 0.3 }),
    );
    rune.rotation.x = Math.PI / 2;
    rune.position.y = 0.13;
    rune.name = 'Rune';
    g.add(rune);

    // Ice spikes rise on trigger (M4); kept as a named node.
    const spikes = new THREE.Group();
    spikes.name = 'Spikes';
    spikes.position.y = 0.12;
    const ice = this.std(COLORS.frost, { emissive: COLORS.frostDeep, emissiveIntensity: 0.6, rough: 0.2 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.07, 0), ice);
      sp.scale.set(0.7, 1.7, 0.7);
      sp.position.set(Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3);
      spikes.add(sp);
    }
    g.add(spikes);

    return this.setShadow(g, true, false);
  }

  private trapSpike(): THREE.Object3D {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(this.slabGeo(0.82, 0.82, 0.14, 0.05, true), this.std(COLORS.pathStone, { rough: 0.9 }));
    plate.position.y = 0.14;
    g.add(plate);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 6, 4), this.std(COLORS.ironDark, { rough: 0.6, metal: 0.4 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.15;
    g.add(rim);

    const spikes = new THREE.Group();
    spikes.name = 'Spikes';
    spikes.position.y = 0.12;
    const iron = this.std(COLORS.iron, { rough: 0.5, metal: 0.5 });
    for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18], [0, 0]] as const) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), iron);
      sp.position.set(x, 0.06, z);
      spikes.add(sp);
    }
    g.add(spikes);

    return this.setShadow(g, true, false);
  }

  // === Enemies ================================================================

  private enemyGoblin(): THREE.Object3D {
    const g = new THREE.Group();
    const skin = this.std(COLORS.goblinSkin, { rough: 0.8 });
    const skinDk = this.std(COLORS.goblinSkinDk, { rough: 0.8 });

    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), skin);
    body.scale.set(1, 1.2, 0.9);
    body.position.y = 0.3;
    g.add(body);

    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), skin);
    head.position.y = 0.56;
    g.add(head);

    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 5), skinDk);
      ear.position.set(sx * 0.15, 0.6, -0.02);
      ear.rotation.z = sx * -0.9;
      g.add(ear);
      const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 0), this.std(COLORS.eyeDark, { rough: 0.4 }));
      eye.position.set(sx * 0.06, 0.58, 0.13);
      g.add(eye);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.18, 6), skinDk);
      leg.position.set(sx * 0.09, 0.09, 0);
      g.add(leg);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.22, 6), skin);
      arm.position.set(sx * 0.22, 0.34, 0.02);
      arm.rotation.z = sx * 0.5;
      g.add(arm);
    }

    // Dagger in the right hand.
    const dagger = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.22, 4), this.std(COLORS.iron, { rough: 0.4, metal: 0.5 }));
    dagger.position.set(0.3, 0.44, 0.06);
    dagger.rotation.x = Math.PI / 2;
    g.add(dagger);

    return this.setShadow(g, true, false);
  }

  private enemyGolem(): THREE.Object3D {
    const g = new THREE.Group();
    const rock = this.std(COLORS.orcRock, { rough: 0.95 });
    const rockDk = this.std(COLORS.orcRockDk, { rough: 0.95 });

    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.3, 6), rockDk);
      leg.position.set(sx * 0.2, 0.15, 0);
      g.add(leg);
    }

    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), rock);
    body.scale.set(1.1, 1.15, 1);
    body.position.y = 0.8;
    g.add(body);

    for (const sx of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 0), rock);
      shoulder.position.set(sx * 0.5, 0.95, 0);
      g.add(shoulder);
      const fist = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), rockDk);
      fist.position.set(sx * 0.56, 0.42, 0.05);
      g.add(fist);
    }

    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), rock);
    head.position.y = 1.28;
    g.add(head);

    // Glowing rune cracks.
    const rune = this.std(COLORS.orcRune, { emissive: COLORS.orcRune, emissiveIntensity: 0.8, rough: 0.5 });
    for (const [x, y, z] of [[-0.1, 0.9, 0.44], [0.14, 0.72, 0.42], [0, 1.1, 0.36]] as const) {
      const crack = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), rune);
      crack.scale.set(1.4, 0.5, 0.5);
      crack.position.set(x, y, z);
      g.add(crack);
    }

    return this.setShadow(g, true, false);
  }

  private enemyDrone(): THREE.Object3D {
    const g = new THREE.Group();
    const metal = this.std(COLORS.droneBody, { rough: 0.45, metal: 0.6 });
    const dark = this.std(COLORS.droneDark, { rough: 0.5, metal: 0.4 });

    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), metal);
    body.scale.set(1.1, 0.85, 1.1);
    body.position.y = 0.28;
    g.add(body);

    const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.08, 0), this.std(COLORS.droneEye, { emissive: COLORS.droneEye, emissiveIntensity: 0.9, rough: 0.3 }));
    eye.position.set(0, 0.28, 0.2);
    g.add(eye);

    // Spinning rotor (M4 animates the named node).
    const rotor = new THREE.Group();
    rotor.name = 'Rotor';
    rotor.position.y = 0.46;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8), dark);
    rotor.add(hub);
    for (let i = 0; i < 2; i++) {
      const blade = new THREE.Mesh(this.slabGeo(0.44, 0.08, 0.02, 0.02, false), dark);
      blade.position.y = 0.02;
      blade.rotation.y = i * (Math.PI / 2);
      rotor.add(blade);
    }
    g.add(rotor);

    // Little landing prongs.
    for (const sx of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.14, 5), dark);
      prong.rotation.x = Math.PI;
      prong.position.set(sx * 0.12, 0.06, 0);
      g.add(prong);
    }

    return this.setShadow(g, true, false);
  }

  private enemySprite(): THREE.Object3D {
    const g = new THREE.Group();
    const chitin = this.std(COLORS.spriteChitin, { rough: 0.5, metal: 0.2 });
    const chitinDk = this.std(COLORS.spriteChitinDk, { rough: 0.6, metal: 0.2 });

    // Domed carapace — a squashed faceted shell.
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), chitin);
    shell.scale.set(1.3, 0.72, 1.55);
    shell.position.y = 0.2;
    g.add(shell);

    // Head nub + mandibles up front (+Z is forward).
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), chitinDk);
    head.position.set(0, 0.15, 0.26);
    g.add(head);
    for (const sx of [-1, 1]) {
      const mand = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.13, 4), chitinDk);
      mand.position.set(sx * 0.06, 0.13, 0.36);
      mand.rotation.set(Math.PI / 2 - 0.35, 0, sx * 0.4);
      g.add(mand);
    }

    // Glowing gem set into the back.
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.08, 0),
      this.std(COLORS.spriteGlow, { emissive: COLORS.spriteGlow, emissiveIntensity: 0.95, rough: 0.3 }),
    );
    gem.scale.set(1, 1.3, 1);
    gem.position.set(0, 0.33, -0.03);
    g.add(gem);

    // Six little legs splayed out.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 0, 1]) {
        const leg = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.17, 4), chitinDk);
        leg.position.set(sx * 0.24, 0.08, sz * 0.15);
        leg.rotation.z = sx * 1.15;
        g.add(leg);
      }
    }

    return this.setShadow(g, true, false);
  }

  private enemyBrute(): THREE.Object3D {
    const g = new THREE.Group();
    const skin = this.std(COLORS.bruteSkin, { rough: 0.85 });
    const skinDk = this.std(COLORS.bruteSkinDk, { rough: 0.85 });

    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.34, 6), skinDk);
      leg.position.set(sx * 0.16, 0.17, 0);
      g.add(leg);
    }

    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), skin);
    body.scale.set(1.2, 1.1, 1.0);
    body.position.y = 0.7;
    g.add(body);
    const belly = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), skin);
    belly.scale.set(1.1, 0.9, 1.0);
    belly.position.set(0, 0.5, 0.12);
    g.add(belly);

    for (const sx of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), skin);
      shoulder.position.set(sx * 0.42, 0.82, 0);
      g.add(shoulder);
    }

    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), skin);
    head.position.y = 1.0;
    g.add(head);
    for (const sx of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 4), this.std(COLORS.bruteTusk, { rough: 0.6 }));
      tusk.position.set(sx * 0.06, 0.93, 0.12);
      tusk.rotation.x = -0.35;
      g.add(tusk);
      const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.025, 0), this.std(COLORS.eyeDark, { rough: 0.4 }));
      eye.position.set(sx * 0.05, 1.03, 0.13);
      g.add(eye);
    }

    // Left fist, and a right arm hoisting a stone club.
    const fist = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), skinDk);
    fist.position.set(-0.48, 0.42, 0.06);
    g.add(fist);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.4, 6), skin);
    arm.position.set(0.5, 0.62, 0.1);
    arm.rotation.z = 0.45;
    g.add(arm);
    const club = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.5, 6), this.std(COLORS.treeTrunk, { rough: 0.9 }));
    club.add(handle);
    const clubHead = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), this.std(COLORS.rock, { rough: 0.95 }));
    clubHead.position.y = 0.3;
    club.add(clubHead);
    club.position.set(0.64, 0.74, 0.12);
    club.rotation.z = 0.55;
    g.add(club);

    return this.setShadow(g, true, false);
  }

  private enemyWraith(): THREE.Object3D {
    const g = new THREE.Group();
    const cloak = this.std(COLORS.wraithCloak, { rough: 0.7, flat: false });
    const cloakDk = this.std(COLORS.wraithCloakDk, { rough: 0.7, flat: false });

    // Tapering shroud — wide at the cowl, wisping to a point at the tail (no legs; it floats).
    const body = new THREE.Mesh(
      this.lathe([[0, 0], [0.07, 0.06], [0.17, 0.22], [0.24, 0.5], [0.2, 0.72], [0.12, 0.86], [0, 0.9]], 14),
      cloak,
    );
    g.add(body);

    // Hood cowl.
    const hood = new THREE.Mesh(
      this.lathe([[0, 0.9], [0.16, 0.82], [0.21, 0.66], [0.11, 0.6], [0, 0.62]], 14),
      cloakDk,
    );
    g.add(hood);

    // Dark face void with two glowing eyes (+Z forward).
    const face = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), this.std(COLORS.eyeDark, { rough: 0.5 }));
    face.scale.set(1, 1.1, 0.7);
    face.position.set(0, 0.74, 0.09);
    g.add(face);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.03, 0),
        this.std(COLORS.wraithGlow, { emissive: COLORS.wraithGlow, emissiveIntensity: 1.0, rough: 0.3 }),
      );
      eye.position.set(sx * 0.05, 0.76, 0.16);
      g.add(eye);
    }

    // Tattered arms trailing clawed wisps.
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.4, 5), cloak);
      arm.position.set(sx * 0.24, 0.5, 0.05);
      arm.rotation.set(0.2, 0, sx * 0.5);
      g.add(arm);
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.15, 4), cloakDk);
      claw.position.set(sx * 0.34, 0.31, 0.08);
      claw.rotation.z = sx * 0.6;
      g.add(claw);
    }

    return this.setShadow(g, true, false);
  }

  // === Projectiles ============================================================

  private projArrow(): THREE.Object3D {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.32, 6), this.std(COLORS.treeTrunk, { rough: 0.7 }));
    shaft.rotation.x = Math.PI / 2;
    g.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 6), this.std(COLORS.arrowGlow, { emissive: COLORS.arrowGlow, emissiveIntensity: 1.1, rough: 0.3 }));
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.22;
    g.add(tip);
    for (const sx of [-1, 1]) {
      const fletch = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 4), this.std(COLORS.string, { rough: 0.7 }));
      fletch.rotation.x = -Math.PI / 2;
      fletch.position.set(sx * 0.03, 0, -0.16);
      g.add(fletch);
    }
    return this.setShadow(g, false, false);
  }

  private projCannonball(): THREE.Object3D {
    const g = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), this.std(COLORS.ironDark, { rough: 0.5, metal: 0.5 }));
    g.add(ball);
    return this.setShadow(g, true, false);
  }

  private projIceShard(): THREE.Object3D {
    const g = new THREE.Group();
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), this.std(COLORS.iceGlow, { emissive: COLORS.iceGlow, emissiveIntensity: 0.9, rough: 0.2 }));
    shard.scale.set(0.7, 0.7, 2.4);
    g.add(shard);
    return this.setShadow(g, false, false);
  }

  /** Faceted "unknown asset" gem — used only for keys without a build yet (later milestones). */
  private unknown(): THREE.Object3D {
    const group = new THREE.Group();
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), this.std(0xd14fd1, { emissive: 0x611f61, emissiveIntensity: 0.5, rough: 0.4 }));
    gem.position.y = 0.4;
    group.add(gem);
    return this.setShadow(group, true, false);
  }
}
