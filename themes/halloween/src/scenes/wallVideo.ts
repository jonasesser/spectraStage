/**
 * An uploaded video (e.g. made with Kling: a creature breaking out of a plaster wall) played once
 * on the main wall, in step with the show clock – every projector PC has it loaded ahead.
 */
import * as THREE from 'three';
import type { SceneModule } from '@spectrastage/engine';

/*
 * Keys: 0 = none, 1 = green screen (green cut out, soft edge, no green fringe), 2 = black is
 * see-through (light adds onto the scene – e.g. particles or a logo on black).
 * uOver = 1: played in over the running scene – output with premultiplied alpha.
 */
const FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec4 uFit; // scale xy, offset xy (picture uv -> video uv)
uniform float uA;
uniform float uKey;
uniform float uOver;
varying vec2 vUv;
void main() {
  vec2 uv = vUv * uFit.xy + uFit.zw;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    gl_FragColor = uOver > 0.5 ? vec4(0.0) : vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec3 c = texture2D(map, uv).rgb;
  float a = 1.0;
  if (uKey > 0.5 && uKey < 1.5) {
    // how much greener than the other two channels
    float g = c.g - max(c.r, c.b);
    a = 1.0 - smoothstep(0.06, 0.22, g);
    // spill: no green fringe on the edges
    c.g = min(c.g, max(c.r, c.b) + 0.04);
    c *= a;
  } else if (uKey > 1.5) {
    // black = no light: brightness is the coverage (premultiplied, the colour stays)
    a = max(c.r, max(c.g, c.b));
  }
  if (uOver > 0.5) gl_FragColor = vec4(c * uA, a * uA);
  else gl_FragColor = vec4(c * uA, 1.0);
}
`;

export const wallVideoScene: SceneModule = {
  id: 'wallVideo',
  create: (ctx) => {
    let params = ctx.params;
    let w = ctx.width;
    let h = ctx.height;
    const video = document.createElement('video');
    video.playsInline = true;
    video.preload = 'auto';
    video.muted = true;
    let src: string | null = null;
    let wantSound = false;
    const tex = new THREE.VideoTexture(video);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: tex },
        uFit: { value: new THREE.Vector4(1, 1, 0, 0) },
        uA: { value: 0 },
        uKey: { value: 0 },
        uOver: { value: ctx.transparent ? 1 : 0 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    let playing: Promise<void> | null = null;
    return {
      render: (target, f) => {
        const r = ctx.renderer;
        const id = String(params.video ?? '');
        const url = id ? (ctx.videos?.url(id) ?? null) : null;
        if (url && url !== src) {
          src = url;
          video.src = url;
          video.load();
        }
        wantSound = params.sound !== false;
        const t = f.time;
        const ready = video.readyState >= 2 && Number.isFinite(video.duration);
        const dur = ready ? video.duration : 0;
        if (ready) {
          if (t < 0 || t >= dur) {
            if (!video.paused) video.pause();
            if (t < 0 && video.currentTime !== 0) video.currentTime = 0;
          } else {
            if (Math.abs(video.currentTime - t) > 0.3) video.currentTime = t;
            if (video.paused && !playing) {
              video.muted = !wantSound;
              playing = video
                .play()
                .catch(() => {
                  // sound not allowed here (no click on this PC yet): play silently
                  video.muted = true;
                  return video.play().catch(() => undefined);
                })
                .finally(() => (playing = null));
            }
          }
        }
        // fit the video into the wall picture
        const va = ready && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9;
        const ta = w / h;
        const fit = String(params.fit ?? 'cover');
        const u = mat.uniforms.uFit!.value as THREE.Vector4;
        if (fit === 'stretch') u.set(1, 1, 0, 0);
        else if ((fit === 'cover') === ta > va) {
          // video taller than needed (cover) / narrower (contain): scale v
          const k = va / ta;
          u.set(1, k, 0, (1 - k) / 2);
        } else {
          const k = ta / va;
          u.set(k, 1, (1 - k) / 2, 0);
        }
        // read-only diagnostics (end-to-end test / support)
        (globalThis as Record<string, unknown>).__ssVideo = { id, ready: video.readyState, t, dur };
        const fadeIn = Math.min(1, Math.max(0, t / 0.6));
        const fadeOut = dur ? Math.min(1, Math.max(0, (dur - t) / 0.8)) : 1;
        mat.uniforms.uA!.value = ready ? fadeIn * fadeOut : 0;
        const key = String(params.key ?? 'none');
        mat.uniforms.uKey!.value = key === 'green' ? 1 : key === 'black' ? 2 : 0;
        r.setRenderTarget(target);
        r.setClearColor(0x000000, ctx.transparent ? 0 : 1);
        r.clear(true, true, false);
        if (ready) r.render(scene, cam);
      },
      resize: (nw, nh) => {
        w = nw;
        h = nh;
      },
      setParams: (p) => {
        params = p;
      },
      dispose: () => {
        video.pause();
        video.removeAttribute('src');
        video.load();
        tex.dispose();
        mat.dispose();
        quad.geometry.dispose();
      },
    };
  },
};
