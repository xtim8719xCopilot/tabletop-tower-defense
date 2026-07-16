import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BOARD_HALF, COLORS } from '../config/GameConfig';
import { PostFX } from '../effects/PostFX';
import { IS_TOUCH } from './Device';

/**
 * Renderer — owns the WebGLRenderer, the scene, its lighting, environment and background.
 * The camera lives in the CameraRig; render(camera) draws the scene from it.
 *
 * The look aims for a warm, cartoon-tabletop feel: ACES tone mapping, soft PCF shadows, a
 * three-point light setup (cool sky fill + warm key + rim), and a subtle IBL from
 * RoomEnvironment so the stylized PBR materials catch believable highlights.
 */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly domElement: HTMLCanvasElement;

  private readonly container: HTMLElement;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly postFX: PostFX;

  constructor(container: HTMLElement) {
    this.container = container;

    // A phone/tablet GPU can't sustain MSAA + a 2048² shadow map + full-res post-processing at a
    // playable frame rate, so touch devices get a lighter tier: capped pixel ratio, no MSAA (the
    // outline/bloom passes already soften edges), and a smaller shadow map (configureShadow below).
    this.renderer = new THREE.WebGLRenderer({
      antialias: !IS_TOUCH,
      powerPreference: 'high-performance',
      // Keeps the drawing buffer readable so screenshots / a future photo mode can capture a frame.
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_TOUCH ? 1.5 : 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = IS_TOUCH ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.domElement = this.renderer.domElement;
    container.appendChild(this.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this.makeGradientBackground();
    this.scene.fog = new THREE.Fog(COLORS.fog, 34, 70);

    // Image-based lighting for soft, believable material response. Kept dim so it lends form
    // without washing the scene flat — the darker theme leans on the key light and emissive glows.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;

    // --- Lighting rig (moody dusk: low fill, a single warm key, cool rim for silhouettes) -----
    const hemi = new THREE.HemisphereLight(0x9fb6e0, 0x2a2118, 0.3);
    this.scene.add(hemi);

    const ambient = new THREE.AmbientLight(0xffeccc, 0.1);
    this.scene.add(ambient);

    this.keyLight = new THREE.DirectionalLight(0xffe4b0, 1.55);
    this.keyLight.position.set(-9, 16, 8);
    this.keyLight.castShadow = true;
    this.configureShadow(this.keyLight);
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Cool rim/fill from the opposite side to separate silhouettes from the dark board.
    const rim = new THREE.DirectionalLight(0x6f9be6, 0.55);
    rim.position.set(11, 9, -10);
    this.scene.add(rim);

    this.postFX = new PostFX(this.renderer, this.scene);

    this.resize();
  }

  /** Size the key light's shadow frustum to cover the whole board tightly for crisp shadows. */
  private configureShadow(light: THREE.DirectionalLight): void {
    const r = Math.max(BOARD_HALF.x, BOARD_HALF.z) + 3;
    const cam = light.shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 1;
    cam.far = 48;
    light.shadow.mapSize.set(IS_TOUCH ? 1024 : 2048, IS_TOUCH ? 1024 : 2048);
    light.shadow.bias = -0.0004;
    light.shadow.normalBias = 0.02;
    light.target.position.set(0, 0, 0);
  }

  /** A vertical gradient used as a flat scene backdrop. */
  private makeGradientBackground(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#' + new THREE.Color(COLORS.bgTop).getHexString());
    g.addColorStop(1, '#' + new THREE.Color(COLORS.bgBottom).getHexString());
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return; // skip degenerate sizes; a later resize will correct it
    this.renderer.setSize(w, h);
    this.postFX.setSize(w, h);
  }

  /** Objects to draw a toon outline around (the units). */
  setOutlineTargets(objects: THREE.Object3D[]): void {
    this.postFX.setTargets(objects);
  }

  /** Toggle post-processing on/off (perf / preference). Returns the new state. */
  togglePostFX(): boolean {
    this.postFX.enabled = !this.postFX.enabled;
    return this.postFX.enabled;
  }

  /** Current viewport aspect ratio. */
  get aspect(): number {
    return this.container.clientWidth / Math.max(1, this.container.clientHeight);
  }

  render(camera: THREE.Camera): void {
    if (this.postFX.enabled && this.postFX.render(camera)) return;
    this.renderer.render(this.scene, camera);
  }

  dispose(): void {
    this.renderer.dispose();
    this.domElement.remove();
  }
}
