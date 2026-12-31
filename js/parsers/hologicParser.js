/**
 * Parser estruturado para telas de resultados do Hologic Horizon Wi (APEX / 13.6.x)
 * e também para texto extraído de PDFs nativos do Hologic.
 */

import { detectHologicRegions, enhanceForOcr } from '../imagePreprocess.js';
import { recognizeCanvas } from '../ocrEngine.js';

function cleanNum(str) {
  if (!str) return null;
  let s = String(str)
    .replace(/[—–−]/g, '-')
    .replace(/\s+/g, '')
    .replace(',', '.');
  const m = s.match(/^-?\d+(?:\.\d+)?$/);
  if (!m) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function normalizeTextLines(text) {
  return String(text || '')
    .replace(/[—–−]/g, '-')
    .replace(/-\s+(\d)/g, '-$1')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export function parseMetadataText(text) {
  const meta = {};
  const lines = normalizeTextLines(text);
  const full = lines.join('\n');

  const sexMatch = full.match(/Sexo\s*:?\s*(Female|Male|Feminino|Masculino)/i);
  if (sexMatch) {
    meta.sex = /female|feminino/i.test(sexMatch[1]) ? 'female' : 'male';
  }

  const ethMatch = full.match(/Etnia\s*:?\s*([A-Za-zÀ-ÿ]+)/i);
  if (ethMatch) meta.ethnicity = ethMatch[1].trim();

  const heightMatch = full.match(/Altura\s*:?\s*(\d+(?:[.,]\d+)?)\s*cm/i);
  if (heightMatch) {
    let h = cleanNum(heightMatch[1]);
    if (h !== null && h > 300) h = Number((h / 10).toFixed(1));
    meta.heightCm = h;
  }

  const weightMatch = full.match(/Peso\s*:?\s*(\d+(?:[.,]\d+)?)\s*kg/i);
  if (weightMatch) {
    let w = cleanNum(weightMatch[1]);
    if (w !== null && w > 350) w = Number((w / 10).toFixed(1));
    meta.weightKg = w;
  }

  const dobMatch = full.match(/DN\s*:?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i);
  if (dobMatch) meta.birthDate = dobMatch[1].replace(/\./g, '/');

  const ageMatch = full.match(/Idade\s*:?\s*(\d{1,3})\b/i);
  if (ageMatch) meta.age = parseInt(ageMatch[1], 10);

  const menoMatch = full.match(/Idade\s+da\s+menopausa\s*:?\s*(\d{1,2})\b/i);
  if (menoMatch) meta.menopauseAge = parseInt(menoMatch[1], 10);

  const scanDateMatch = full.match(/Data\s+da\s+varredura\s*:?\s*([^\n\r]+)/i);
  if (scanDateMatch) {
    const val = scanDateMatch[1].trim();
    if (val.length >= 4 && !/varredura/i.test(val)) meta.scanDate = val;
  }

  const scanTypeMatch = full.match(/Tipo\s+de\s+varredura\s*:?\s*([^\n\r]+)/i);
  if (scanTypeMatch) meta.scanType = scanTypeMatch[1].trim();

  const protoMatch = full.match(/Protocolo\s+de\s*(?:an[aá]lise)?\s*:?\s*([A-Za-z ]+)/i);
  if (protoMatch) meta.protocol = protoMatch[1].trim();

  const modelMatch = full.match(/Modelo\s*:?\s*(Horizon[^\n\r]*)/i);
  if (modelMatch) meta.equipment = `Hologic ${modelMatch[1].trim()}`;

  const swMatch = full.match(/Vers[aã]o\s+do\s+software\s*:?\s*([\d.:]+)/i);
  if (swMatch) {
    let sw = swMatch[1].trim();
    if (/^\d{5}$/.test(sw)) {
      sw = `${sw.slice(0, 2)}.${sw[2]}.${sw[3]}.${sw[4]}`;
    }
    meta.softwareVersion = sw;
  }

  return meta;
}

export function parseChartFooterText(text) {
  const s = String(text || '');
  const m = s.match(/Fonte\s*:?\s*([^\n\r]+)/i);
  if (m) return m[1].trim().replace(/\.$/, '');
  const m2 = s.match(/(20\d{2}\s*BMDCS[^\n\r]*|NHANES[^\n\r]*)/i);
  return m2 ? m2[1].trim().replace(/\.$/, '') : '';
}

function parseNumericTokensFromLine(line) {
  // Captura números como 10.46, 8,11, -1.9, 78, -0.6, 92
  const normalized = line
    .replace(/[—–−]/g, '-')
    .replace(/-\s+(\d)/g, '-$1');
  const matches = normalized.match(/-?\d+(?:[.,]\d+)?/g) || [];
  return matches.map(cleanNum).filter((n) => n !== null);
}

function canonicalSpineKey(rawLabel) {
  const compact = rawLabel
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-');
  if (/^L[1-4]$/.test(compact)) return compact;
  const known = [
    'L1-L4',
    'L1-L3',
    'L1-L2,L4',
    'L1,L3-L4',
    'L2-L4',
    'L1-L2',
    'L1,L3',
    'L1,L4',
    'L2-L3',
    'L2,L4',
    'L3-L4',
    'TOTAL',
  ];
  for (const k of known) {
    if (compact.includes(k)) return k === 'TOTAL' ? 'Total' : k;
  }
  return null;
}

function applySignSanity(row) {
  if (row.pr !== null && row.tScore !== null) {
    if (row.pr < 100 && row.tScore > 0) {
      row.tScore = -Math.abs(row.tScore);
      row.signAutoFixed = true;
    } else if (row.pr > 100 && row.tScore < 0) {
      row.tScore = Math.abs(row.tScore);
      row.signAutoFixed = true;
    }
  }
  if (row.am !== null && row.zScore !== null) {
    if (row.am < 100 && row.zScore > 0) {
      row.zScore = -Math.abs(row.zScore);
      row.signAutoFixed = true;
    } else if (row.am > 100 && row.zScore < 0) {
      row.zScore = Math.abs(row.zScore);
      row.signAutoFixed = true;
    }
  }
  return row;
}

function fixHologicPrecision(row) {
  // Área e CMO são sempre positivos em tabelas Hologic
  if (row.area !== null && row.area < 0) row.area = Math.abs(row.area);
  if (row.bmc !== null && row.bmc < 0) row.bmc = Math.abs(row.bmc);
  if (row.bmd !== null && row.bmd < 0) row.bmd = Math.abs(row.bmd);

  // Hologic sempre usa 2 casas decimais para Área e CMO, 3 para DMO e 1 para T/Z-score.
  if (row.area !== null && Number.isInteger(row.area) && row.area >= 100) {
    row.area = Number((row.area / 100).toFixed(2));
  }
  if (row.bmc !== null && Number.isInteger(row.bmc) && row.bmc >= 100) {
    row.bmc = Number((row.bmc / 100).toFixed(2));
  }
  if (row.bmd !== null && Number.isInteger(row.bmd) && row.bmd >= 100) {
    row.bmd = Number((row.bmd / 1000).toFixed(3));
  }

  const fixScore = (val) => {
    if (val === null) return null;
    if (Number.isInteger(val)) {
      const abs = Math.abs(val);
      // Ex.: -223 -> -2.3 (dígito duplicado + ponto perdido)
      if (abs >= 100 && abs <= 999) {
        const s = String(abs);
        const fixed = Number(`${s[0]}.${s[2]}`);
        return val < 0 ? -fixed : fixed;
      }
      // Ex.: -19 -> -1.9, -13 -> -1.3, -6 -> -0.6
      if (abs >= 6 && abs <= 99) {
        return Number((val / 10).toFixed(1));
      }
      // Se for -3 ou -4, pode ser -0.3 ou -3.0: checamos PR%/AM% abaixo
    }
    return val;
  };

  row.tScore = fixScore(row.tScore);
  row.zScore = fixScore(row.zScore);

  // Refinamento adicional para inteiros pequenos (-3, -4, -5) usando PR% / AM%
  if (row.zScore !== null && Number.isInteger(row.zScore) && row.zScore <= -2 && row.am !== null && row.am >= 92) {
    row.zScore = Number((row.zScore / 10).toFixed(1));
  }
  if (row.tScore !== null && Number.isInteger(row.tScore) && row.tScore <= -3 && row.pr !== null && row.pr >= 80) {
    row.tScore = Number((row.tScore / 10).toFixed(1));
  }

  return row;
}

function buildRowFromNumbers(nums) {
  // Esperado: [area, bmc, bmd, tScore, pr, zScore, am] (7 valores)
  if (nums.length >= 7) {
    const tail = nums.slice(-7);
    return applySignSanity(
      fixHologicPrecision({
        area: tail[0],
        bmc: tail[1],
        bmd: tail[2],
        tScore: tail[3],
        pr: tail[4],
        zScore: tail[5],
        am: tail[6],
        signAutoFixed: false,
      })
    );
  }
  if (nums.length >= 5) {
    return applySignSanity(
      fixHologicPrecision({
        area: nums[0],
        bmc: nums[1],
        bmd: nums[2],
        tScore: nums[3],
        pr: nums[4] ?? null,
        zScore: nums[5] ?? null,
        am: nums[6] ?? null,
        signAutoFixed: false,
      })
    );
  }
  return null;
}

export function parseTableText(text, hintSite = '') {
  const rawLines = normalizeTextLines(text);
  // Junta linhas quebradas de rótulo (ex: "de" + "Ward", "L1-" + "L2,L4", "L1,L3-" + "L4")
  const mergedLines = [];
  for (let i = 0; i < rawLines.length; i++) {
    const curr = rawLines[i];
    const nums = parseNumericTokensFromLine(curr);
    if (nums.length < 3 && i + 1 < rawLines.length) {
      const next = rawLines[i + 1];
      if (/^(de|L1-|L1,L3-)$/i.test(curr) || /^[A-Za-zÀ-ÿ0-9,-]+$/.test(curr.replace(/\s+/g, ''))) {
        const sep = curr.endsWith('-') ? '' : ' ';
        mergedLines.push(`${curr}${sep}${next}`);
        i++;
        continue;
      }
    }
    mergedLines.push(curr);
  }

  // Detecta sítio
  const joined = mergedLines.join('\n');
  let site = hintSite;
  if (!site) {
    if (/\b(Colo|Troc|Inter|Ward)\b/i.test(joined)) site = 'hip';
    else if (/\b(UD|M[EÉ]D|1\s*\/\s*3)\b/i.test(joined)) site = 'radius';
    else if (/\bL1\b.*\bL2\b/s.test(joined) || /\bL1-L4\b/i.test(joined)) site = 'spine';
  }

  const rows = {};
  for (const line of mergedLines) {
    // Remove o rótulo inicial antes de extrair números para evitar pegar "1" e "3" de "1/3" ou "L1"
    let label = '';
    let rest = line;

    if (site === 'spine') {
      const m = line.match(/^((?:L[1-4](?:\s*[-,]\s*L[1-4])*)|Total)\b\s*(.*)$/i);
      if (m) {
        label = canonicalSpineKey(m[1]);
        rest = m[2];
      }
    } else if (site === 'hip') {
      const m = line.match(/^(Colo|Troc|Inter|Total|(?:de\s*)?Ward(?:'?s)?)\b\s*(.*)$/i);
      if (m) {
        const raw = m[1].toLowerCase();
        if (raw.includes('colo')) label = 'neck';
        else if (raw.includes('troc')) label = 'troch';
        else if (raw.includes('inter')) label = 'inter';
        else if (raw.includes('total')) label = 'total';
        else if (raw.includes('ward')) label = 'ward';
        rest = m[2];
      }
    } else if (site === 'radius') {
      const m = line.match(/^(UD|U0|M[EÉ]D|MED|1\s*\/\s*3|13|Total)\b\s*(.*)$/i);
      if (m) {
        const raw = m[1].toUpperCase().replace(/\s+/g, '');
        if (raw === 'UD' || raw === 'U0') label = 'ud';
        else if (raw === 'MÉD' || raw === 'MED') label = 'mid';
        else if (raw === '1/3' || raw === '13') label = 'third';
        else if (raw === 'TOTAL') label = 'total';
        rest = m[2];
      }
    }

    if (!label) continue;
    const nums = parseNumericTokensFromLine(rest);
    const parsedRow = buildRowFromNumbers(nums);
    if (parsedRow) {
      rows[label] = parsedRow;
    }
  }

  return { site, rows };
}

export async function parseHologicScreen(canvas, onProgress) {
  const regions = detectHologicRegions(canvas);
  const result = {
    meta: {},
    referenceDb: '',
    site: '',
    side: '',
    rows: {},
  };

  if (regions.hasLeftPanel && regions.leftPanelRect) {
    onProgress?.('Lendo dados do paciente e equipamento...', 25);
    const leftCanvas = enhanceForOcr(canvas, regions.leftPanelRect, {
      scale: 2.2,
      removeGridBorders: false,
    });
    const leftOcr = await recognizeCanvas(leftCanvas, { psm: 6 });
    result.meta = parseMetadataText(leftOcr.text);
  }

  onProgress?.('Lendo banco de referência do gráfico...', 48);
  const footerCanvas = enhanceForOcr(canvas, regions.chartFooterRect, {
    scale: 3.5,
    removeGridBorders: true,
  });
  const footerOcr = await recognizeCanvas(footerCanvas, { psm: 6 });
  result.referenceDb = parseChartFooterText(footerOcr.text);

  onProgress?.('Lendo tabela de resultados DXA...', 75);
  const tableCanvas = enhanceForOcr(canvas, regions.tableRect, {
    scale: 3.0,
    removeGridBorders: true,
  });
  const tableOcr = await recognizeCanvas(tableCanvas, { psm: 6 });

  let hintSite = '';
  const scanInfo = `${result.meta.scanType || ''} ${result.meta.protocol || ''} ${footerOcr.text}`.toLowerCase();
  if (scanInfo.includes('spine') || scanInfo.includes('lombar')) hintSite = 'spine';
  else if (scanInfo.includes('hip') || scanInfo.includes('quadril') || scanInfo.includes('fêmur')) hintSite = 'hip';
  else if (scanInfo.includes('1/3') || scanInfo.includes('rádio') || scanInfo.includes('radio') || scanInfo.includes('forearm')) hintSite = 'radius';

  if (scanInfo.includes('right') || scanInfo.includes('direit')) result.side = 'right';
  else if (scanInfo.includes('left') || scanInfo.includes('esquerd')) result.side = 'left';

  const parsedTable = parseTableText(tableOcr.text, hintSite);
  result.site = parsedTable.site;
  result.rows = parsedTable.rows;

  return result;
}
