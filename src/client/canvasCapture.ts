/**
 * High-resolution WebGL scene snapshot & Dive Expedition Postcard generator
 * for crisp clue photos and trophy cards attached to Reddit comments.
 */

export type DivePostcardMeta = {
  trenchName: string;
  trenchNumber: number;
  groupName: string;
  rank: 'S' | 'A' | 'B' | 'C';
  totalScore: number;
  seekTimeSec: number;
  sonarPingsUsed: number;
  artifactEmoji: string;
  artifactName: string;
  depthMeters: number;
  surfaceType: string;
  hasFlashlight: boolean;
  badges: ReadonlyArray<string>;
  modifierBadge?: string;
  streakDays?: number;
  sectorPoint?: { x: number; z: number } | null;
};

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/** Synchronously renders current WebGL scene and captures a sharp high-res image data URL. */
export function captureCanvasHighResSnapshot(
  glCanvas: HTMLCanvasElement,
  renderNow: () => void,
  opts?: { maxWidth?: number; format?: 'image/jpeg' | 'image/png'; quality?: number }
): string | null {
  const maxWidth = opts?.maxWidth ?? 840;
  const format = opts?.format ?? 'image/jpeg';
  const quality = opts?.quality ?? 0.9;

  try {
    renderNow();
    const srcW = Math.max(1, glCanvas.width);
    const srcH = Math.max(1, glCanvas.height);
    const w = Math.min(maxWidth, Math.max(srcW, Math.min(maxWidth, 640)));
    const h = Math.max(180, Math.round((w * srcH) / srcW));

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const ctx = off.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(glCanvas, 0, 0, w, h);
    return format === 'image/png' ? off.toDataURL('image/png') : off.toDataURL('image/jpeg', quality);
  } catch {
    return null;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Composites a crisp 840x472 Dive Expedition Postcard from a scenic spark-free 3D WebGL screenshot
 * with clean score, rank medal, hide summary, and trench branding for Reddit comments.
 */
export async function buildDivePostcardImage(params: {
  backdropDataUrl: string | null;
  glCanvas: HTMLCanvasElement;
  renderNow: () => void;
  meta: DivePostcardMeta;
}): Promise<string | null> {
  const { backdropDataUrl, glCanvas, renderNow, meta } = params;
  const W = 840;
  const H = 472;

  try {
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const ctx = off.getContext('2d');
    if (!ctx) return null;

    let bgDrawn = false;
    if (backdropDataUrl) {
      const img = await loadImageElement(backdropDataUrl);
      if (img && img.width > 0 && img.height > 0) {
        const scale = Math.max(W / img.width, H / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
        bgDrawn = true;
      }
    }

    if (!bgDrawn) {
      renderNow();
      const srcW = Math.max(1, glCanvas.width);
      const srcH = Math.max(1, glCanvas.height);
      const scale = Math.max(W / srcW, H / srcH);
      const dw = srcW * scale;
      const dh = srcH * scale;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(glCanvas, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
    }

    // Top & bottom contrast gradients for crisp readable expedition overlay
    const topGrad = ctx.createLinearGradient(0, 0, 0, 120);
    topGrad.addColorStop(0, 'rgba(2, 16, 28, 0.74)');
    topGrad.addColorStop(1, 'rgba(2, 16, 28, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 120);

    const botGrad = ctx.createLinearGradient(0, H - 175, 0, H);
    botGrad.addColorStop(0, 'rgba(2, 14, 26, 0)');
    botGrad.addColorStop(0.45, 'rgba(2, 16, 28, 0.72)');
    botGrad.addColorStop(1, 'rgba(2, 12, 22, 0.94)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H - 175, W, 175);

    // Subtle cyan border frame
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.36)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);

    // Top-left header pill
    const headerText = `🌊 ${meta.trenchName.toUpperCase()} · TRENCH #${meta.trenchNumber} · ${meta.groupName.toUpperCase()}`;
    ctx.font = '800 14px system-ui, -apple-system, Segoe UI, sans-serif';
    const headerW = Math.min(W - 220, ctx.measureText(headerText).width + 28);
    ctx.fillStyle = 'rgba(6, 28, 44, 0.78)';
    roundRectPath(ctx, 20, 18, headerW, 34, 17);
    ctx.fill();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#a5f3fc';
    ctx.textBaseline = 'middle';
    ctx.fillText(headerText, 34, 35);

    // Top-right Rank & Score medallion
    const medalColor =
      meta.rank === 'S'
        ? '#facc15'
        : meta.rank === 'A'
          ? '#38bdf8'
          : meta.rank === 'B'
            ? '#34d399'
            : '#cbd5e1';
    ctx.fillStyle = 'rgba(4, 22, 36, 0.84)';
    roundRectPath(ctx, W - 182, 18, 162, 54, 14);
    ctx.fill();
    ctx.strokeStyle = medalColor;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = medalColor;
    ctx.font = '900 28px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(meta.rank, W - 150, 46);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 20px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(meta.totalScore.toLocaleString(), W - 122, 39);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '800 10px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('EXPEDITION PTS', W - 122, 57);

    // Bottom info card
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ecfeff';
    ctx.font = '900 22px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('ALL 3 SQUAD ARTIFACTS UNCOVERED', 22, H - 84);

    const hideSummary = `Hidden ${meta.artifactEmoji} ${meta.artifactName} on ${meta.surfaceType} (${meta.depthMeters}m deep)`;
    const runStats = `⏱️ ${meta.seekTimeSec.toFixed(1)}s Seek   ·   📡 ${meta.sonarPingsUsed} Sonar   ·   ${meta.hasFlashlight ? '🔦 Dive Torch Found' : '🌑 No Torch Run'}`;
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 15px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(hideSummary, 22, H - 56);
    ctx.fillStyle = '#67e8f9';
    ctx.font = '800 14px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(runStats, 22, H - 30);

    // Bottom-right style badges + optional fuzzy Sector Clue Radar for comment detectives
    if (meta.sectorPoint) {
      const rCx = W - 82;
      const rCy = H - 154;
      const rRad = 52;
      ctx.save();
      ctx.beginPath();
      ctx.arc(rCx, rCy, rRad, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(4, 24, 38, 0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.62)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Subtle radar rings & crosshairs
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.22)';
      ctx.lineWidth = 1;
      for (const ring of [0.36, 0.68]) {
        ctx.beginPath();
        ctx.arc(rCx, rCy, rRad * ring, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(rCx - rRad + 6, rCy);
      ctx.lineTo(rCx + rRad - 6, rCy);
      ctx.moveTo(rCx, rCy - rRad + 6);
      ctx.lineTo(rCx, rCy + rRad - 6);
      ctx.stroke();

      // Fuzzy deterministic clue circle (intentionally ±22m vague for detective fun!)
      const jitterX = Math.sin(meta.totalScore * 0.13 + meta.depthMeters) * 20;
      const jitterZ = Math.cos(meta.totalScore * 0.19 + meta.seekTimeSec) * 20;
      const nx = Math.max(-0.72, Math.min(0.72, (meta.sectorPoint.x + jitterX) / 192));
      const nz = Math.max(-0.72, Math.min(0.72, (meta.sectorPoint.z + jitterZ) / 240));
      const bx = rCx + nx * (rRad - 14);
      const by = rCy + nz * (rRad - 14);
      ctx.beginPath();
      ctx.arc(bx, by, 13, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.26)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = '900 13px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', bx, by + 1);

      ctx.fillStyle = '#a5f3fc';
      ctx.font = '800 9px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('CLUE SECTOR', rCx, rCy + rRad + 11);
      ctx.restore();
    }

    const extraBadges: string[] = [...meta.badges];
    if (meta.streakDays && meta.streakDays >= 2) {
      extraBadges.unshift(`🔥 ${meta.streakDays}D STREAK`);
    }
    if (meta.modifierBadge && !meta.modifierBadge.includes('CLASSIC')) {
      extraBadges.push(meta.modifierBadge);
    }
    if (extraBadges.length > 0) {
      const badgeLine = extraBadges.slice(0, 2).join('  ·  ');
      ctx.font = '800 12px system-ui, -apple-system, Segoe UI, sans-serif';
      const bw = Math.min(340, ctx.measureText(badgeLine).width + 24);
      ctx.fillStyle = 'rgba(13, 148, 136, 0.34)';
      roundRectPath(ctx, W - bw - 20, H - 46, bw, 28, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#ccfbf1';
      ctx.textAlign = 'center';
      ctx.fillText(badgeLine, W - bw * 0.5 - 20, H - 32);
    }

    return off.toDataURL('image/jpeg', 0.91);
  } catch {
    return captureCanvasHighResSnapshot(glCanvas, renderNow, { maxWidth: 840, format: 'image/jpeg', quality: 0.9 });
  }
}
