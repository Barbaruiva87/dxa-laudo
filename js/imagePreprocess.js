/**
 * Pré-processamento em Canvas 100% local para telas do Hologic Horizon Wi e Questionário.
 */

export function getImageStats(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  // Amostra bordas (superior, inferior, direita) para distinguir fundo branco (Questionário) de cinza Hologic
  let sum = 0;
  let count = 0;
  const sampleStep = 4;
  for (let y = 0; y < height; y += sampleStep) {
    for (let x = 0; x < width; x += sampleStep) {
      if (y < 20 || y > height - 20 || x > width - 25) {
        const idx = (y * width + x) * 4;
        const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        sum += luma;
        count++;
      }
    }
  }
  const borderAvgLuma = count ? sum / count : 128;
  return {
    width,
    height,
    borderAvgLuma,
    isWhiteBackground: borderAvgLuma > 225,
  };
}

/**
 * Detecta o mapa colorido de Composição Corporal (Tela 2 Advanced Body Composition)
 * na região superior central (x: 32%..56%, y: 8%..55%).
 */
export function detectColorBodyMap(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const x0 = Math.round(width * 0.32);
  const x1 = Math.round(width * 0.56);
  const y0 = Math.round(height * 0.08);
  const y1 = Math.round(height * 0.55);
  const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;

  let saturated = 0;
  let total = 0;
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    if (sat > 75) saturated++;
    total++;
  }
  return total > 0 && saturated / total > 0.12;
}

/**
 * Detecta dinamicamente as regiões da tela Hologic:
 * - Painel esquerdo (dados do paciente e da varredura), se existir
 * - Tabela "Resumo dos resultados"
 * - Rodapé do gráfico ("Escore T vs... Fonte: ...")
 */
export function detectHologicRegions(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  const lumaAt = (x, y) => {
    const idx = (y * width + x) * 4;
    return 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
  };

  // 1. Verifica se existe painel esquerdo (presença de divisória cinza-escuro contínua entre 28% e 37% da largura)
  let splitX = 0;
  let hasLeftPanel = false;
  const scanTop = Math.round(height * 0.05);
  const scanBottom = Math.round(height * 0.45);
  const xStart = Math.round(width * 0.28);
  const xEnd = Math.round(width * 0.37);

  let bestGapScore = 0;
  let bestGapX = 0;
  for (let x = xStart; x <= xEnd; x++) {
    let grayCount = 0;
    const total = scanBottom - scanTop;
    for (let y = scanTop; y < scanBottom; y += 2) {
      const l = lumaAt(x, y);
      // Fundo cinza típico do Hologic (~125-135)
      if (l >= 105 && l <= 155) grayCount++;
    }
    const ratio = grayCount / (total / 2);
    if (ratio > bestGapScore) {
      bestGapScore = ratio;
      bestGapX = x;
    }
  }

  if (bestGapScore > 0.78 && width > 750) {
    // Confirma que à esquerda existe um painel claro de formulário (e não o Raio-X escuro do antebraço)
    let leftSum = 0;
    let leftCount = 0;
    const lxEnd = Math.max(25, bestGapX - 20);
    for (let y = scanTop; y < scanBottom; y += 4) {
      for (let x = 20; x < lxEnd; x += 4) {
        leftSum += lumaAt(x, y);
        leftCount++;
      }
    }
    const leftAvg = leftCount ? leftSum / leftCount : 0;
    if (leftAvg > 165) {
      hasLeftPanel = true;
      splitX = bestGapX;
    }
  }

  const rightStartX = hasLeftPanel ? splitX : 0;
  const rightWidth = width - rightStartX;

  // 2. Mapeia proporção de pixels claros (>200) por linha na área direita
  const rowLightRatio = new Float32Array(height);
  for (let y = 0; y < height; y++) {
    let light = 0;
    let samples = 0;
    for (let x = rightStartX + 10; x < width - 10; x += 4) {
      if (lumaAt(x, y) > 200) light++;
      samples++;
    }
    rowLightRatio[y] = samples > 0 ? light / samples : 0;
  }

  // Encontra o maior bloco contíguo de linhas escuras (ratio < 0.25) entre 32% e 72% (faixa "Resumo dos resultados:")
  const gapSearchTop = Math.round(height * 0.32);
  const gapSearchBottom = Math.round(height * 0.72);
  let bestDarkStart = -1;
  let bestDarkEnd = -1;
  let curStart = -1;
  for (let y = gapSearchTop; y <= gapSearchBottom; y++) {
    if (rowLightRatio[y] < 0.25) {
      if (curStart === -1) curStart = y;
    } else if (curStart !== -1) {
      if (y - curStart >= 30 && y - curStart > bestDarkEnd - bestDarkStart) {
        bestDarkStart = curStart;
        bestDarkEnd = y;
      }
      curStart = -1;
    }
  }
  if (curStart !== -1 && gapSearchBottom - curStart >= 30 && gapSearchBottom - curStart > bestDarkEnd - bestDarkStart) {
    bestDarkStart = curStart;
    bestDarkEnd = gapSearchBottom;
  }

  let tableTopY = Math.round(height * 0.55);
  let tableBottomY = height;
  if (bestDarkEnd !== -1) {
    tableTopY = Math.max(0, bestDarkEnd - 4);
  } else {
    for (let y = Math.round(height * 0.45); y < height; y++) {
      if (rowLightRatio[y] > 0.45) {
        tableTopY = Math.max(0, y - 4);
        break;
      }
    }
  }

  for (let y = height - 1; y > tableTopY; y--) {
    if (rowLightRatio[y] > 0.40) {
      tableBottomY = Math.min(height, y + 16);
      break;
    }
  }

  // 3. Região do rodapé do gráfico ("Escore T vs... Fonte: ...") imediatamente acima do gap
  const chartFooterTop =
    bestDarkStart !== -1 ? Math.max(0, bestDarkStart - 95) : Math.round(height * 0.30);
  const chartFooterH = bestDarkStart !== -1 ? Math.min(95, bestDarkStart - chartFooterTop) : 95;
  const chartFooterX = rightStartX + Math.round(rightWidth * 0.30);

  return {
    hasLeftPanel,
    leftPanelRect: hasLeftPanel
      ? { x: 0, y: 0, w: splitX + 4, h: height }
      : null,
    tableRect: {
      x: rightStartX,
      y: tableTopY,
      w: rightWidth,
      h: Math.max(100, tableBottomY - tableTopY),
    },
    chartFooterRect: {
      x: chartFooterX,
      y: chartFooterTop,
      w: width - chartFooterX,
      h: Math.max(70, chartFooterH),
    },
  };
}

/**
 * Recorta uma região, aplica upscale e limpeza de contraste preservando sinais negativos ("-").
 */
export function enhanceForOcr(
  sourceCanvas,
  rect,
  { scale = 2.8, removeGridBorders = false, pad = 18 } = {}
) {
  const sx = Math.max(0, Math.floor(rect.x));
  const sy = Math.max(0, Math.floor(rect.y));
  const sw = Math.min(sourceCanvas.width - sx, Math.ceil(rect.w));
  const sh = Math.min(sourceCanvas.height - sy, Math.ceil(rect.h));

  const outW = Math.round(sw * scale) + pad * 2;
  const outH = Math.round(sh * scale) + pad * 2;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, pad, pad, Math.round(sw * scale), Math.round(sh * scale));

  const imageData = ctx.getImageData(0, 0, outW, outH);
  const d = imageData.data;

  if (removeGridBorders) {
    // Remoção morfológica de linhas de grade retas (horizontais e verticais) por projeção
    const usefulW = outW - pad * 2;
    const usefulH = outH - pad * 2;
    const isGridRow = new Uint8Array(outH);
    const isGridCol = new Uint8Array(outW);

    for (let y = pad; y < outH - pad; y++) {
      let dark = 0;
      for (let x = pad; x < outW - pad; x++) {
        const idx = (y * outW + x) * 4;
        const l = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
        if (l < 200) dark++;
      }
      if (dark / Math.max(1, usefulW) > 0.60) {
        isGridRow[y] = 1;
        if (y - 1 >= 0) isGridRow[y - 1] = 1;
        if (y + 1 < outH) isGridRow[y + 1] = 1;
      }
    }

    for (let x = pad; x < outW - pad; x++) {
      let dark = 0;
      for (let y = pad; y < outH - pad; y++) {
        const idx = (y * outW + x) * 4;
        const l = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
        if (l < 200) dark++;
      }
      if (dark / Math.max(1, usefulH) > 0.60) {
        isGridCol[x] = 1;
        if (x - 1 >= 0) isGridCol[x - 1] = 1;
        if (x + 1 < outW) isGridCol[x + 1] = 1;
      }
    }

    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const idx = (y * outW + x) * 4;
        if (isGridRow[y] || isGridCol[x]) {
          d[idx] = 255;
          d[idx + 1] = 255;
          d[idx + 2] = 255;
        } else {
          const luma = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
          const val =
            luma >= 195 ? 255 : luma <= 110 ? 0 : Math.round(((luma - 110) / 85) * 255);
          d[idx] = val;
          d[idx + 1] = val;
          d[idx + 2] = val;
        }
      }
    }
  } else {
    // Contraste suave para questionário e painéis de metadados
    for (let i = 0; i < d.length; i += 4) {
      const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const val = luma >= 215 ? 255 : luma <= 70 ? 0 : Math.round(((luma - 70) / 145) * 230);
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return out;
}
