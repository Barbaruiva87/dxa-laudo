/**
 * Parser 100% local para as 2 telas Hologic Horizon Wi de Composição Corporal:
 * - Tela 1: Whole Body (12 colunas: Área, CMO, DMO, Gordura, Magra, Magra+CMO, Total, Gordura%, T/Z)
 * - Tela 2: Advanced Body Composition (Mapa colorido + Resumo + Índices de Adiposidade/TAV + Índices de Massa Magra)
 */

import { detectHologicRegions, enhanceForOcr } from '../imagePreprocess.js';
import { recognizeCanvas } from '../ocrEngine.js';
import { parseMetadataText } from './hologicParser.js';

function cleanNum(str) {
  if (!str) return null;
  const s = String(str)
    .replace(/[—–−]/g, '-')
    .replace(/\s+/g, '')
    .replace(',', '.');
  const m = s.match(/^-?\d+(?:\.\d+)?$/);
  if (!m) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseNums(str) {
  const norm = String(str || '')
    .replace(/[—–−]/g, '-')
    .replace(/-\s+(\d)/g, '-$1');
  return (norm.match(/-?\d+(?:[.,]\d+)?/g) || [])
    .map(cleanNum)
    .filter((n) => n !== null);
}

function fixDecimal(val, decimals) {
  if (val === null || val === undefined) return null;
  if (Number.isInteger(val) && Math.abs(val) >= Math.pow(10, decimals)) {
    return Number((val / Math.pow(10, decimals)).toFixed(decimals));
  }
  return val;
}

function fixPct(val) {
  if (val === null) return null;
  if (Number.isInteger(val) && val >= 100 && val <= 999) {
    return Number((val / 10).toFixed(1));
  }
  return val;
}

/**
 * Parseia Tela 1 (Whole Body): Área, CMO, DMO, Gordura(g), Magra(g), Magra+CMO(g), Total(g), Gordura(%), T, PR, Z, AM
 */
export function parseWholeBodyTableText(text) {
  const lines = String(text || '')
    .replace(/[—–−]/g, '-')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Junta rótulos quebrados (ex: "Braço" + "D", "Coluna" + "T", "Coluna" + "L")
  const merged = [];
  for (let i = 0; i < lines.length; i++) {
    const curr = lines[i];
    if (parseNums(curr).length === 0 && i + 1 < lines.length && /^(Bra[çc]o|Coluna)$/i.test(curr)) {
      merged.push(`${curr} ${lines[i + 1]}`);
      i++;
    } else {
      merged.push(curr);
    }
  }

  const out = {
    limbs: {
      leftArm: { bmd: null, bmc: null, leanG: null },
      rightArm: { bmd: null, bmc: null, leanG: null },
      leftLeg: { bmd: null, bmc: null, leanG: null },
      rightLeg: { bmd: null, bmc: null, leanG: null },
    },
  };

  for (const line of merged) {
    let key = null;
    let rest = line;
    if (/^(?:Bra[çc]o|Braco)\s*E\b/i.test(line)) {
      key = 'leftArm';
      rest = line.replace(/^(?:Bra[çc]o|Braco)\s*E\b/i, '');
    } else if (/^(?:Bra[çc]o|Braco)\s*D\b/i.test(line)) {
      key = 'rightArm';
      rest = line.replace(/^(?:Bra[çc]o|Braco)\s*D\b/i, '');
    } else if (/^(?:Perna|Pema)\s*E\b/i.test(line)) {
      key = 'leftLeg';
      rest = line.replace(/^(?:Perna|Pema)\s*E\b/i, '');
    } else if (/^(?:Perna|Pema)\s*D\b/i.test(line)) {
      key = 'rightLeg';
      rest = line.replace(/^(?:Perna|Pema)\s*D\b/i, '');
    } else if (/^Subtotal\b/i.test(line)) {
      key = 'subtotal';
      rest = line.replace(/^Subtotal\b/i, '');
    } else if (/^Total\b/i.test(line)) {
      key = 'total';
      rest = line.replace(/^Total\b/i, '');
    }

    if (!key) continue;
    const nums = parseNums(rest);
    if (nums.length < 7) continue;

    // Se houver 8+ colunas: [area, bmc, bmd, fatG, leanG, leanBmcG, totalG, fatPct]
    // Se houver 7 colunas (Area faltando): [bmc, bmd, fatG, leanG, leanBmcG, totalG, fatPct]
    const offset = nums.length === 7 ? -1 : 0;
    const bmc = fixDecimal(nums[1 + offset], 2);
    const bmd = fixDecimal(nums[2 + offset], 3);
    const fatG = fixDecimal(nums[3 + offset], 1);
    const leanG = fixDecimal(nums[4 + offset], 1);
    const totalG = fixDecimal(nums[6 + offset], 1);
    const fatPct = fixPct(nums[7 + offset] ?? null);

    if (key in out.limbs) {
      out.limbs[key] = { bmd, bmc, leanG };
    } else if (key === 'subtotal') {
      out.subtotalBmd = bmd;
    } else if (key === 'total') {
      out.bmdTotal = bmd;
      out.bmcTotalG = bmc;
      if (fatG !== null) out.fatTotalKg = Number((fatG / 1000).toFixed(2));
      if (leanG !== null) out.leanTotalKg = Number((leanG / 1000).toFixed(2));
      if (leanG !== null && totalG > 0) {
        out.leanPercent = Number(((leanG / totalG) * 100).toFixed(1));
      }
      if (fatPct !== null) out.fatPercent = fatPct;
      if (nums.length >= 12) {
        out.tScoreTotal = fixDecimal(nums[8], 1);
        out.zScoreTotal = fixDecimal(nums[10], 1);
      }
    }
  }

  const lArm = out.limbs.leftArm.leanG;
  const rArm = out.limbs.rightArm.leanG;
  const lLeg = out.limbs.leftLeg.leanG;
  const rLeg = out.limbs.rightLeg.leanG;
  if (lArm && rArm && lLeg && rLeg) {
    out.almKg = Number(((lArm + rArm + lLeg + rLeg) / 1000).toFixed(2));
  }

  return out;
}

export async function parseWholeBodyScreen(canvas, meta = {}, onProgress) {
  const regions = detectHologicRegions(canvas);
  onProgress?.('Lendo tabela de Corpo Inteiro...', 75);
  const tableCanvas = enhanceForOcr(canvas, regions.tableRect, {
    scale: 3.0,
    removeGridBorders: true,
  });
  const tableOcr = await recognizeCanvas(tableCanvas, { psm: 6 });
  const parsed = parseWholeBodyTableText(tableOcr.text);
  return { meta, bodyComp: parsed };
}

/**
 * Parseia Tela 2 (Advanced Body Composition):
 * - Painel esquerdo (metadados)
 * - Resumo dos resultados (inferior esquerdo)
 * - Índices de adiposidade + TAV + Índices de massa magra (inferior direito)
 */
export async function parseBodyCompIndicesScreen(canvas, onProgress) {
  const { width, height } = canvas;

  onProgress?.('Lendo metadados do paciente...', 25);
  const leftCanvas = enhanceForOcr(
    canvas,
    { x: 0, y: 0, w: Math.round(width * 0.29), h: Math.round(height * 0.50) },
    { scale: 2.2, removeGridBorders: false }
  );
  const leftOcr = await recognizeCanvas(leftCanvas, { psm: 6 });
  const meta = parseMetadataText(leftOcr.text);

  onProgress?.('Lendo resumo de gordura e massa magra...', 55);
  const resCanvas = enhanceForOcr(
    canvas,
    {
      x: 0,
      y: Math.round(height * 0.67),
      w: Math.round(width * 0.61),
      h: Math.round(height * 0.31),
    },
    { scale: 3.0, removeGridBorders: true }
  );
  const resOcr = await recognizeCanvas(resCanvas, { psm: 6 });

  onProgress?.('Lendo índices de adiposidade, TAV e massa magra...', 80);
  const idxCanvas = enhanceForOcr(
    canvas,
    {
      x: Math.round(width * 0.64),
      y: Math.round(height * 0.63),
      w: Math.round(width * 0.36),
      h: Math.round(height * 0.37),
    },
    { scale: 3.0, removeGridBorders: true }
  );
  const idxOcr = await recognizeCanvas(idxCanvas, { psm: 6 });

  const bodyComp = {};

  // Parseia Resumo inferior esquerdo (Total, Androide, Ginoide)
  const resLines = resOcr.text
    .replace(/[—–−]/g, '-')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = 0; i < resLines.length; i++) {
    let line = resLines[i];
    if (/^(Androide|Gin[oó]ide)$/i.test(line) && i + 1 < resLines.length) {
      line = `${line} ${resLines[i + 1]}`;
      i++;
    }
    if (/^Total\b/i.test(line)) {
      const nums = parseNums(line.replace(/^Total\b/i, ''));
      if (nums.length >= 4) {
        bodyComp.fatTotalKg = Number((nums[0] / 1000).toFixed(2));
        bodyComp.fatPercent = fixPct(nums[3]);
      }
    } else if (/^Androide\b/i.test(line)) {
      const nums = parseNums(line.replace(/^Androide(?:\s*\(A\))?/i, ''));
      if (nums.length >= 4) bodyComp.androidFatPercent = fixPct(nums[3]);
    } else if (/^Gin[oó]ide\b/i.test(line)) {
      const nums = parseNums(line.replace(/^Gin[oó]ide(?:\s*\(G\))?/i, ''));
      if (nums.length >= 4) bodyComp.gynoidFatPercent = fixPct(nums[3]);
    }
  }

  // Parseia Índices direitos (Adiposidade + TAV + Massa Magra)
  const idxText = idxOcr.text.replace(/,/g, '.');

  const fatPctM = idxText.match(/%\s*de\s*gordura\s*corporal\s*total[^\d]*(\d+(?:\.\d+)?)/i);
  if (fatPctM) bodyComp.fatPercent = fixPct(Number(fatPctM[1]));

  const fmiM = idxText.match(/Massa\s*adipos[ao]\s*\/\s*altura[^\d]*(\d+(?:\.\d+)?)/i);
  if (fmiM) bodyComp.fmiDirect = fixPct(Number(fmiM[1]));

  const agM = idxText.match(/Taxa\s*androide\s*\/\s*gin[oó]ide[^\d]*(\d+(?:\.\d+)?)/i);
  if (agM) {
    let ag = Number(agM[1]);
    if (Number.isInteger(ag) && ag >= 50 && ag <= 300) ag = Number((ag / 100).toFixed(2));
    bodyComp.agRatioDirect = ag;
  }

  const vatMassM = idxText.match(/Massa\s*de\s*TAV[^\d]*(\d+(?:\.\d+)?)/i);
  if (vatMassM) bodyComp.vatMassG = Math.round(Number(vatMassM[1]));

  const vatVolM = idxText.match(/Volume\s*de\s*TAV[^\d]*(\d+(?:\.\d+)?)/i);
  if (vatVolM) bodyComp.vatVolumeCm3 = Math.round(Number(vatVolM[1]));

  const vatAreaM = idxText.match(/[ÁA]rea\s*de\s*TAV[^\d]*(\d+(?:\.\d+)?)/i);
  if (vatAreaM) bodyComp.vatAreaCm2 = Math.round(Number(vatAreaM[1]));

  const lmiM = idxText.match(/^\s*Massa\s*magra\s*\/\s*altura[^\d]*(\d+(?:\.\d+)?)/im);
  if (lmiM) bodyComp.lmiDirect = fixPct(Number(lmiM[1]));

  const almiM = idxText.match(/Ap[êe]ndice\s*Massa\s*magra\s*\/\s*altura[^\d]*(\d+(?:\.\d+)?)/i);
  if (almiM) {
    let almi = Number(almiM[1]);
    if (Number.isInteger(almi) && almi >= 200 && almi <= 1500) {
      almi = Number((almi / 100).toFixed(2));
    }
    bodyComp.almiDirect = almi;
  }

  return { meta, bodyComp };
}
