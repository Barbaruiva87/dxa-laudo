/**
 * Parser 100% local do Questionário de Histórico do Paciente (Hologic):
 * - OCR de texto + bounding boxes via Tesseract.js
 * - Detector geométrico em Canvas para radio buttons (Sim / Não)
 * - Detector geométrico em Canvas para checkboxes (Medicamentos / Condições)
 */

import { enhanceForOcr } from '../imagePreprocess.js';
import { recognizeCanvas } from '../ocrEngine.js';
import { CONDITION_OPTIONS, MEDICATION_OPTIONS } from '../state.js';

function getDarkDensity(ctx, x, y, w, h, lumaThreshold = 150) {
  const sx = Math.max(0, Math.floor(x));
  const sy = Math.max(0, Math.floor(y));
  const sw = Math.max(1, Math.floor(w));
  const sh = Math.max(1, Math.floor(h));
  const data = ctx.getImageData(sx, sy, sw, sh).data;
  let dark = 0;
  const total = sw * sh;
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (luma < lumaThreshold) dark++;
  }
  return dark / total;
}

/**
 * Mede a densidade do miolo central de um círculo de radio button à esquerda da palavra.
 * Varre pequenas janelas ao redor da posição esperada para achar o pico de tinta do ponto central (◉).
 */
function probeRadioLeftOfWord(ctx, word) {
  const { x0, y0, y1 } = word.bbox;
  const h = Math.max(14, y1 - y0);
  const cy = (y0 + y1) / 2;
  const core = Math.max(6, Math.round(h * 0.34));
  let maxDensity = 0;
  for (let dx = h * 0.45; dx <= h * 1.15; dx += 3) {
    const d = getDarkDensity(ctx, x0 - dx - core / 2, cy - core / 2, core, core, 135);
    if (d > maxDensity) maxDensity = d;
  }
  return maxDensity;
}

/**
 * Mede a densidade estritamente interna de um checkbox à esquerda da palavra:
 * escolhe a janela que minimiza a influência da borda do quadrado (um quadrado vazio tem
 * pelo menos uma janela interna quase 100% branca; um marcado com ✓ tem > 0.14).
 */
function probeCheckboxLeftOfWord(ctx, word) {
  const { x0, y0, y1 } = word.bbox;
  const h = Math.max(14, y1 - y0);
  const cy = (y0 + y1) / 2;
  const inner = Math.max(6, Math.round(h * 0.38));
  let bestInterior = 1;
  for (let dx = h * 0.50; dx <= h * 1.15; dx += 2) {
    const d = getDarkDensity(ctx, x0 - dx - inner / 2, cy - inner / 2, inner, inner, 135);
    if (d < bestInterior) bestInterior = d;
  }
  // Para um quadrado vazio, existe uma posição central puramente branca (bestInterior < 0.05).
  // Para um quadrado marcado com ✓, o traço cruza o centro em todas as posições (bestInterior > 0.14).
  return bestInterior;
}

function normWord(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const QUESTION_KEY_BY_NUMBER = {
  1: 'q1_hipOrVertFx',
  2: 'q2_adultLowTraumaFx',
  3: 'q3_parentHipFx',
  4: 'q4_smoking',
  5: 'q5_glucocorticoids',
  6: 'q6_rheumatoidArthritis',
  7: 'q7_secondaryOsteoporosis',
  8: 'q8_alcohol3Plus',
  9: 'q9_osteoporosisTreatment',
  17: 'q17_preMenopause',
  19: 'q19_amenorrhea6m',
};

const MED_ANCHORS = [
  { anchor: 'actonel', label: MEDICATION_OPTIONS[0] },
  { anchor: 'boniva', label: MEDICATION_OPTIONS[1] },
  { anchor: 'evista', label: MEDICATION_OPTIONS[2] },
  { anchor: 'forteo', label: MEDICATION_OPTIONS[3] },
  { anchor: 'fosamax', label: MEDICATION_OPTIONS[4] },
  { anchor: 'trh', label: MEDICATION_OPTIONS[5] },
  { anchor: 'miacalcin', label: MEDICATION_OPTIONS[6] },
  { anchor: 'protelos', label: MEDICATION_OPTIONS[7] },
  { anchor: 'reclast', label: MEDICATION_OPTIONS[8] },
  { anchor: 'prolia', label: MEDICATION_OPTIONS[9] },
  { anchor: 'vitamina', label: MEDICATION_OPTIONS[10] },
  { anchor: 'calcio', label: MEDICATION_OPTIONS[11] },
];

const COND_ANCHORS = [
  { anchor: 'anorexia', label: CONDITION_OPTIONS[0] },
  { anchor: 'disturbio', label: CONDITION_OPTIONS[1] },
  { anchor: 'asma', label: CONDITION_OPTIONS[2] },
  { anchor: 'cancer', label: CONDITION_OPTIONS[3] },
  { anchor: 'renal', label: CONDITION_OPTIONS[4] },
  { anchor: 'intestino', label: CONDITION_OPTIONS[5] },
  { anchor: 'hiperparatireoidismo', label: CONDITION_OPTIONS[6] },
  { anchor: 'histerectomia', label: CONDITION_OPTIONS[7] },
];

export async function parseQuestionnaireScreen(canvas, onProgress) {
  onProgress?.('Analisando questionário e caixas de seleção...', 55);

  const enhanced = enhanceForOcr(
    canvas,
    { x: 0, y: 0, w: canvas.width, h: canvas.height },
    { scale: 2, removeGridBorders: false, pad: 0 }
  );
  const ctx = enhanced.getContext('2d', { willReadFrequently: true });
  const ocr = await recognizeCanvas(enhanced, { psm: 6 });
  const words = ocr.words || [];
  const text = ocr.text || '';

  const parsed = {
    loaded: true,
    patientFields: {},
    answers: {},
    medications: [],
    medicationsOther: '',
    conditions: [],
    conditionsOther: '',
    maxHeightCm: null,
    menarcheAge: null,
    pregnancies: null,
  };

  // 1. Campos numéricos / texto no topo e rodapé
  const heightM = text.match(/Altura\s+atual\s*:?\s*(?:\(cm\))?\s*:?\s*(\d+(?:[.,]\d+)?)/i);
  if (heightM) parsed.patientFields.heightCm = Number(heightM[1].replace(',', '.'));

  const weightM = text.match(/Peso\s*:?\s*(?:\(kg\))?\s*:?\s*(\d+(?:[.,]\d+)?)/i);
  if (weightM) parsed.patientFields.weightKg = Number(weightM[1].replace(',', '.'));

  const menoM = text.match(/Idade\s+no\s+in[ií]cio\s+da\s+menopausa\s*:?\s*(\d{1,2})\b/i);
  if (menoM) parsed.patientFields.menopauseAge = parseInt(menoM[1], 10);

  const ethM = text.match(/Etnia\s*:?\s*([A-Za-zÀ-ÿ]+)/i);
  if (ethM && !/Data|M[eé]dico/i.test(ethM[1])) {
    parsed.patientFields.ethnicity = ethM[1].trim();
  }

  const menarcheM = text.match(/16\.\s*Em\s+que\s+idade[^\n\r]*?(\d{1,2})\b/i);
  if (menarcheM) parsed.menarcheAge = parseInt(menarcheM[1], 10);

  const pregM = text.match(/18\.\s*Por\s+quantas\s+gesta[çc][õo]es[^\n\r]*?(\d{1,2})\b/i);
  if (pregM) parsed.pregnancies = parseInt(pregM[1], 10);

  // "Other - Please specify:" para medicamentos (antes do item 11) e condições (após item 11)
  const otherMatches = [...text.matchAll(/Other\s*[-–]?\s*Please\s*specify\s*:?\s*([^\n\r]*)/gi)];
  if (otherMatches[0]) {
    const val = otherMatches[0][1].replace(/[|_[\]]/g, '').trim();
    if (val && !/^11\./.test(val)) parsed.medicationsOther = val;
  }
  if (otherMatches[1]) {
    const val = otherMatches[1][1].replace(/[|_[\]]/g, '').trim();
    if (val && !/^12\./.test(val)) parsed.conditionsOther = val;
  }

  // 2. Radio buttons (Sim / Não na coluna direita)
  const simWords = words.filter(
    (w) => normWord(w.text) === 'sim' && w.bbox.x0 > enhanced.width * 0.55
  );
  const naoWords = words.filter(
    (w) => normWord(w.text) === 'nao' && w.bbox.x0 > enhanced.width * 0.55
  );

  // Linha divisória da Seção 10 (medicamentos)
  const medHeaderWord = words.find((w) =>
    /^(medicamentos|actonel)$/i.test(normWord(w.text))
  );
  const section10Y = medHeaderWord ? medHeaderWord.bbox.y0 - 15 : enhanced.height * 0.47;

  // Coleta pares (Sim, Não) ordenados por Y
  const allPairs = [];
  for (const simW of simWords) {
    const simY = (simW.bbox.y0 + simW.bbox.y1) / 2;
    const naoW = naoWords.find((nw) => Math.abs((nw.bbox.y0 + nw.bbox.y1) / 2 - simY) < 24);
    if (!naoW) continue;
    const simDensity = probeRadioLeftOfWord(ctx, simW);
    const naoDensity = probeRadioLeftOfWord(ctx, naoW);
    let answer = null;
    if (simDensity > 0.18 && simDensity > naoDensity + 0.08) answer = true;
    else if (naoDensity > 0.18 && naoDensity > simDensity + 0.08) answer = false;
    allPairs.push({ y: simY, answer });
  }
  allPairs.sort((a, b) => a.y - b.y);

  const topPairs = allPairs.filter((p) => p.y < section10Y);
  if (topPairs.length === 9) {
    for (let i = 0; i < 9; i++) {
      const qKey = QUESTION_KEY_BY_NUMBER[i + 1];
      if (qKey) parsed.answers[qKey] = topPairs[i].answer;
    }
  } else {
    // Fallback por marcadores numéricos 1..9 com tolerância ampliada
    const questionMarkers = [];
    for (const w of words) {
      if (w.bbox.x0 < enhanced.width * 0.12) {
        const m = w.text.trim().match(/^(\d{1,2})\.?$/);
        if (m) {
          const qNum = parseInt(m[1], 10);
          if (qNum >= 1 && qNum <= 19) {
            questionMarkers.push({ qNum, y: (w.bbox.y0 + w.bbox.y1) / 2 });
          }
        }
      }
    }
    for (const pair of allPairs) {
      let bestQ = null;
      let bestDist = 95;
      for (const qm of questionMarkers) {
        const dist = Math.abs(qm.y - pair.y);
        if (dist < bestDist) {
          bestDist = dist;
          bestQ = qm.qNum;
        }
      }
      if (bestQ && QUESTION_KEY_BY_NUMBER[bestQ]) {
        parsed.answers[QUESTION_KEY_BY_NUMBER[bestQ]] = pair.answer;
      }
    }
  }

  // Pares da seção feminina (Q17 e Q19)
  const femalePairs = allPairs.filter((p) => p.y > enhanced.height * 0.78);
  if (femalePairs.length >= 2) {
    parsed.answers.q17_preMenopause = femalePairs[femalePairs.length - 2].answer;
    parsed.answers.q19_amenorrhea6m = femalePairs[femalePairs.length - 1].answer;
  }

  // 3. Checkboxes de Medicamentos (item 10) e Condições (item 11)
  function findFirstWordOnSameLineAndCol(matchWord) {
    const my = (matchWord.bbox.y0 + matchWord.bbox.y1) / 2;
    const isRightCol = matchWord.bbox.x0 > enhanced.width * 0.45;
    const candidates = words.filter((w) => {
      const wy = (w.bbox.y0 + w.bbox.y1) / 2;
      if (Math.abs(wy - my) > 22) return false;
      return isRightCol ? w.bbox.x0 > enhanced.width * 0.46 : w.bbox.x0 < enhanced.width * 0.20;
    });
    if (!candidates.length) return matchWord;
    candidates.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    return candidates[0];
  }

  for (const item of MED_ANCHORS) {
    const matchWord = words.find((w) => normWord(w.text).startsWith(item.anchor));
    if (matchWord) {
      const firstWord = findFirstWordOnSameLineAndCol(matchWord);
      const density = probeCheckboxLeftOfWord(ctx, firstWord);
      if (density > 0.14) {
        parsed.medications.push(item.label);
      }
    }
  }

  for (const item of COND_ANCHORS) {
    const matchWord = words.find((w) => {
      const nw = normWord(w.text);
      return nw === item.anchor || (item.anchor.length >= 6 && nw.startsWith(item.anchor));
    });
    if (matchWord) {
      const firstWord = findFirstWordOnSameLineAndCol(matchWord);
      const density = probeCheckboxLeftOfWord(ctx, firstWord);
      if (density > 0.14) {
        parsed.conditions.push(item.label);
      }
    }
  }

  return parsed;
}
