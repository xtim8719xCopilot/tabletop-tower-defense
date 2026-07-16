import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { IS_TOUCH } from '../core/Device';

/**
 * A cheap single-pass tilt-shift + vignette. Blur strength ramps with vertical distance from a
 * horizontal focus band (selling the "tiny diorama" look), and the corners are gently darkened.
 */
const TiltShiftShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uAmount: { value: 3.2 },
    uFocus: { value: 0.58 },
    uAperture: { value: 0.16 },
    uVignette: { value: 0.72 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uAmount;
    uniform float uFocus;
    uniform float uAperture;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      float d = abs(vUv.y - uFocus);
      float b = clamp((d - uAperture) * 2.2, 0.0, 1.0);
      vec2 texel = (b * uAmount) / uResolution;

      vec3 col = texture2D(tDiffuse, vUv).rgb;
      col += texture2D(tDiffuse, vUv + vec2( 1.0,  0.0) * texel).rgb;
      col += texture2D(tDiffuse, vUv + vec2(-1.0,  0.0) * texel).rgb;
      col += texture2D(tDiffuse, vUv + vec2( 0.0,  1.0) * texel).rgb;
      col += texture2D(tDiffuse, vUv + vec2( 0.0, -1.0) * texel).rgb;
      col += texture2D(tDiffuse, vUv + vec2( 0.7,  0.7) * texel).rgb;
      col += texture2D(tDiffuse, vUv + vec2(-0.7,  0.7) * texel).rgb;
      col += texture2D(tDiffuse, vUv + vec2( 0.7, -0.7) * texel).rgb;
      col += texture2D(tDiffuse, vUv + vec2(-0.7, -0.7) * texel).rgb;
      col /= 9.0;

      float vig = smoothstep(0.9, 0.25, length(vUv - 0.5));
      col *= mix(1.0, vig, uVignette);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

/**
 * PostFX — the post-processing stack: scene render → unit outline → selective bloom (emissive
 * glow) → tilt-shift + vignette → tone-mapped output. It is built lazily on first render (needs
 * the camera) and wrapped in a guard: if anything goes wrong it disables itself so the game falls
 * back to a plain render rather than showing a black screen.
 */
export class PostFX {
  enabled = true;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private composer: EffectComposer | null = null;
  private outline: OutlinePass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private tilt: ShaderPass | null = null;
  private targets: THREE.Object3D[] = [];
  private failed = false;
  private readonly bloomScale = IS_TOUCH ? 0.5 : 1;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    this.renderer = renderer;
    this.scene = scene;
  }

  setTargets(objects: THREE.Object3D[]): void {
    this.targets = objects;
  }

  private build(camera: THREE.Camera): void {
    const size = this.renderer.getSize(new THREE.Vector2());
    const pr = this.renderer.getPixelRatio();

    const composer = new EffectComposer(this.renderer);
    composer.setPixelRatio(pr);
    composer.setSize(size.x, size.y);
    composer.addPass(new RenderPass(this.scene, camera));

    const outline = new OutlinePass(new THREE.Vector2(size.x, size.y), this.scene, camera);
    outline.edgeStrength = 2.6;
    outline.edgeThickness = 1.0;
    outline.edgeGlow = 0.0;
    outline.visibleEdgeColor.set('#241708');
    outline.hiddenEdgeColor.set('#241708');
    composer.addPass(outline);

    // Bloom's multi-pass blur chain is the priciest step; on touch it runs at half the internal
    // resolution (a small, hard-to-notice softness) to keep frame time in check on phone GPUs.
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.x * this.bloomScale, size.y * this.bloomScale), 0.5, 0.6, 0.82);
    composer.addPass(bloom);

    const tilt = new ShaderPass(TiltShiftShader);
    tilt.uniforms.uResolution.value.set(size.x * pr, size.y * pr);
    composer.addPass(tilt);

    composer.addPass(new OutputPass());

    this.composer = composer;
    this.outline = outline;
    this.bloom = bloom;
    this.tilt = tilt;
  }

  /** Render the scene through the stack. Returns false if it failed and the caller should fall back. */
  render(camera: THREE.Camera): boolean {
    if (this.failed) return false;
    try {
      if (!this.composer) this.build(camera);
      if (this.outline) this.outline.selectedObjects = this.targets;
      this.composer!.render();
      return true;
    } catch (err) {
      console.warn('PostFX disabled (render failed):', err);
      this.failed = true;
      this.enabled = false;
      return false;
    }
  }

  setSize(cssWidth: number, cssHeight: number): void {
    if (!this.composer) return;
    const pr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(cssWidth, cssHeight);
    this.outline?.setSize(cssWidth, cssHeight);
    this.bloom?.setSize(cssWidth * this.bloomScale, cssHeight * this.bloomScale);
    this.tilt?.uniforms.uResolution.value.set(cssWidth * pr, cssHeight * pr);
  }
}
