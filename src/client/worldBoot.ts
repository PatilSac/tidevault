import * as THREE from 'three';
import type { DailyDiveSpec } from '../shared/dailyDive';
import type { OceanAudio } from './oceanAudio';
import { isMobileViewport } from './oceanShaders';
import { buildOceanWorldAsync } from './oceanWorld';
import { DiveSimulation, type SimCallbacks } from './diveSim';

export type OceanEngine = {
  sim: DiveSimulation;
  renderer: THREE.WebGLRenderer;
  isMobile: boolean;
  resize: (width: number, height: number) => void;
};

export async function createOceanEngineAsync(params: {
  canvas: HTMLCanvasElement;
  renderer?: THREE.WebGLRenderer;
  dive: DailyDiveSpec;
  audio: OceanAudio;
  callbacks: SimCallbacks;
  onProgress?: (pct: number, label: string) => void;
}): Promise<OceanEngine> {
  const mobile = isMobileViewport();
  const renderer =
    params.renderer ??
    new THREE.WebGLRenderer({
      antialias: false,
      canvas: params.canvas,
      powerPreference: mobile ? 'default' : 'high-performance',
    });
  renderer.toneMapping = THREE.NoToneMapping;
  const maxDpr = mobile ? 2.0 : 1.75;
  const initW = Math.max(2, window.innerWidth);
  const initH = Math.max(2, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(initW, initH);

  const camera = new THREE.PerspectiveCamera(72, initW / initH, 0.3, 550);
  const world = await buildOceanWorldAsync(renderer, params.dive, camera, params.onProgress);

  const sim = new DiveSimulation({
    world,
    dive: params.dive,
    camera,
    audio: params.audio,
    callbacks: params.callbacks,
  });

  const resize = (width: number, height: number): void => {
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(width, height);
    sim.resize(width, height);
  };

  return { sim, renderer, isMobile: mobile, resize };
}
