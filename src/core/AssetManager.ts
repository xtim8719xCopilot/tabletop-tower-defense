import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ASSET_REGISTRY, type AssetEntry } from '../config/AssetRegistry';
import { ProceduralFactory } from './ProceduralFactory';

/**
 * AssetManager — resolves an asset `key` to a Three.js Object3D.
 *
 * For each key it first probes for a real GLB (a HEAD request keeps the console clean when the
 * file is absent). If found, the GLB is loaded, shadow-flagged, scaled to its target height and
 * anchored to the ground, then wrapped in a Group so callers can freely position the wrapper.
 * If absent, it builds a procedural stylized fallback. Either way the template is cached and
 * `instance()` returns a lightweight clone (shared geometry + materials).
 *
 * Dropping a Trellis export into public/assets/models/<key>.glb makes it appear automatically on
 * the next load — no code change required.
 */
export class AssetManager {
  private readonly templates = new Map<string, THREE.Object3D>();
  private readonly loading = new Map<string, Promise<void>>();
  private readonly loader = new GLTFLoader();
  private readonly factory: ProceduralFactory;

  constructor(factory: ProceduralFactory = new ProceduralFactory()) {
    this.factory = factory;
  }

  /** Ensure a set of keys are resolved and cached. */
  async preload(keys: string[]): Promise<void> {
    await Promise.all(keys.map((k) => this.ensure(k)));
  }

  private ensure(key: string): Promise<void> {
    if (this.templates.has(key)) return Promise.resolve();
    let p = this.loading.get(key);
    if (!p) {
      p = this.resolveTemplate(key);
      this.loading.set(key, p);
    }
    return p;
  }

  private async resolveTemplate(key: string): Promise<void> {
    const entry: AssetEntry | undefined = ASSET_REGISTRY[key];
    let obj: THREE.Object3D | null = null;

    if (entry?.glb) {
      const url = import.meta.env.BASE_URL + entry.glb;
      try {
        const head = await fetch(url, { method: 'HEAD' });
        if (head.ok) {
          const gltf = await this.loader.loadAsync(url);
          obj = this.normalizeImported(gltf.scene, entry);
        }
      } catch {
        /* network / parse failure → procedural fallback below */
      }
    }

    if (!obj) obj = this.factory.build(key);
    this.templates.set(key, obj);
  }

  /** Scale to targetHeight, drop to the ground, shadow-flag, and wrap for free positioning. */
  private normalizeImported(scene: THREE.Object3D, entry: AssetEntry): THREE.Object3D {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });

    let box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    if (entry.targetHeight && size.y > 1e-4) {
      scene.scale.multiplyScalar(entry.targetHeight / size.y);
      scene.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(scene);
    }
    if (entry.anchorBottom) scene.position.y -= box.min.y;

    const wrapper = new THREE.Group();
    wrapper.add(scene);
    return wrapper;
  }

  /** Clone a preloaded template. Throws if the key was never preloaded/resolved. */
  instance(key: string): THREE.Object3D {
    const t = this.templates.get(key);
    if (!t) throw new Error(`AssetManager: '${key}' is not loaded — call preload([...]) first`);
    return t.clone(true);
  }

  /** Convenience async accessor that resolves then clones. */
  async get(key: string): Promise<THREE.Object3D> {
    await this.ensure(key);
    return this.instance(key);
  }
}
