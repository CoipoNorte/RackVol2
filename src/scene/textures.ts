import * as THREE from 'three';

export interface RaisedFloorTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface RackSharedTextures {
  frontMap: THREE.CanvasTexture;
  frontEmissive: THREE.CanvasTexture;
  frontBump: THREE.CanvasTexture;
  rearMap: THREE.CanvasTexture;
  sideMap: THREE.CanvasTexture;
  topMap: THREE.CanvasTexture;
}

export interface BlowerClothTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Textura PBR de piso técnico elevado (2×2 baldosas de 0.60 m = 1.20 m × 1.20 m por repetición).
 */
export function createRaisedFloorTextures(maxAnisotropy: number): RaisedFloorTextures {
  const size = 512;
  const half = size / 2;
  const [cMap, ctx] = makeCanvas(size, size);
  const [cBump, bCtx] = makeCanvas(size, size);
  const [cRough, rCtx] = makeCanvas(size, size);
  const rand = seededRandom(4201);

  const tones = ['#526071', '#4c5a6b', '#566577', '#4e5c6d'];
  const roughTones = ['#a8a8a8', '#b0b0b0', '#a3a3a3', '#adadad'];

  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const idx = ty * 2 + tx;
      const x0 = tx * half;
      const y0 = ty * half;

      ctx.fillStyle = tones[idx];
      ctx.fillRect(x0, y0, half, half);

      bCtx.fillStyle = '#d4d4d4';
      bCtx.fillRect(x0, y0, half, half);

      rCtx.fillStyle = roughTones[idx];
      rCtx.fillRect(x0, y0, half, half);

      // Micro-grano antiestático HPL
      for (let i = 0; i < 900; i++) {
        const px = x0 + 4 + rand() * (half - 8);
        const py = y0 + 4 + rand() * (half - 8);
        const bright = rand() > 0.5;
        ctx.fillStyle = bright ? 'rgba(226,232,240,0.045)' : 'rgba(15,23,42,0.055)';
        ctx.fillRect(px, py, 2, 2);
        bCtx.fillStyle = bright ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
        bCtx.fillRect(px, py, 2, 2);
      }

      // Una de cada 4 baldosas con sutil trama de micro-perforación de piso técnico
      if (idx === 1) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
        bCtx.fillStyle = '#707070';
        for (let py = y0 + 28; py <= y0 + half - 28; py += 16) {
          for (let px = x0 + 28; px <= x0 + half - 28; px += 16) {
            ctx.fillRect(px - 2, py - 2, 4, 4);
            bCtx.fillRect(px - 2, py - 2, 4, 4);
          }
        }
      }

      // Bisel interior claro y junta metálica oscura
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x0 + 4, y0 + 4, half - 8, half - 8);

      ctx.strokeStyle = '#252e3a';
      ctx.lineWidth = 4;
      ctx.strokeRect(x0 + 1, y0 + 1, half - 2, half - 2);

      bCtx.strokeStyle = '#262626';
      bCtx.lineWidth = 5;
      bCtx.strokeRect(x0 + 1, y0 + 1, half - 2, half - 2);

      rCtx.strokeStyle = '#666666';
      rCtx.lineWidth = 4;
      rCtx.strokeRect(x0 + 1, y0 + 1, half - 2, half - 2);

      // Tornillos / apoyos de esquina del pedestal
      const corners = [
        [x0 + 12, y0 + 12],
        [x0 + half - 12, y0 + 12],
        [x0 + 12, y0 + half - 12],
        [x0 + half - 12, y0 + half - 12],
      ];
      ctx.fillStyle = 'rgba(30, 41, 59, 0.48)';
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const configure = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(cMap, true),
    bumpMap: configure(cBump, false),
    roughnessMap: configure(cRough, false),
  };
}

/**
 * Texturas compartidas para todos los gabinetes/racks de servidores.
 */
export function createRackSharedTextures(maxAnisotropy: number): RackSharedTextures {
  const rand = seededRandom(1337);
  const aniso = Math.min(8, maxAnisotropy);

  // --- FRENTE ---
  const [fCanvas, fCtx] = makeCanvas(256, 512);
  const [eCanvas, eCtx] = makeCanvas(256, 512);
  const [bCanvas, bCtx] = makeCanvas(256, 512);

  fCtx.fillStyle = '#1b222c';
  fCtx.fillRect(0, 0, 256, 512);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 256, 512);
  bCtx.fillStyle = '#d0d0d0';
  bCtx.fillRect(0, 0, 256, 512);

  // Marco exterior metálico y rieles 19"
  fCtx.strokeStyle = '#334155';
  fCtx.lineWidth = 10;
  fCtx.strokeRect(5, 5, 246, 502);

  fCtx.fillStyle = '#0f141b';
  fCtx.fillRect(24, 22, 208, 468);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(24, 22, 208, 468);

  // Rieles verticales de montaje con marcas U
  fCtx.fillStyle = '#3b4656';
  fCtx.fillRect(24, 22, 10, 468);
  fCtx.fillRect(222, 22, 10, 468);

  // Servidores 1U/2U/4U visibles tras la malla frontal
  let y = 30;
  while (y < 476) {
    const unitRoll = rand();
    const h = unitRoll < 0.45 ? 12 : unitRoll < 0.8 ? 22 : 34;
    if (y + h > 480) break;

    const isBlank = rand() < 0.16;
    if (isBlank) {
      fCtx.fillStyle = '#131922';
      fCtx.fillRect(38, y, 180, h - 2);
    } else {
      const shade = 34 + Math.floor(rand() * 20);
      fCtx.fillStyle = `rgb(${shade}, ${shade + 7}, ${shade + 16})`;
      fCtx.fillRect(38, y, 180, h - 2);

      // Bahías de discos / rejilla del servidor
      fCtx.fillStyle = '#11161e';
      const bays = h >= 22 ? 6 : 8;
      const bw = Math.floor(126 / bays);
      for (let b = 0; b < bays; b++) {
        fCtx.fillRect(46 + b * bw, y + 3, bw - 3, Math.max(4, h - 8));
      }

      // Acento metálico de tirador
      fCtx.fillStyle = '#64748b';
      fCtx.fillRect(40, y + 2, 3, Math.max(4, h - 6));
      fCtx.fillRect(213, y + 2, 3, Math.max(4, h - 6));

      // LEDs de estado sutiles
      const ledCount = 1 + Math.floor(rand() * 3);
      for (let l = 0; l < ledCount; l++) {
        const lx = 182 + l * 9;
        const ly = y + Math.floor(h * 0.45);
        const cRoll = rand();
        const color = cRoll < 0.68 ? '#10b981' : cRoll < 0.9 ? '#38bdf8' : '#f59e0b';
        fCtx.fillStyle = color;
        fCtx.fillRect(lx, ly, 4, 3);
        eCtx.fillStyle = color;
        eCtx.fillRect(lx, ly, 4, 3);
      }
    }

    // Separador entre unidades
    fCtx.fillStyle = '#090d12';
    fCtx.fillRect(38, y + h - 2, 180, 2);
    y += h;
  }

  // Malla perforada semitransparente sobre la puerta frontal
  fCtx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  bCtx.fillStyle = '#909090';
  for (let py = 26; py < 486; py += 6) {
    for (let px = 36; px < 220; px += 6) {
      fCtx.fillRect(px, py, 2, 2);
      bCtx.fillRect(px, py, 2, 2);
    }
  }

  // Manilla vertical abatible en el borde derecho
  fCtx.fillStyle = '#64748b';
  fCtx.fillRect(228, 224, 10, 62);
  fCtx.fillStyle = '#1e293b';
  fCtx.fillRect(230, 230, 6, 50);
  fCtx.fillStyle = '#cbd5e1';
  fCtx.fillRect(231, 236, 4, 18);

  // Franja fina superior azul-acero para identificar el frente
  fCtx.fillStyle = '#38bdf8';
  fCtx.fillRect(24, 12, 208, 4);
  eCtx.fillStyle = '#0284c7';
  eCtx.fillRect(24, 12, 208, 3);

  // --- POSTERIOR ---
  const [rCanvas, rCtx] = makeCanvas(256, 512);
  rCtx.fillStyle = '#1c2430';
  rCtx.fillRect(0, 0, 256, 512);
  rCtx.strokeStyle = '#334155';
  rCtx.lineWidth = 10;
  rCtx.strokeRect(5, 5, 246, 502);
  // Puerta trasera doble hoja perforada
  rCtx.fillStyle = '#131922';
  rCtx.fillRect(22, 22, 102, 468);
  rCtx.fillRect(132, 22, 102, 468);
  rCtx.fillStyle = 'rgba(100,116,139,0.2)';
  for (let py = 32; py < 480; py += 8) {
    rCtx.fillRect(30, py, 86, 3);
    rCtx.fillRect(140, py, 86, 3);
  }
  rCtx.fillStyle = '#475569';
  rCtx.fillRect(125, 20, 6, 472);
  rCtx.fillRect(116, 232, 6, 46);

  // --- LATERAL ---
  const [sCanvas, sCtx] = makeCanvas(256, 512);
  sCtx.fillStyle = '#252f3d';
  sCtx.fillRect(0, 0, 256, 512);
  sCtx.strokeStyle = '#18202a';
  sCtx.lineWidth = 8;
  sCtx.strokeRect(4, 4, 248, 504);
  sCtx.strokeStyle = '#384659';
  sCtx.lineWidth = 3;
  sCtx.strokeRect(18, 22, 220, 224);
  sCtx.strokeRect(18, 260, 220, 228);
  // Cerraduras de panel lateral y pequeñas rejillas
  sCtx.fillStyle = '#151c24';
  sCtx.fillRect(116, 32, 24, 10);
  sCtx.fillRect(116, 270, 24, 10);
  for (let i = 0; i < 6; i++) {
    sCtx.fillRect(36, 434 + i * 7, 184, 3);
  }

  // --- TECHO ---
  const [tCanvas, tCtx] = makeCanvas(256, 256);
  tCtx.fillStyle = '#2b3646';
  tCtx.fillRect(0, 0, 256, 256);
  tCtx.strokeStyle = '#475569';
  tCtx.lineWidth = 8;
  tCtx.strokeRect(4, 4, 248, 248);
  // Pasacables con escobilla
  tCtx.fillStyle = '#131922';
  tCtx.fillRect(30, 28, 72, 26);
  tCtx.fillRect(154, 28, 72, 26);
  tCtx.strokeStyle = '#475569';
  tCtx.lineWidth = 2;
  tCtx.strokeRect(30, 28, 72, 26);
  tCtx.strokeRect(154, 28, 72, 26);

  const wrap = (c: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = aniso;
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    frontMap: wrap(fCanvas, true),
    frontEmissive: wrap(eCanvas, true),
    frontBump: wrap(bCanvas, false),
    rearMap: wrap(rCanvas, true),
    sideMap: wrap(sCanvas, true),
    topMap: wrap(tCanvas, true),
  };
}

/**
 * Etiqueta nítida en la cubierta superior de cada rack (ej. R-01).
 */
export function createRackBadgeTexture(label: string, isTallest: boolean, isWarning: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 112);
  ctx.clearRect(0, 0, 256, 112);

  const bg = isWarning ? '#dc2626' : isTallest ? '#d97706' : '#f8fafc';
  const fg = isWarning || isTallest ? '#ffffff' : '#0f172a';
  const border = isWarning ? '#fecaca' : isTallest ? '#fde68a' : '#94a3b8';

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(8, 8, 240, 96, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = '700 54px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = label.length > 7 ? `${label.slice(0, 6)}…` : label;
  ctx.fillText(text, 128, 59);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Textura de tela alumínica roja (nylon ripstop con ribete y brillo metálico aluminizado)
 * para la puerta de prueba Fan Test Integrity.
 */
export function createBlowerClothTextures(maxAnisotropy: number): BlowerClothTextures {
  const w = 512;
  const h = 1024;
  const [cMap, ctx] = makeCanvas(w, h);
  const [cBump, bCtx] = makeCanvas(w, h);
  const [cRough, rCtx] = makeCanvas(w, h);

  // Base roja intensa con suave gradiente de tensión y reflejo aluminizado
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#c81e2b');
  grad.addColorStop(0.32, '#dc2626');
  grad.addColorStop(0.55, '#b91c1c');
  grad.addColorStop(0.8, '#d2232a');
  grad.addColorStop(1, '#991b1b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#787878';
  rCtx.fillRect(0, 0, w, h);

  // Trama ripstop fina
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1;
  bCtx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  bCtx.lineWidth = 1;
  for (let x = 0; x < w; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, h);
    bCtx.stroke();
  }
  for (let y = 0; y < h; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  // Pliegues sutiles de tela tensada hacia la abertura inferior del ventilador
  const fanCx = w * 0.5;
  const fanCy = h * 0.78;
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const x2 = fanCx + Math.cos(angle) * 380;
    const y2 = fanCy + Math.sin(angle) * 520;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,220,220,0.08)' : 'rgba(60,0,0,0.12)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(fanCx, fanCy);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    bCtx.strokeStyle = i % 2 === 0 ? 'rgba(220,220,220,0.22)' : 'rgba(50,50,50,0.22)';
    bCtx.lineWidth = 12;
    bCtx.beginPath();
    bCtx.moveTo(fanCx, fanCy);
    bCtx.lineTo(x2, y2);
    bCtx.stroke();
  }

  // Refuerzo perimetral aluminizado plateado (sello y costura)
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 26;
  ctx.strokeRect(13, 13, w - 26, h - 26);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 6]);
  ctx.strokeRect(32, 32, w - 64, h - 64);
  ctx.setLineDash([]);

  rCtx.strokeStyle = '#3a3a3a';
  rCtx.lineWidth = 28;
  rCtx.strokeRect(14, 14, w - 28, h - 28);

  // Franja reflectante alumínica superior y banda de identificación
  ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
  ctx.fillRect(38, 128, w - 76, 16);
  ctx.fillRect(38, 250, w - 76, 10);
  rCtx.fillStyle = '#323232';
  rCtx.fillRect(38, 128, w - 76, 16);

  // Emblema técnico "FAN TEST"
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.beginPath();
  ctx.roundRect(92, 158, w - 184, 78, 12);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.font = '700 40px "Space Grotesk", "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FAN TEST', w / 2, 189);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText('INTEGRITY · ENCLOSURE', w / 2, 219);

  // Costura horizontal y solapa de velcro central
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(36, 470);
  ctx.lineTo(w - 36, 470);
  ctx.stroke();
  ctx.setLineDash([]);

  // Ventana pequeña de inspección transparente/grisácea
  ctx.fillStyle = 'rgba(30, 41, 59, 0.55)';
  ctx.fillRect(156, 310, 200, 110);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 5;
  ctx.strokeRect(156, 310, 200, 110);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(180, 398);
  ctx.lineTo(250, 326);
  ctx.moveTo(214, 398);
  ctx.lineTo(274, 336);
  ctx.stroke();

  const wrap = (c: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = Math.min(8, maxAnisotropy);
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: wrap(cMap, true),
    bumpMap: wrap(cBump, false),
    roughnessMap: wrap(cRough, false),
  };
}

/**
 * Textura suave de nube/niebla para partículas del gas inerte.
 */
export function createMistPuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 64, y: 64, r: 58, a: 0.55 },
    { x: 46, y: 58, r: 38, a: 0.36 },
    { x: 82, y: 60, r: 36, a: 0.34 },
    { x: 62, y: 48, r: 34, a: 0.3 },
    { x: 66, y: 78, r: 36, a: 0.3 },
  ];

  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r);
    g.addColorStop(0, `rgba(255,255,255,${p.a})`);
    g.addColorStop(0.5, `rgba(224,242,254,${p.a * 0.52})`);
    g.addColorStop(1, 'rgba(224,242,254,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sombra de contacto suave rectangular bajo el zócalo del terrario.
 */
export function createSoftShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.filter = 'blur(18px)';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.roundRect(34, 34, size - 68, size - 68, 12);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
