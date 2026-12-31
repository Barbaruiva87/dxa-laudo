/**
 * Parser estruturado para telas de Composição Corporal por DXA (Hologic).
 */

import { enhanceForOcr } from '../imagePreprocess.js';
import { recognizeCanvas } from '../ocrEngine.js';

function num(s) {
  if (!s) return null;
  const n = Number(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export async function parseBodyCompScreen(canvas, onProgress) {
  onProgress?.('Lendo tela de Composição Corporal...', 60);
  const enhanced = enhanceForOcr(
    canvas,
    { x: 0, y: 0, w: canvas.width, h: canvas.height },
    { scale: 2, removeGridBorders: true }
  );
  const { text } = await recognizeCanvas(enhanced, { psm: 6 });

  const out = {};
  const bmdM = text.match(/Total[^\n\r]*?(\d[.,]\d{3})/i);
  if (bmdM) out.bmdTotal = num(bmdM[1]);

  const fatPctM = text.match(/(?:%?\s*Gordura|Total\s*%?\s*Fat)[^\d]*(\d{1,2}[.,]\d)/i);
  if (fatPctM) out.fatPercent = num(fatPctM[1]);

  const androidM = text.match(/Androide?[^\d]*(\d{1,2}[.,]\d)/i);
  if (androidM) out.androidFatPercent = num(androidM[1]);

  const gynoidM = text.match(/Gin[oó]ide?[^\d]*(\d{1,2}[.,]\d)/i);
  if (gynoidM) out.gynoidFatPercent = num(gynoidM[1]);

  const rmrM = text.match(/(?:RMR|Taxa\s+metab[oó]lica)[^\d]*(\d{3,4})/i);
  if (rmrM) out.rmrKcal = parseInt(rmrM[1], 10);

  return out;
}
