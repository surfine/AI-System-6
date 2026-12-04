// The ClioPaint document model (stack plan P3). The window moved from
// app/features/clio-paint.js into apps/desktop/app/windows/windows/liquid-cover.
// This file is the 1-bit picture itself: the packed bitmap, its tiles, the
// layer snapshots and their copy-on-write history accounting, the selection
// geometry, the original 1-bit glyphs and the 38 dither patterns, and the two
// sketch-read prompts. Pure: a document, a layer or a snapshot goes in, a
// record comes out; no DOM and no window state. window.ts owns the tools, the
// canvas, the gestures and the persistence. Nothing here runs at module load.

export const MAX_LAYERS = 8;

export type BuiltinShapeKind = "circle" | "squircle" | "capsule";

export interface LiquidCoverFBO {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
}

export type CoverBlendMode = "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten";
export type CoverAdjustType = "brightnessContrast" | "hueSaturation" | "blur";
export type CoverPlacementMode = "cover" | "registered" | "free";
export type CoverPictureRole = "background" | "subject" | "layer";

export type MaterialNumericField =
  | "refraction"
  | "dispersion"
  | "lightAngle"
  | "lightIntensity"
  | "splay"
  | "blurRadius"
  | "brightness"
  | "saturation"
  | "shadowFactor"
  | "shadowExpand"
  | "thickness"
  | "tintAlpha"
  | "bodyFactor";

export interface CoverPresetParams {
  refraction: number;
  dispersion: number;
  lightAngle: number;
  lightIntensity: number;
  splay: number;
  blurRadius: number;
  brightness: number;
  saturation: number;
  shadowFactor: number;
  shadowExpand: number;
  thickness: number;
  tintColor: string;
  tintAlpha: number;
  bodyFactor: number;
  magnify?: number | undefined;
  postBlur?: number | undefined;
  fontFamily?: string | undefined;
  fontWeight?: number | undefined;
  layerScope?: string | undefined;
  textLayerMode?: "glass" | "solid" | undefined;
  layerMode?: "glass" | "solid" | undefined;
  adaptiveTitleTint?: boolean | undefined;
}

export interface CoverPreset {
  key: string;
  sampleText?: string | undefined;
  mixValue?: number | undefined;
  desc: string;
  p: CoverPresetParams;
}

export interface MaterialStop {
  value: number;
  key: string;
}

// Any image becomes glass: the alpha channel is the shape mask, fed into the
// same EDT -> SDF -> shader pipeline as text. Flat images with no usable
// alpha (a JPEG logo on white paper) fall back to a luminance mask, so a
// dark-on-light logo works without preparation.
// Built-in shapes are drawn as vector paths at the target resolution on every
// rebuild — no bitmap rescale, so the mask edge stays crisp at any export size.
// "squircle" is the Apple-icon superellipse (|x|^n + |y|^n = 1, n = 5), the
// same family liquid-glass-studio uses for its demo shapes.

export function traceBuiltinShape(
  ctx: CanvasRenderingContext2D,
  kind: BuiltinShapeKind | string | null | undefined,
  h: number,
): void {
  ctx.beginPath();
  if (kind === "circle") {
    ctx.arc(0, 0, h / 2, 0, Math.PI * 2);
  } else if (kind === "capsule") {
    const w = h * 1.9;
    ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
  } else {
    // squircle
    const n = 5,
      a = h / 2,
      SEG = 180;
    for (let i = 0; i <= SEG; i++) {
      const theta = (i / SEG) * Math.PI * 2;
      const ct = Math.cos(theta),
        st = Math.sin(theta);
      const x = Math.sign(ct) * Math.abs(ct) ** (2 / n) * a;
      const y = Math.sign(st) * Math.abs(st) ** (2 / n) * a;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.closePath();
}

export function gaussianWeights(radius: number): number[] {
  const sigma = Math.max(radius / 3, 0.0001);

  const w: number[] = [];
  let sum = 0;
  for (let i = 0; i <= radius; i++) {
    const val = Math.exp((-0.5 * (i * i)) / (sigma * sigma));
    w.push(val);
    sum += i === 0 ? val : val * 2;
  }
  return w.map((x) => x / sum);
}

// ------------------------------------------------------------------
// 2) WebGL2 multi-pass renderer
// ------------------------------------------------------------------
export const VERT =
  "#version 300 es\nin vec2 a_position;\nout vec2 v_uv;\nvoid main(){ v_uv = a_position*0.5+0.5; gl_Position=vec4(a_position,0.0,1.0); }";

export const LAYER_SHADER_CASES = Array.from({ length: MAX_LAYERS - 1 }, (_: unknown, index: number) => {
  const i = index + 1;
  return `  if (idx == ${i}) return texture(u_sdf[${i}], uv - u_sdfOffset[${i}]).r;`;
}).join("\n");

// Liquid merge: layers that share a merge group (u_mergeGroup = index of the
// group's first layer, -1 = not merging) are read as ONE smooth-union field
// (polynomial smin, k in raster px), so nearby glass flows together the way
// MB Liquid Glass's Blob Merge does. Each group is evaluated once per sample
// (at its first layer) and reused. With no groups every layer reads its own
// field and the stack rule below is exactly the previous min/override pair:
// the lowest distance wins, then any later layer covering the point (<= 1px)
// stacks on top — which keeps text-in-shape readable while merging is on.
export const UNION_SD =
  "\nuniform sampler2D u_sdf[" +
  MAX_LAYERS +
  "];\nuniform vec2 u_sdfOffset[" +
  MAX_LAYERS +
  "];\nuniform int u_layerCount;\nuniform int u_layerMode[" +
  MAX_LAYERS +
  "];\nuniform int u_mergeGroup[" +
  MAX_LAYERS +
  "];\nuniform float u_mergeK;\nfloat layerSD(vec2 uv, int idx){\n" +
  LAYER_SHADER_CASES +
  "\n  return texture(u_sdf[0], uv - u_sdfOffset[0]).r;\n}\n" +
  "float smoothMergeH(float a, float b){ return clamp(0.5 + 0.5*(a - b)/u_mergeK, 0.0, 1.0); }\n" +
  "float groupSD(vec2 uv, int g){ float d = 1e5; bool first = true;\n" +
  "  for (int j=0;j<" +
  MAX_LAYERS +
  ";j++){ if (j >= u_layerCount) break; if (u_mergeGroup[j] != g) continue; float v = layerSD(uv, j);\n" +
  "    if (first) { d = v; first = false; } else { float h = smoothMergeH(v, d); d = mix(v, d, h) - u_mergeK*h*(1.0-h); } }\n" +
  "  return d; }\n" +
  "float effSD(vec2 uv, int idx){ int g = u_mergeGroup[idx]; return g < 0 ? layerSD(uv, idx) : groupSD(uv, g); }\n" +
  "float stackSDIdx(vec2 uv, out int idx){ float e[" +
  MAX_LAYERS +
  "]; float d = 1e5; idx = 0;\n" +
  "  for (int i=0;i<" +
  MAX_LAYERS +
  ";i++){ if (i >= u_layerCount) break; int g = u_mergeGroup[i]; float v = g < 0 ? layerSD(uv, i) : (g == i ? groupSD(uv, g) : e[g]); e[i] = v; if (i == 0 || v < d) { d = v; idx = i; } }\n" +
  "  for (int i=1;i<" +
  MAX_LAYERS +
  ";i++){ if (i >= u_layerCount) break; if (e[i] <= 1.0) { d = e[i]; idx = i; } }\n" +
  "  return d; }\n" +
  "float unionSD(vec2 uv){ float d = 1e5;\n" +
  "  for (int i=0;i<" +
  MAX_LAYERS +
  ";i++){ if (i >= u_layerCount) break; int g = u_mergeGroup[i]; if (g >= 0 && g != i) continue; d = min(d, g < 0 ? layerSD(uv, i) : groupSD(uv, g)); }\n" +
  "  return d; }";

// The backdrop pass is the photo only (cover crop, motion zoom/pan). The
// drop shadow is composited in the main pass, outside the glass, so what
// the glass refracts is never darkened.
export const BG_FRAG =
  "#version 300 es\nprecision highp float;\nin vec2 v_uv;\nout vec4 fragColor;\nuniform sampler2D u_image;\nuniform vec2 u_resolution;\nuniform float u_imageAspect;\nuniform float u_bgZoom;\nuniform vec2 u_bgPan;\nvec2 cover(vec2 uv, float ca, float ta){ if (ca>ta){ float s=ta/ca; uv.y=uv.y*s+0.5-0.5*s; } else { float s=ca/ta; uv.x=uv.x*s+0.5-0.5*s; } return uv; }\nvoid main(){\n  vec2 uv = cover(v_uv, u_resolution.x/u_resolution.y, u_imageAspect);\n  uv = (uv - 0.5) / max(u_bgZoom, 0.001) + 0.5 + u_bgPan;\n  fragColor = vec4(texture(u_image, uv).rgb, 1.0);\n}";

export const BLUR_FRAG =
  "#version 300 es\nprecision highp float;\n#define MAX_R 96\nin vec2 v_uv;\nout vec4 fragColor;\nuniform sampler2D u_tex;\nuniform vec2 u_resolution;\nuniform vec2 u_dir;\nuniform int u_radius;\nuniform float u_weights[MAX_R + 1];\nvoid main(){\n  vec2 texel = 1.0/u_resolution;\n  vec4 c = texture(u_tex, v_uv) * u_weights[0];\n  for (int i=1;i<=MAX_R;i++){ if (i>u_radius) break; vec2 o = u_dir*texel*float(i); c += texture(u_tex, v_uv+o)*u_weights[i]; c += texture(u_tex, v_uv-o)*u_weights[i]; }\n  fragColor = c;\n}";

// Liquid surface — a wave field the glass and the cover can lie under.
// The simulation is the height-field scheme of jquery.ripples (Pim
// Schreurs, MIT License; https://github.com/sirxemic/jquery.ripples): two
// float textures ping-pong height (r) and velocity (g); each step pulls a
// cell toward the mean of its four neighbours and damps it, and a drop adds
// a cosine bump. Here it is not a separate effect: the field is one more
// input to the same optical model. Its slope tilts the glass dome before
// Snell's law, its curvature focuses light on the photo (caustics), and a
// crest that faces the light glints. The idea of letting motion feed the
// spectral split comes from liquid-refraction-lab's chromatic-aberration
// layer; here the split grows with the local wave slope instead of the
// pointer's speed, so a still frame exports exactly as it is seen.
// The grid lives in design space (RIPPLE_GRID cells on the long side), so
// preview, 4x export and video read the same field.
//
// RIPPLE_STEP_FRAG and RIPPLE_DROP_FRAG adapt jquery.ripples:
//   Copyright (c) 2017 Pim Schreurs. Permission is hereby granted, free of
//   charge, to any person obtaining a copy of this software and associated
//   documentation files (the "Software"), to deal in the Software without
//   restriction, including without limitation the rights to use, copy,
//   modify, merge, publish, distribute, sublicense, and/or sell copies of
//   the Software, and to permit persons to whom the Software is furnished to
//   do so, subject to the following conditions: The above copyright notice
//   and this permission notice shall be included in all copies or
//   substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS",
//   WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
//   LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
//   PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
//   HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN
//   AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
//   CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
export const RIPPLE_GRID = 384;

export const RIPPLE_STEP_FRAG =
  "#version 300 es\nprecision highp float;\nin vec2 v_uv;\nout vec4 fragColor;\nuniform sampler2D u_state;\nuniform vec2 u_texel;\nuniform float u_damping;\nvoid main(){\n  vec4 s = texture(u_state, v_uv);\n  vec2 dx = vec2(u_texel.x, 0.0); vec2 dy = vec2(0.0, u_texel.y);\n  float avg = (texture(u_state, v_uv - dx).r + texture(u_state, v_uv - dy).r + texture(u_state, v_uv + dx).r + texture(u_state, v_uv + dy).r) * 0.25;\n  s.g += (avg - s.r) * 2.0;\n  s.g *= u_damping;\n  s.r += s.g;\n  fragColor = s;\n}";

export const RIPPLE_DROP_FRAG =
  "#version 300 es\nprecision highp float;\n#define PI 3.14159265359\nin vec2 v_uv;\nout vec4 fragColor;\nuniform sampler2D u_state;\nuniform vec2 u_center;\nuniform vec2 u_scale;\nuniform float u_radius;\nuniform float u_strength;\nvoid main(){\n  vec4 s = texture(u_state, v_uv);\n  float d = max(0.0, 1.0 - length((v_uv - u_center) * u_scale) / u_radius);\n  d = 0.5 - cos(d * PI) * 0.5;\n  s.r += d * u_strength;\n  fragColor = s;\n}";

// Shared by the main pass: x/y = surface slope (gain applied), z = the
// curvature that focuses light. A Blinn glint needs a crest tilted ~25°
// toward the light, so a calm surface never sparkles.
export const LIQUID_GLSL =
  "uniform sampler2D u_ripple;\nuniform int u_liquidMode;\nuniform float u_ripGain;\nuniform vec2 u_ripTexel;\nuniform float u_waterDepth;\n" +
  // Slope is a one-cell central difference; curvature is taken across two
  // cells, which is blind to the scheme's lingering one-cell checkerboard
  // (a one-cell Laplacian turns it into a dot screen on the photo).
  "float ripH(vec2 uv){ return texture(u_ripple, uv).r; }\n" +
  "vec3 ripField(vec2 uv){ if (u_liquidMode == 0) return vec3(0.0);\n" +
  "  vec2 ex = vec2(u_ripTexel.x, 0.0); vec2 ey = vec2(0.0, u_ripTexel.y);\n" +
  "  vec2 g = vec2(ripH(uv + ex) - ripH(uv - ex), ripH(uv + ey) - ripH(uv - ey)) * 0.5;\n" +
  "  float lap = (ripH(uv + 2.0*ex) + ripH(uv - 2.0*ex) + ripH(uv + 2.0*ey) + ripH(uv - 2.0*ey) - 4.0*ripH(uv)) * 0.25;\n" +
  "  return vec3(g, lap) * u_ripGain; }\n" +
  // Blinn glint from a high light (60° up) along the Light Angle, minus
  // what a flat surface would return, so calm water never glows.
  "float ripGlint(vec2 g){ if (u_liquidMode == 0) return 0.0; vec3 nr = normalize(vec3(-g, 1.0)); vec3 H = normalize(normalize(vec3(u_lightDir*0.5, 0.866)) + vec3(0.0, 0.0, 1.0));\n" +
  "  float flat0 = pow(H.z, 140.0); return max(pow(max(dot(nr, H), 0.0), 140.0) - flat0, 0.0) / (1.0 - flat0); }\n" +
  // How far whole-cover water displaces what lies under it at uv (0 unless
  // the mode is whole cover): shared by the photo and the subject.
  "vec2 waterOffset(vec2 uv){ if (u_liquidMode != 2) return vec2(0.0); vec3 r = ripField(uv); vec3 nw = normalize(vec3(-r.xy, 1.0)); vec3 Tw = refract(vec3(0.0, 0.0, -1.0), nw, 1.0/1.333); return Tw.xy / max(-Tw.z, 0.2) * u_waterDepth * u_dpr / u_resolution; }\n";

// Glass material v3 — an optical model rather than a stack of looks.
//  • Surface: a convex squircle dome over a bezel of width Depth
//    (h(x) = (1-(1-x)^4)^(1/4), x = depth/bezel): steep at the rim, flat in
//    the middle, so the centre stays clear and the bend gathers at the edge.
//  • Refraction: Snell's law through that surface (glass n = 1.5) down to the
//    backdrop plane; the displacement is in design px, so preview ≡ export.
//  • Light: a thin rim specular on the side facing the light and, weaker, on
//    the opposite rim (light passing through reflects off the far wall), a
//    Schlick Fresnel lift on the steep bezel, and a faint inner glow — the
//    Apple/Sketch grammar of Light angle / intensity / splay. No broad glare
//    band, no LCH wash: those are what read as plastic or metal.
//  • Surface: frost (pre-blur), tint, Sketch's Brightness and Saturation.
//  • The drop shadow falls outside the glass only; the backdrop the glass
//    refracts is never darkened, so no dirty ring gathers inside the rim.
export const MAIN_FRAG =
  "#version 300 es\nprecision highp float;\n#define PI 3.14159265359\n#define SPEC_N 12\nin vec2 v_uv;\nout vec4 fragColor;\nuniform sampler2D u_bg;\nuniform sampler2D u_blurredBg;\nuniform vec2 u_resolution;\nuniform float u_dpr;\nuniform float u_refThickness[" +
  MAX_LAYERS +
  "];\nuniform float u_refraction;\nuniform float u_refDispersion;\nuniform vec2 u_lightDir;\nuniform float u_lightIntensity;\nuniform float u_splay;\nuniform float u_brightness;\nuniform float u_saturationFactor;\nuniform float u_bodyFactor;\nuniform vec4 u_tint[" +
  MAX_LAYERS +
  "];\nuniform vec2 u_layerCenter[" +
  MAX_LAYERS +
  "];\nuniform float u_magnify;\nuniform float u_shadowExpand;\nuniform float u_shadowFactor;\nuniform vec2 u_shadowOffset;\n" +
  LIQUID_GLSL +
  UNION_SD +
  "\n" +
  // Continuous spectral split: the edge bend is integrated over SPEC_N
  // wavelengths (400-700nm, stratified with a per-pixel interleaved-gradient
  // jitter so large splits read as a smooth spectrum rather than stepped
  // copies), folded back to RGB with colour-matching bumps normalised per
  // channel (white stays white). fa = 0 is a single sample.
  "vec3 specW(float t){ float l = 400.0 + 300.0*t; float r = exp(-pow((l-605.0)/55.0,2.0)) + 0.22*exp(-pow((l-425.0)/22.0,2.0)); float g = exp(-pow((l-540.0)/50.0,2.0)); float b = exp(-pow((l-450.0)/38.0,2.0)); return vec3(r,g,b); }\n" +
  "vec3 disp(vec2 base, vec2 off, float fa){\n" +
  "  if (fa <= 0.0) return texture(u_blurredBg, base+off).rgb;\n" +
  "  vec3 acc = vec3(0.0); vec3 wsum = vec3(0.0);\n" +
  "  float jit = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));\n" +
  "  for (int s=0;s<SPEC_N;s++){ float t = (float(s)+jit)/float(SPEC_N); vec2 o = base + off*(1.0 + 0.012*fa*(2.0*t-1.0)); vec3 w = specW(t); acc += texture(u_blurredBg, o).rgb*w; wsum += w; }\n" +
  "  return acc/max(wsum, vec3(1e-4)); }\n" +
  // Merged glass carries its material through the bridge: tint, depth and
  // the magnification centre are blended with the same smin weight as the
  // distance, so two differently sized pieces meet without a seam.
  "void groupAttr(vec2 uv, int g, inout vec4 tint, inout float thick, inout vec2 centre){ float d = 1e5; bool first = true;\n" +
  "  for (int j=0;j<" +
  MAX_LAYERS +
  ";j++){ if (j >= u_layerCount) break; if (u_mergeGroup[j] != g) continue; float v = layerSD(uv, j);\n" +
  "    if (first) { d = v; tint = u_tint[j]; thick = u_refThickness[j]; centre = u_layerCenter[j]; first = false; }\n" +
  "    else { float h = smoothMergeH(v, d); d = mix(v, d, h) - u_mergeK*h*(1.0-h); tint = mix(u_tint[j], tint, h); thick = mix(u_refThickness[j], thick, h); centre = mix(u_layerCenter[j], centre, h); } } }\n" +
  // Outside-only drop shadow: a soft falloff from the offset silhouette.
  "float dropShadow(){ if (u_shadowFactor <= 0.0) return 0.0; vec2 off = u_shadowOffset * u_dpr / u_resolution; float s = unionSD(v_uv - off) / u_dpr; float k = 1.0 - smoothstep(-u_shadowExpand*0.25, u_shadowExpand, s); return k*k*0.55*u_shadowFactor; }\n" +
  "void main(){\n" +
  // The liquid surface: slope (xy) and curvature (z) of the wave field.
  // Whole-cover water lies over the photo, so the backdrop — and what the
  // glass refracts — is first bent by it (n = 1.333), split by wavelength
  // at the steep crests, brightened where the surface focuses light
  // (caustics) and glinting where a crest faces the light.
  "  vec3 rip = ripField(v_uv);\n" +
  // Liquid glass is moved by the water it is made of: the silhouette is
  // read a few px down the wave slope, so edges sway as a wave passes and
  // settle back exactly when the surface is calm.
  "  vec2 suv = v_uv - rip.xy * 6.0 * u_dpr / u_resolution;\n" +
  "  int layer; float sd = stackSDIdx(suv, layer);\n" +
  "  vec2 wOff = vec2(0.0); vec3 bg;\n" +
  "  if (u_liquidMode == 2) {\n" +
  "    wOff = waterOffset(v_uv);\n" +
  "    float wc = 0.012 * u_refDispersion * (1.0 + 6.0*length(rip.xy));\n" +
  "    bg = vec3(texture(u_bg, v_uv + wOff*(1.0 + wc)).r, texture(u_bg, v_uv + wOff).g, texture(u_bg, v_uv + wOff*(1.0 - wc)).b);\n" +
  "    bg *= clamp(1.0 - rip.z * u_waterDepth * 0.03, 0.72, 1.45);\n" +
  "  } else { bg = texture(u_bg, v_uv).rgb; }\n" +
  "  vec3 outside = bg * (1.0 - dropShadow());\n" +
  "  float aa = 1.0;\n" +
  "  vec4 tint = u_tint[layer]; float thick = u_refThickness[layer]; vec2 centre = u_layerCenter[layer];\n" +
  "  if (u_mergeGroup[layer] >= 0) groupAttr(suv, u_mergeGroup[layer], tint, thick, centre);\n" +
  "  vec3 result;\n" +
  "  if (sd > aa) { result = outside; } else if (u_layerMode[layer] == 1) {\n" +
  "    result = mix(tint.rgb, outside, smoothstep(-aa, aa, sd));\n" +
  "  } else {\n" +
  "    float sdCss = sd/u_dpr; float depth = max(-sdCss, 0.0);\n" +
  "    float B = max(thick, 1.0); float x = clamp(depth/B, 0.0, 1.0); float u = 1.0 - x;\n" +
  "    float hgt = pow(max(1.0 - u*u*u*u, 0.0), 0.25);\n" +
  "    float slope = min(0.5 * u*u*u * pow(max(1.0 - u*u*u*u, 1e-4), -0.75), 6.0);\n" /* dome height = half the bezel */ +
  // The bend direction comes from a 3px central-difference gradient: the
  // pixel-scale SDF normal carries enough noise that a strong bend turns it
  // into radial streaks. The same wide gradient collapses toward 0 on a
  // skeleton ridge (a merged neck, a hairline stroke), where the two sides'
  // bends would otherwise flip in one pixel, so the bend fades across it.
  "    vec2 rw = vec2(3.0*u_dpr)/u_resolution; vec2 gw = vec2(effSD(suv+vec2(rw.x,0.0),layer)-effSD(suv-vec2(rw.x,0.0),layer), effSD(suv+vec2(0.0,rw.y),layer)-effSD(suv-vec2(0.0,rw.y),layer)) / (6.0*u_dpr);\n" +
  "    float gwl = length(gw); vec2 Nr = gwl > 1e-4 ? gw/gwl : vec2(0.0); float rf = smoothstep(0.35, 0.95, gwl);\n" +
  "    vec3 n = normalize(vec3(Nr*slope*rf, 1.0));\n" +
  "    vec3 T = refract(vec3(0.0, 0.0, -1.0), n, 1.0/1.5);\n" +
  "    float z = B*(0.18 + 0.5*hgt);\n" /* glass above the backdrop at this point, design px */ +
  "    vec2 dCss = T.xy / max(-T.z, 0.2) * z * u_refraction;\n" +
  "    vec2 off = dCss * rf * u_dpr / u_resolution;\n" +
  // A liquid surface tilts the dome by the wave slope. Only the change it
  // makes is added, so a calm surface leaves the glass exactly as it was.
  "    if (u_liquidMode > 0) { vec3 nl = normalize(vec3(Nr*slope*rf - rip.xy, 1.0)); vec3 Tl = refract(vec3(0.0, 0.0, -1.0), nl, 1.0/1.5);\n" +
  "      off += (Tl.xy / max(-Tl.z, 0.2) - T.xy / max(-T.z, 0.2)) * z * u_refraction * u_dpr / u_resolution; }\n" +
  // Magnification (MB's Glass Optics > Magnification): the backdrop seen
  // through the glass is scaled about the glass centre; 1 = unchanged, 2 =
  // 200%, negative mirrors it. Only the backdrop moves.
  "    float mg = u_magnify < 0.0 ? min(u_magnify, -0.05) : max(u_magnify, 0.05);\n" +
  "    vec2 base = centre + (v_uv - centre) / mg + wOff;\n" +
  "    vec3 col = disp(base, off, u_refDispersion * (1.0 + 6.0*length(rip.xy)));\n" +
  "    col = mix(col, tint.rgb, tint.a*0.8);\n" +
  /* saturationFactor is Sketch/Apple's Glass Saturation: 1.0 = unchanged, <1
       desaturates, >1 boosts (mix extrapolates past the colour). Brightness
       lifts toward white or scales toward black. */
  "    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));\n" +
  "    col = max(mix(vec3(luma), col, max(u_saturationFactor, 0.0)), 0.0);\n" +
  "    col = u_brightness >= 0.0 ? mix(col, vec3(1.0), u_brightness*0.6) : col*(1.0 + u_brightness);\n" +
  "    float body = smoothstep(0.5, max(2.0, min(thick*0.22, 8.0)), depth) * u_bodyFactor;\n" +
  "    col = mix(col, vec3(1.0), clamp(body, 0.0, 0.78));\n" +
  // Light: rim specular (both rims, facing side stronger), Fresnel on the
  // steep bezel, faint inner glow on the lit side.
  // The rim is two things, as on Apple's glass clock: a crisp ~1px
  // hairline all the way round (stronger where the light hits), and a
  // softer directional band whose width and angular spread follow Splay.
  // On moving water the rim light follows the tilted surface, so the
  // highlight runs along the edge with each wave.
  "    vec2 Nl = Nr; if (u_liquidMode > 0) { vec2 q = Nr - rip.xy*0.8; float ql = length(q); Nl = ql > 1e-4 ? q/ql : Nr; }\n" +
  "    float ndl = dot(Nl, u_lightDir);\n" +
  "    float lobe = mix(14.0, 1.6, u_splay);\n" +
  "    float dirL = pow(max(ndl, 0.0), lobe) + 0.6*pow(max(-ndl, 0.0), lobe);\n" +
  "    float hair = exp(-depth/0.55);\n" +
  "    float band = exp(-depth/mix(1.2, 6.0, u_splay)) * rf;\n" +
  "    float spec = hair*(0.45 + 0.55*dirL) + band*0.7*dirL + ripGlint(rip.xy)*0.6;\n" +
  "    float fres = 0.04 + 0.96*pow(1.0 - n.z, 5.0);\n" +
  "    float glow = u*u*max(ndl, 0.0)*rf*0.10;\n" +
  "    col = mix(col, vec3(1.0), clamp((fres*0.25 + glow)*u_lightIntensity, 0.0, 1.0));\n" +
  // Reflection consumes the light left after Fresnel/body/tint. An additive
  // white rim clipped several channels to 1.0, losing the backdrop's detail.
  "    float reflection = 1.0 - exp(-max(spec*u_lightIntensity, 0.0));\n" +
  "    col = mix(col, vec3(1.0), reflection);\n" +
  "    result = mix(min(col, vec3(1.0)), outside, smoothstep(-aa, aa, sd));\n" +
  "  }\n" +
  // Under whole-cover water the subject is bent with the photo it was cut
  // from (no ghost of the photo's own copy beside it), and the glints sit
  // on the surface above everything.
  "  vec3 fin = result;\n" +
  "  if (u_liquidMode == 2) fin = mix(fin, vec3(1.0), clamp(ripGlint(rip.xy) * u_lightIntensity * 0.8, 0.0, 1.0));\n" +
  "  fragColor = vec4(fin, 1.0);\n" +
  "}";

// Post Blur (MB's second blur stage): the finished glass composite is
// softened inside the glass silhouette only, after refraction, Fresnel and
// glare — the pre-blur (Background Blur) frosts what the glass sees, this
// frosts the glass itself. Solid layers and the foreground subject stay
// sharp: the subject is laid over here instead of in the main pass.
export const COMP_FRAG =
  "#version 300 es\nprecision highp float;\nin vec2 v_uv;\nout vec4 fragColor;\nuniform sampler2D u_sharp;\nuniform sampler2D u_soft;\nuniform vec2 u_resolution;\nuniform float u_dpr;\nuniform vec2 u_lightDir;\n" +
  LIQUID_GLSL +
  UNION_SD +
  "void main(){ int layer; float sd = stackSDIdx(v_uv, layer); vec3 c = texture(u_sharp, v_uv).rgb;\n" +
  "  float m = u_layerMode[layer] == 1 ? 0.0 : 1.0 - smoothstep(-1.0, 1.0, sd);\n" +
  "  c = mix(c, texture(u_soft, v_uv).rgb, m);\n" +
  "  fragColor = vec4(c, 1.0); }";

// The layer stack (see liquid-cover-model.js compositingPlan). The plan is
// drawn by two programs: one lays a picture over what has been drawn so far
// (a blend mode, an opacity, an optional mask, an optional clip to the layer
// below), the other changes what has been drawn so far (brightness/contrast,
// hue/saturation, or the blurred copy of it). The same two programs run for
// the preview and for the PNG export.
//
// Placement: "cover" fills the frame the way the backdrop always has;
// "registered" lands a cut-out made from the background photo on its own
// pixels through the backdrop's crop, zoom and pan; "free" is a picture of
// its own size, positioned, scaled and rotated.
export const PLACE_GLSL =
  "uniform vec2 u_resolution;\nuniform float u_dpr;\nuniform vec2 u_lightDir;\nuniform float u_bgAspect;\nuniform float u_bgZoom;\nuniform vec2 u_bgPan;\n" +
  "float placeUV(vec2 uv, int mode, float aspect, vec2 pos, float scale, float rot, out vec2 fuv){\n" +
  "  float A = u_resolution.x/u_resolution.y;\n" +
  "  if (mode == 0) { vec2 q = uv; if (A > aspect) { float s = aspect/A; q.y = q.y*s + 0.5 - 0.5*s; } else { float s = A/aspect; q.x = q.x*s + 0.5 - 0.5*s; }\n" +
  "    fuv = (q - 0.5)/max(u_bgZoom, 0.001) + 0.5 + u_bgPan; return 1.0; }\n" +
  "  if (mode == 1) { vec2 q = (uv - pos)/max(scale, 0.001) + 0.5;\n" +
  "    if (A > u_bgAspect) { float k = u_bgAspect/A; q.y = q.y*k + 0.5 - 0.5*k; } else { float k = A/u_bgAspect; q.x = q.x*k + 0.5 - 0.5*k; }\n" +
  "    fuv = (q - 0.5)/max(u_bgZoom, 0.001) + 0.5 + u_bgPan; }\n" +
  "  else { vec2 px = (uv - pos) * vec2(A, 1.0); float c = cos(rot), s = sin(rot); px = vec2(c*px.x - s*px.y, s*px.x + c*px.y);\n" +
  "    fuv = px / vec2(max(scale*aspect, 0.0001), max(scale, 0.0001)) + 0.5; }\n" +
  "  return (fuv.x >= 0.0 && fuv.x <= 1.0 && fuv.y >= 0.0 && fuv.y <= 1.0) ? 1.0 : 0.0; }\n";

export const LAYER_FRAG =
  "#version 300 es\nprecision highp float;\nin vec2 v_uv;\nout vec4 fragColor;\n" +
  "uniform sampler2D u_dst;\nuniform sampler2D u_src;\nuniform sampler2D u_mask;\nuniform sampler2D u_clipSrc;\nuniform sampler2D u_clipMask;\n" +
  "uniform int u_hasMask;\nuniform int u_hasClip;\nuniform int u_clipHasMask;\nuniform int u_blend;\nuniform float u_opacity;\nuniform int u_water;\n" +
  "uniform int u_mode;\nuniform float u_aspect;\nuniform vec2 u_pos;\nuniform float u_scale;\nuniform float u_rot;\n" +
  "uniform int u_cMode;\nuniform float u_cAspect;\nuniform vec2 u_cPos;\nuniform float u_cScale;\nuniform float u_cRot;\n" +
  PLACE_GLSL +
  LIQUID_GLSL +
  "vec3 blendFn(int mode, vec3 cb, vec3 cs){\n" +
  "  if (mode == 1) return cb*cs;\n" +
  "  if (mode == 2) return cb + cs - cb*cs;\n" +
  "  if (mode == 3) return mix(2.0*cb*cs, 1.0 - 2.0*(1.0-cb)*(1.0-cs), step(vec3(0.5), cb));\n" +
  "  if (mode == 4) return min(cb, cs);\n" +
  "  if (mode == 5) return max(cb, cs);\n" +
  "  return cs; }\n" +
  "void main(){\n" +
  // Under whole-cover water a picture is bent with the photo it lies on.
  "  vec2 uv = v_uv; if (u_water == 1) uv += waterOffset(v_uv);\n" +
  "  vec4 d = texture(u_dst, v_uv);\n" +
  "  vec2 fuv; float inside = placeUV(uv, u_mode, u_aspect, u_pos, u_scale, u_rot, fuv);\n" +
  "  vec4 s = texture(u_src, clamp(fuv, 0.0, 1.0)) * inside;\n" +
  "  float m = u_hasMask == 1 ? texture(u_mask, clamp(fuv, 0.0, 1.0)).r : 1.0;\n" +
  "  float cov = 1.0;\n" +
  "  if (u_hasClip == 1) { vec2 cf; float cin = placeUV(uv, u_cMode, u_cAspect, u_cPos, u_cScale, u_cRot, cf);\n" +
  "    float ca = texture(u_clipSrc, clamp(cf, 0.0, 1.0)).a; float cm = u_clipHasMask == 1 ? texture(u_clipMask, clamp(cf, 0.0, 1.0)).r : 1.0; cov = ca * cm * cin; }\n" +
  "  float sa = s.a * u_opacity * m * cov;\n" +
  "  vec3 cs = s.a > 1e-5 ? s.rgb / s.a : vec3(0.0);\n" +
  "  float ab = d.a; vec3 cb = ab > 1e-5 ? d.rgb / ab : vec3(0.0);\n" +
  "  vec3 co = (1.0 - sa)*d.rgb + sa*(1.0 - ab)*cs + sa*ab*blendFn(u_blend, cb, cs);\n" +
  "  fragColor = vec4(co, sa + ab*(1.0 - sa)); }";

export const ADJUST_FRAG =
  "#version 300 es\nprecision highp float;\n#define PI 3.14159265359\nin vec2 v_uv;\nout vec4 fragColor;\n" +
  "uniform sampler2D u_dst;\nuniform sampler2D u_blur;\nuniform sampler2D u_clipSrc;\nuniform sampler2D u_clipMask;\n" +
  "uniform int u_type;\nuniform vec4 u_params;\nuniform float u_opacity;\nuniform int u_hasClip;\nuniform int u_clipHasMask;\n" +
  "uniform int u_cMode;\nuniform float u_cAspect;\nuniform vec2 u_cPos;\nuniform float u_cScale;\nuniform float u_cRot;\n" +
  PLACE_GLSL +
  "void main(){\n" +
  "  vec4 d = texture(u_dst, v_uv);\n" +
  "  vec3 c = d.a > 1e-5 ? d.rgb / d.a : d.rgb;\n" +
  "  vec4 out4 = d;\n" +
  // brightness / contrast: params.x brightness, params.y contrast, both -1..1
  "  if (u_type == 0) { float k = u_params.y >= 0.0 ? 1.0/(1.0 - u_params.y*0.99) : 1.0 + u_params.y;\n" +
  "    c = clamp((c - 0.5)*k + 0.5 + u_params.x*0.5, 0.0, 1.0); out4 = vec4(c*d.a, d.a); }\n" +
  // hue / saturation / lightness: params.x degrees, params.y -1..1, params.z -1..1
  "  else if (u_type == 1) { float h = u_params.x*PI/180.0; float cs = cos(h), sn = sin(h);\n" +
  "    mat3 toYiq = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);\n" +
  "    mat3 toRgb = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);\n" +
  "    vec3 y = toYiq * c; y.yz = vec2(y.y*cs - y.z*sn, y.y*sn + y.z*cs); c = toRgb * y;\n" +
  "    float luma = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(luma), c, 1.0 + u_params.y), 0.0);\n" +
  "    c = u_params.z >= 0.0 ? mix(c, vec3(1.0), u_params.z) : c*(1.0 + u_params.z); c = clamp(c, 0.0, 1.0); out4 = vec4(c*d.a, d.a); }\n" +
  "  else { out4 = texture(u_blur, v_uv); }\n" +
  "  float cov = 1.0;\n" +
  "  if (u_hasClip == 1) { vec2 cf; float cin = placeUV(v_uv, u_cMode, u_cAspect, u_cPos, u_cScale, u_cRot, cf);\n" +
  "    float ca = texture(u_clipSrc, clamp(cf, 0.0, 1.0)).a; float cm = u_clipHasMask == 1 ? texture(u_clipMask, clamp(cf, 0.0, 1.0)).r : 1.0; cov = ca * cm * cin; }\n" +
  "  fragColor = mix(d, out4, clamp(u_opacity * cov, 0.0, 1.0)); }";

export function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("LiquidCover shader: createShader returned null");
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`LiquidCover shader: ${gl.getShaderInfoLog(sh)}`);
  return sh;
}

export function program(gl: WebGL2RenderingContext, v: string, f: string): WebGLProgram {
  const p = gl.createProgram();
  if (!p) throw new Error("LiquidCover link: createProgram returned null");
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, v));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, f));
  gl.bindAttribLocation(p, 0, "a_position");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`LiquidCover link: ${gl.getProgramInfoLog(p)}`);
  return p;
}

// HDR (RGBA16F) intermediate buffers when available — matches the official
// liquid-glass-studio and removes banding in the blur / LCH glare. Falls back
// to 8-bit if EXT_color_buffer_float is missing.

export function makeFBO(gl: WebGL2RenderingContext, w: number, h: number, hdr: boolean): LiquidCoverFBO {
  const tex = gl.createTexture();
  if (!tex) throw new Error("LiquidCover FBO: createTexture returned null");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (hdr) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  if (!fbo) throw new Error("LiquidCover FBO: createFramebuffer returned null");
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (hdr && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    // float attachment not renderable here — fall back to 8-bit
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex };
}

// ---- drawing the plan's steps ----------------------------------------

export const BLEND_INDEX: Record<string, number> = {
  normal: 0,
  multiply: 1,
  screen: 2,
  overlay: 3,
  darken: 4,
  lighten: 5,
};

export const ADJUST_INDEX: Record<string, number> = { brightnessContrast: 0, hueSaturation: 1, blur: 2 };

export const PLACE_INDEX: Record<string, number> = { cover: 0, registered: 1, free: 2 };

export const NEUTRAL_BASE: readonly [number, number, number] = [0.91, 0.93, 0.953];

// ------------------------------------------------------------------
// 3) App state + UI wiring
// ------------------------------------------------------------------
// Design-space dimensions per aspect (the coordinate space for font size,
// position, thickness). The exported PNG is rendered at a SCALE of these, up to
// the source photo's native resolution — so a 6000×4000 import exports sharp.
// 3:2 is sized 1500×1000 so an exact 4× lands on 6000×4000.

export const ASPECTS: Record<string, readonly [number, number]> = {
  "16:9": [1280, 720],
  "3:2": [1500, 1000],
  "4:3": [1280, 960],
  "3:4": [1080, 1440],
  "1:1": [1080, 1080],
};

export const DPR = 2;

export const FONT_DEFAULT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", system-ui, sans-serif';

export const BG_LAYER_ID = "lc-bg";

export const HISTORY_LIMIT = 50;

export const MOTION_PREVIEW_FPS = 30;

export const MAX_FONT_FILE_BYTES = 20 * 1024 * 1024;

// Built-in backgrounds are fixed, high-quality photos served from disk
// (assets/liquid-cover/bg-N.jpg).
export const BG_URLS: readonly [string, ...string[]] = [
  "/assets/liquid-cover/bg-1.jpg",
  "/assets/liquid-cover/bg-2.jpg",
  "/assets/liquid-cover/bg-3.jpg",
  "/assets/liquid-cover/bg-4.jpg",
  "/assets/liquid-cover/bg-5.jpg",
  "/assets/liquid-cover/bg-6.jpg",
];

// The recipe table is the SINGLE SOURCE OF TRUTH for "what good glass looks
// like". Every numeric optic lives here, hand-tuned and verified against the
// fixed shader — never invented by a model. The preset buttons apply these
// directly; the AI path only *chooses* one by key (plus a tint + light) and
// the code does the numeric mapping. `desc` is plain language the model can
// actually reason about, and it is also what the prompt catalog is built from.
// Every recipe is written in the material-v3 vocabulary, which is Sketch's
// and Figma's Glass vocabulary: light angle / intensity / splay, refraction,
// spectral split, frost, brightness, saturation, depth (per layer), tint.
// `clear` and `thinfrost` are Apple's Clear and Regular variants; the rest
// walk toward frosted and milky, plus the editorial looks.
export const PRESETS: CoverPreset[] = [
  // A typography + material recipe for the active unlocked layer only.
  {
    key: "aqua",
    sampleText: "X",
    desc: "Aqua-inspired pale-blue serif glass — a full curved body, soft wide light and a short shadow; refracted background stays visible",
    p: {
      refraction: 37.5,
      dispersion: 0,
      lightAngle: 135,
      lightIntensity: 32,
      splay: 80,
      blurRadius: 0,
      brightness: 0,
      saturation: 100,
      shadowFactor: 10,
      shadowExpand: 6,
      thickness: 85,
      tintColor: "#369dd1",
      tintAlpha: 18,
      bodyFactor: 0,
      fontFamily: 'Georgia, "Songti SC", "Songti TC", STSong, "Times New Roman", serif',
      fontWeight: 600,
      layerScope: "active",
      textLayerMode: "glass",
    },
  },
  // Apple Clear: the backdrop shows 1:1 through a water-clear body; the
  // curved rim bends it and catches a crisp two-sided highlight.
  {
    key: "clear",
    mixValue: 0,
    desc: "water-clear Apple glass — fully transparent body showing the background 1:1, the curved rim bends the image and catches a crisp highlight; subtle and premium",
    p: {
      refraction: 55,
      dispersion: 5,
      lightAngle: 135,
      lightIntensity: 70,
      splay: 22,
      blurRadius: 0,
      brightness: 3,
      saturation: 110,
      shadowFactor: 8,
      shadowExpand: 18,
      thickness: 40,
      tintColor: "#ffffff",
      tintAlpha: 0,
      bodyFactor: 0,
    },
  },
  // Apple Regular (the lock-screen clock, controls): a little frost, a
  // brightness and saturation lift so colour glows through, thin bright rim.
  {
    key: "thinfrost",
    mixValue: 35,
    desc: "Apple Regular glass — a light frost with the background colour glowing through brighter and more saturated, thin bright rim; the lock-screen clock look, quiet and elegant",
    p: {
      refraction: 45,
      dispersion: 3,
      lightAngle: 135,
      lightIntensity: 60,
      splay: 28,
      blurRadius: 10,
      brightness: 10,
      saturation: 150,
      shadowFactor: 10,
      shadowExpand: 18,
      thickness: 34,
      tintColor: "#ffffff",
      tintAlpha: 4,
      bodyFactor: 0,
    },
  },
  // Crystal: clearer than milky, more frost than Regular, luminous rim.
  {
    key: "frosted",
    mixValue: 65,
    desc: "crystal frosted glass — soft frost, luminous body and a bright rim; limpid and glowing rather than milky",
    p: {
      refraction: 55,
      dispersion: 4,
      lightAngle: 135,
      lightIntensity: 75,
      splay: 36,
      blurRadius: 20,
      brightness: 16,
      saturation: 140,
      shadowFactor: 14,
      shadowExpand: 18,
      thickness: 50,
      tintColor: "#ffffff",
      tintAlpha: 6,
      bodyFactor: 0,
    },
  },
  // Milky: a soft white block with the backdrop glowing through.
  {
    key: "milky",
    mixValue: 100,
    desc: "solid milky frosted glass — a soft opaque-feeling white block with the background gently glowing through; calm and substantial",
    p: {
      refraction: 35,
      dispersion: 1,
      lightAngle: 135,
      lightIntensity: 50,
      splay: 50,
      blurRadius: 36,
      brightness: 22,
      saturation: 100,
      shadowFactor: 20,
      shadowExpand: 24,
      thickness: 64,
      tintColor: "#ffffff",
      tintAlpha: 34,
      bodyFactor: 30,
    },
  },
  // Thick: a heavy lens — deep bezel, strong bend, a touch of magnification.
  {
    key: "thick",
    mixValue: 20,
    desc: "heavy chunky glass with a deep curved edge, strong bending and slight magnification — dramatic, poster-like",
    p: {
      refraction: 90,
      dispersion: 3,
      lightAngle: 135,
      lightIntensity: 80,
      splay: 18,
      blurRadius: 3,
      brightness: 4,
      saturation: 115,
      shadowFactor: 24,
      shadowExpand: 22,
      thickness: 92,
      magnify: 1.12,
      tintColor: "#ffffff",
      tintAlpha: 0,
      bodyFactor: 0,
    },
  },
  // Tinted: the colour cast is the point, luminance kept.
  {
    key: "tinted",
    mixValue: 65,
    desc: "glass carrying a gentle colour cast — when the title should hold a brand or mood colour",
    p: {
      refraction: 55,
      dispersion: 2,
      lightAngle: 135,
      lightIntensity: 62,
      splay: 32,
      blurRadius: 14,
      brightness: 6,
      saturation: 140,
      shadowFactor: 16,
      shadowExpand: 18,
      thickness: 50,
      tintColor: "#5ac8fa",
      tintAlpha: 42,
      bodyFactor: 0,
    },
  },
  {
    key: "ninefive",
    mixValue: 100,
    desc: "9to5Mac hero logo glass — oversized logo or number rendered as a milky translucent glass object, crisp bright rim, soft editorial shadow, with product/subject optionally placed in front",
    p: {
      refraction: 55,
      dispersion: 1.5,
      lightAngle: 120,
      lightIntensity: 90,
      splay: 16,
      blurRadius: 24,
      brightness: 16,
      saturation: 100,
      shadowFactor: 28,
      shadowExpand: 20,
      thickness: 80,
      tintColor: "#ffffff",
      tintAlpha: 26,
      bodyFactor: 42,
      layerMode: "glass",
    },
  },
  // Apple UI-kit glass as Sketch's Auto mode renders it: near-clear, small
  // frost, vibrancy lift, hairline rim, a barely-there floating shadow.
  // Aaron's own cover glass, read off 113 finished covers (2025-09 → 2026-05):
  // a pale, heavily frosted, slightly warm-white glass lifted well above
  // the photo and desaturated, quiet edges, a short soft shadow, almost no
  // refraction and no spectral split; titles set in a regular weight.
  {
    key: "aaron",
    mixValue: 85,
    desc: "Aaron's cover glass — a pale, heavily frosted warm-white glass lifted well above the photo, low colour, quiet crisp edges and a short soft shadow; regular-weight title, product photo often in front of it; calm, editorial, product-review",
    p: {
      refraction: 18,
      dispersion: 0,
      lightAngle: 135,
      lightIntensity: 32,
      splay: 40,
      blurRadius: 52,
      brightness: 30,
      saturation: 55,
      shadowFactor: 18,
      shadowExpand: 12,
      thickness: 30,
      tintColor: "#f4f1ec",
      tintAlpha: 48,
      bodyFactor: 30,
      fontWeight: 500,
    },
  },
  // A restrained cover treatment. Keep the author's type weight, positions,
  // solid caption colors and layer modes; only the material recipe changes.
  {
    key: "cover",
    mixValue: 15,
    desc: "quiet transparent cover lettering — thin curved edges, low frost, neutral color and no milky body; keep the primary promise in a readable solid layer",
    p: {
      refraction: 30,
      dispersion: 0,
      lightAngle: 135,
      lightIntensity: 40,
      splay: 26,
      blurRadius: 4,
      brightness: 0,
      saturation: 100,
      shadowFactor: 8,
      shadowExpand: 12,
      thickness: 25,
      tintColor: "#ffffff",
      tintAlpha: 12,
      bodyFactor: 0,
    },
  },
  {
    key: "ios27",
    mixValue: 35,
    desc: "iOS 27 official glass — the neutral Apple UI Kit material: near-clear with a small frost, colour lifted through the glass, a hairline rim and a barely-there floating shadow",
    p: {
      refraction: 50,
      dispersion: 0,
      lightAngle: 135,
      lightIntensity: 65,
      splay: 20,
      blurRadius: 6,
      brightness: 12,
      saturation: 140,
      shadowFactor: 5,
      shadowExpand: 15,
      thickness: 60,
      tintColor: "#ffffff",
      tintAlpha: 6,
      bodyFactor: 2,
      layerMode: "glass",
    },
  },
];

export const RECIPE_KEYS = PRESETS.map((r) => r.key);

// The Glass Mix slider (玻璃总控) is Apple's material axis: Clear → Regular
// → Frosted → Milky. Tint and the editorial presets (ios27, ninefive,
// thick) are NOT points on it — dragging through them would silently flip
// a colour cast or a layer mode on.

export const MATERIAL_STOPS: readonly [MaterialStop, ...MaterialStop[]] = [
  { value: 0, key: "clear" },
  { value: 35, key: "thinfrost" },
  { value: 65, key: "frosted" },
  { value: 100, key: "milky" },
];

export const MATERIAL_NUMERIC_FIELDS: readonly MaterialNumericField[] = [
  "refraction",
  "dispersion",
  "lightAngle",
  "lightIntensity",
  "splay",
  "blurRadius",
  "brightness",
  "saturation",
  "shadowFactor",
  "shadowExpand",
  "thickness",
  "tintAlpha",
  "bodyFactor",
];

// --- the model→physics mapping. The model only ever speaks in these closed
// vocabularies; the numbers all live on this side of the boundary. ---

export const TINT_STRENGTH = { none: 0, subtle: 12, medium: 24, strong: 38 } as const;

// Light direction (where the brightest light comes from) → Light Angle.

export const LIGHT_ANGLE: Record<string, number> = {
  top: 90,
  "top-left": 135,
  left: 180,
  "bottom-left": -135,
  bottom: -90,
  "bottom-right": -45,
  right: 0,
  "top-right": 45,
};

// Small local models drift off the enum; map close synonyms instead of
// silently dropping the judgment.

export const BACKDROP_ALIAS: Record<string, string> = {
  bright: "light",
  white: "light",
  pale: "light",
  medium: "mid",
  middle: "mid",
  neutral: "mid",
  black: "dark",
  deep: "dark",
  night: "dark",
};

// Preset previews are rendered by the glass kernel itself, on the current
// backdrop, so a card always shows what its recipe really does — the CSS
// sketch underneath is only the fallback when WebGL is unavailable. One
// small second renderer, kept for re-renders when the backdrop changes.
// Frost and shadow are scaled to the sample glyph, so a thumbnail reads the
// way the recipe reads on a cover-sized title.
export const THUMB_W = 432,
  THUMB_H = 180,
  THUMB_DPR = 2,
  THUMB_FONT = 64,
  COVER_FONT = 170;

// Preview supersampling: rasterize the text SDF and render at 2x the design
// dims, displayed at the design aspect — the browser's downsample is the AA.
// The studio's analytic superellipse SDF is smooth at any density; our
// rasterized text SDF (EDT over a glyph raster) is not, so sampling density
// is what kills the jagged edge and the noisy glare band.
export const PREVIEW_SS = 2;

export const HISTORY_CONTROL_IDS = [
  "lc-light-angle",
  "lc-light-intensity",
  "lc-splay",
  "lc-refraction",
  "lc-dispersion",
  "lc-brightness",
  "lc-saturation",
  "lc-blur-radius",
  "lc-shadow-factor",
  "lc-shadow-expand",
  "lc-magnify",
  "lc-merge",
  "lc-post-blur",
  "lc-material-mix",
  "lc-motion-preset",
  "lc-motion-duration",
  "lc-motion-audio",
  "lc-liquid-mode",
  "lc-liquid-strength",
  "lc-liquid-drop",
  "lc-liquid-pointer",
];

// Off the main thread. A full rebuild at preview size is one 200-500 ms
// block (measured 2026-10-29), so dragging a type slider ran at 2 fps. Each
// drag input now posts a half-size draft of the field to a worker (the same
// liquid-cover-sdf.js), cropped to the mask plus what the shadow and merge
// read; the exact full-size field follows once input settles or the slider
// is released. The newest request per layer wins, and a synchronous rebuild
// (undo, export, aspect, a new layer) supersedes anything still in flight,
// so exports and saved covers never see a draft. With no worker, or one
// that fails or stops answering, every request falls back to the
// synchronous rebuild.
export const SDF_SETTLE_MS = 180;

export const SDF_WORKER_TIMEOUT_MS = 4000;

// --- Liquid surface: live water in the editor, scripted water in video ---
export const LIQUID_HZ = 60;

export const LIQUID_DAMPING = 0.995;

export const LIQUID_SETTLE_STEPS = 900;

export const LIQUID_WATER_DEPTH = 70;

// layer id -> Map(revision -> mask plane), for undo of brush strokes
export const MASK_VERSION_LIMIT = 16;

export const ADJUST_FALLBACK: Record<string, string> = {
  brightnessContrast: "Brightness / Contrast",
  hueSaturation: "Hue / Saturation",
  blur: "Blur",
};

export const BLEND_FALLBACK: Record<string, string> = {
  normal: "Normal",
  multiply: "Multiply",
  screen: "Screen",
  overlay: "Overlay",
  darken: "Darken",
  lighten: "Lighten",
};

export const ALBUM_DRAG_TYPE = "application/x-ais6-picture";

export const LIQUID_COVER_COMMAND_NAMES = [
  "cover-choose-background",
  "cover-choose-video",
  "cover-choose-subject",
  "cover-save",
  "cover-save-as",
  "cover-send-stage",
  "cover-new",
  "cover-add-picture",
  "cover-from-album",
  "cover-remove-background",
  "cover-add-adjust-brightness",
  "cover-add-adjust-hue",
  "cover-add-adjust-blur",
  "cover-distribute-h",
  "cover-distribute-v",
  "cover-export-png",
  "cover-export-video",
  "cover-add-layer",
  "cover-delete-layer",
  "cover-shape-circle",
  "cover-shape-squircle",
  "cover-shape-capsule",
  "cover-toggle-focus",
  "cover-preview-motion",
  "cover-ai-compose",
];
