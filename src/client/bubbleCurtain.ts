import type { OceanBiomeId } from '../shared/dailyDive';

export type BubbleCurtainLayer = 'top' | 'behind-insights';

export type BubblePlungeCurtain = {
  setBiome: (biome: OceanBiomeId) => void;
  plunge: (layer: BubbleCurtainLayer, fadeInSec?: number) => void;
  setLayer: (layer: BubbleCurtainLayer) => void;
  clear: (durationSec?: number) => void;
  keepAmbient: (layer?: BubbleCurtainLayer) => void;
  stop: () => void;
  isActive: () => boolean;
};

type MicroBubble = {
  x: number;
  y: number;
  r: number;
  vy: number;
  wobbleAmp: number;
  wobbleFreq: number;
  driftPhase: number;
  alpha: number;
  isSpark: boolean;
  alive: boolean;
};

const BIOME_VEIL_STOPS: Record<OceanBiomeId, readonly [string, string, string]> = {
  sunlit_reef: ['#14759b', '#0a4869', '#05263d'],
  kelp_cathedral: ['#12707a', '#094352', '#04232f'],
  twilight_trench: ['#135c91', '#093463', '#041a38'],
  biolume_grotto: ['#1a5d92', '#0d3162', '#071738'],
  sunken_shoal: ['#17788e', '#0c4b62', '#052636'],
  thermal_rift: ['#144c6e', '#0a2b46', '#041426'],
};

function smooth01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/**
 * Pre-render pixel-accurate micro-bubble sprite matching createBubbleMaterial() in oceanShaders.ts:
 * crystal-clear center (al ~0.08), crisp Fresnel rim (rim^3 * 0.88), tiny upper-left sun glint & lower-right bounce.
 */
function buildInGameBubbleSprite(): HTMLCanvasElement {
  const size = 40;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = size * 0.5;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const ux = (px + 0.5 - half) / (half - 1.5);
      const uy = (py + 0.5 - half) / (half - 1.5);
      const r = Math.hypot(ux, uy);
      if (r > 1) continue;

      const rim = smooth01((r - 0.55) / 0.43);
      const hl1 = smooth01(1 - Math.hypot(ux + 0.36, uy + 0.42) / 0.34);
      const hl2 = 0.5 * smooth01(1 - Math.hypot(ux - 0.4, uy - 0.42) / 0.22);
      const hl = hl1 + hl2;
      const edgeAA = smooth01((1 - r) / 0.08);

      const topMix = smooth01((-uy + rim * 0.4 + 0.5) / 1.3);
      const baseR = (42 + 128 * topMix) * (0.55 + 0.9 * rim) + 255 * hl * 0.95;
      const baseG = (132 + 106 * topMix) * (0.55 + 0.9 * rim) + 255 * hl * 0.95;
      const baseB = (182 + 70 * topMix) * (0.55 + 0.9 * rim) + 255 * hl * 0.9;
      const al = Math.min(1, (0.07 + rim * rim * rim * 0.84 + hl * 0.88) * edgeAA);

      const idx = (py * size + px) * 4;
      data[idx] = Math.min(255, Math.round(baseR));
      data[idx + 1] = Math.min(255, Math.round(baseG));
      data[idx + 2] = Math.min(255, Math.round(baseB));
      data[idx + 3] = Math.min(255, Math.round(al * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Tiny sunlit marine-snow / micro-fizz mote matching createMarineSnowMaterial().
 */
function buildMicroFizzSprite(): HTMLCanvasElement {
  const size = 16;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const g = ctx.createRadialGradient(8, 8, 0.5, 8, 8, 7.5);
  g.addColorStop(0, 'rgba(235, 252, 255, 0.95)');
  g.addColorStop(0.42, 'rgba(145, 232, 252, 0.58)');
  g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

/**
 * Seamless underwater micro-bubble transition curtain matching Tidevault's exact 3D bubble
 * & ocean-scatter aesthetic. Supports both smooth fade-IN (on Dive In) and smooth fade-OUT
 * (when 3D ocean renders), with zero oversized cartoon circles or abrupt hard cuts.
 */
export function createBubblePlungeCurtain(
  canvas: HTMLCanvasElement | null
): BubblePlungeCurtain {
  if (!canvas) {
    return {
      setBiome: () => {},
      plunge: () => {},
      setLayer: () => {},
      clear: () => {},
      keepAmbient: () => {},
      stop: () => {},
      isActive: () => false,
    };
  }

  const bubbleSprite = buildInGameBubbleSprite();
  const fizzSprite = buildMicroFizzSprite();
  const isCompact = typeof window !== 'undefined' && window.innerWidth <= 760;
  const PARTICLE_COUNT = isCompact ? 175 : 260;

  let activeBiome: OceanBiomeId = 'sunlit_reef';
  let mode: 'idle' | 'fading_in' | 'plunging' | 'clearing' | 'ambient' = 'idle';
  let rafId: number | null = null;
  let lastMs = 0;

  let fadeInElapsed = 0;
  let fadeInDuration = 0.35;
  let fadeInStartAlpha = 0;

  let clearElapsed = 0;
  let clearDuration = 1.05;
  let clearStartAlpha = 1;

  let curtainAlpha = 0;
  let width = 320;
  let height = 240;

  const particles: MicroBubble[] = [];
  // Subtle clustered vertical bubble stream anchors (matching in-game seabed bubble vents!)
  const streamAnchors: number[] = Array.from(
    { length: isCompact ? 7 : 11 },
    (_, i) => (i + 0.5) / (isCompact ? 7 : 11) + (Math.sin(i * 4.3) * 0.04)
  );

  const syncSize = (): void => {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width || window.innerWidth || 320));
    const h = Math.max(180, Math.floor(rect.height || window.innerHeight || 240));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    width = w;
    height = h;
  };

  const spawnParticle = (p: MicroBubble, scatterY: boolean, ambient = false): void => {
    const roll = Math.random();
    // Realistic underwater size distribution matching createBubbleMaterial & marine snow (NO big soap circles!)
    const isSpark = roll < 0.48;
    const r = isSpark
      ? 1.2 + Math.random() * 2.1
      : roll < 0.88
        ? 2.2 + Math.random() * 4.3
        : 6.5 + Math.random() * 4.2;

    // 55% rise in graceful vertical streams (like in-game vents), 45% diffused fine effervescence
    if (Math.random() < 0.55) {
      const anchor = streamAnchors[Math.floor(Math.random() * streamAnchors.length)] ?? 0.5;
      p.x = anchor * width + (Math.random() - 0.5) * width * 0.14;
    } else {
      p.x = Math.random() * width;
    }

    p.y = scatterY
      ? Math.random() * (height + 40) - 20
      : height + r * 2 + Math.random() * (height * 0.22);
    p.r = r;
    const speedScale = ambient ? 0.42 : 1.0;
    p.vy = (38 + r * 9.5 + Math.random() * 68) * speedScale;
    p.wobbleAmp = (4 + r * 1.1 + Math.random() * 7) * (ambient ? 0.65 : 1);
    p.wobbleFreq = 1.3 + Math.random() * 1.1;
    p.driftPhase = Math.random() * Math.PI * 2;
    p.alpha = isSpark
      ? 0.28 + Math.random() * 0.42
      : 0.42 + Math.random() * 0.46;
    p.isSpark = isSpark;
    p.alive = true;
  };

  const initField = (ambient = false): void => {
    syncSize();
    particles.length = 0;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p: MicroBubble = {
        x: 0,
        y: 0,
        r: 3,
        vy: 60,
        wobbleAmp: 6,
        wobbleFreq: 1.6,
        driftPhase: 0,
        alpha: 0.5,
        isSpark: false,
        alive: true,
      };
      spawnParticle(p, true, ambient);
      particles.push(p);
    }
  };

  const setLayerClass = (layer: BubbleCurtainLayer): void => {
    canvas.classList.toggle('curtain-top', layer === 'top');
    canvas.classList.toggle('curtain-behind-insights', layer === 'behind-insights');
  };

  const renderFrame = (nowMs: number): void => {
    rafId = null;
    if (mode === 'idle') return;

    const dt = lastMs > 0 ? Math.min(0.05, Math.max(0.008, (nowMs - lastMs) / 1000)) : 0.016;
    lastMs = nowMs;
    const t = nowMs * 0.001;

    syncSize();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (mode === 'fading_in') {
      fadeInElapsed += dt;
      const f = smooth01(fadeInElapsed / Math.max(0.05, fadeInDuration));
      curtainAlpha = fadeInStartAlpha + (1 - fadeInStartAlpha) * f;
      if (f >= 1) {
        curtainAlpha = 1;
        mode = 'plunging';
      }
    } else if (mode === 'clearing') {
      clearElapsed += dt;
      const p = smooth01(clearElapsed / Math.max(0.25, clearDuration));
      curtainAlpha = clearStartAlpha * (1 - p);
    } else {
      curtainAlpha = 1;
    }

    ctx.clearRect(0, 0, width, height);

    const veilAlpha = mode === 'clearing' ? Math.pow(Math.max(0, curtainAlpha), 1.35) : curtainAlpha;

    // 1. Biome-matched translucent underwater scatter veil so the ocean & rising bubbles remain visible while loading!
    if (veilAlpha > 0.004) {
      const [cTop, cMid, cDeep] = BIOME_VEIL_STOPS[activeBiome];
      ctx.save();
      ctx.globalAlpha = veilAlpha * 0.48;

      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, cTop);
      bg.addColorStop(0.44, cMid);
      bg.addColorStop(1, cDeep);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Soft overhead sunlit Snell's window glow matching the 3D ocean canopy
      const sunX = width * (0.54 + Math.sin(t * 0.25) * 0.05);
      const sunGlow = ctx.createRadialGradient(
        sunX,
        -height * 0.05,
        8,
        sunX,
        height * 0.08,
        Math.max(width, height) * 0.68
      );
      sunGlow.addColorStop(0, 'rgba(186, 242, 255, 0.34)');
      sunGlow.addColorStop(0.4, 'rgba(72, 198, 232, 0.14)');
      sunGlow.addColorStop(1, 'rgba(14, 116, 144, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, width, height);

      // Gentle shimmering depth haze (no hard-edged shapes)
      const shimmer = 0.04 + 0.025 * Math.sin(t * 1.1);
      const haze = ctx.createLinearGradient(0, height * 0.2, 0, height * 0.85);
      haze.addColorStop(0, 'rgba(125, 224, 248, 0)');
      haze.addColorStop(0.5, `rgba(125, 224, 248, ${shimmer.toFixed(3)})`);
      haze.addColorStop(1, 'rgba(6, 36, 56, 0.16)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, width, height);

      ctx.restore();
    }

    // 2. Fine, crisp in-game-style rising underwater bubbles & sunlit micro-fizz
    // During clear(), bubbles stay gently visible a beat longer than the water veil so they drift seamlessly into the 3D reef!
    const particleMasterAlpha =
      mode === 'clearing'
        ? Math.pow(Math.max(0, curtainAlpha), 0.72)
        : curtainAlpha;
    const riseMul = mode === 'clearing' ? 1.25 : 1.0;

    if (particleMasterAlpha > 0.01) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;
        if (!p.alive) continue;

        p.y -= p.vy * riseMul * dt;
        const wob =
          Math.sin(t * p.wobbleFreq + p.driftPhase + p.y * 0.014) * p.wobbleAmp +
          Math.sin(p.y * 0.008 + p.driftPhase * 2.0) * (p.wobbleAmp * 0.45);
        const drawX = p.x + wob;

        if (p.y < -p.r * 2.5) {
          if (mode === 'clearing') {
            p.alive = false;
            continue;
          }
          spawnParticle(p, false, mode === 'ambient');
        }

        const edgeFade =
          Math.min(1, Math.max(0, (p.y + p.r * 2) / (height * 0.12 + 1))) *
          Math.min(1, Math.max(0, (height + p.r * 2 - p.y) / (height * 0.08 + 1)));
        const a = p.alpha * edgeFade * particleMasterAlpha;
        if (a <= 0.015) continue;

        const d = p.r * 2;
        ctx.globalAlpha = a;
        ctx.drawImage(p.isSpark ? fizzSprite : bubbleSprite, drawX - p.r, p.y - p.r, d, d);
      }
      ctx.globalAlpha = 1;
    }

    if (mode === 'clearing' && curtainAlpha <= 0.004) {
      mode = 'idle';
      curtainAlpha = 0;
      canvas.classList.add('hidden');
      return;
    }

    rafId = requestAnimationFrame(renderFrame);
  };

  const startLoop = (): void => {
    canvas.classList.remove('hidden');
    if (rafId === null) {
      lastMs = 0;
      renderFrame(performance.now());
    }
  };

  return {
    setBiome(biome: OceanBiomeId): void {
      activeBiome = biome;
    },
    plunge(layer: BubbleCurtainLayer, fadeInSec = 0): void {
      setLayerClass(layer);
      if (particles.length === 0 || mode === 'idle') {
        initField(false);
      }
      if (fadeInSec > 0.02) {
        fadeInStartAlpha = mode === 'idle' ? 0 : curtainAlpha;
        fadeInElapsed = 0;
        fadeInDuration = fadeInSec;
        mode = 'fading_in';
      } else {
        curtainAlpha = 1;
        mode = 'plunging';
      }
      startLoop();
    },
    setLayer(layer: BubbleCurtainLayer): void {
      setLayerClass(layer);
    },
    clear(durationSec = 1.0): void {
      if (mode === 'idle' || mode === 'clearing') return;
      clearStartAlpha = Math.max(0.05, curtainAlpha);
      clearElapsed = 0;
      clearDuration = durationSec;
      mode = 'clearing';
    },
    keepAmbient(layer: BubbleCurtainLayer = 'behind-insights'): void {
      setLayerClass(layer);
      mode = 'ambient';
      curtainAlpha = 1;
      initField(true);
      startLoop();
    },
    stop(): void {
      mode = 'idle';
      curtainAlpha = 0;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      canvas.classList.add('hidden');
    },
    isActive(): boolean {
      return mode !== 'idle';
    },
  };
}
