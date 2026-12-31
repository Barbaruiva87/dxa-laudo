/**
 * Motor de OCR 100% local no navegador usando Tesseract.js v5 (WebAssembly + Worker).
 * Reutiliza um único worker durante toda a sessão para máxima velocidade.
 */

let workerPromise = null;

export async function getOcrWorker(onProgress) {
  if (!window.Tesseract) {
    throw new Error('Tesseract.js não carregou. Verifique sua conexão ou recarregue a página.');
  }
  if (!workerPromise) {
    workerPromise = (async () => {
      const worker = await window.Tesseract.createWorker('por+eng', 1, {
        logger: (m) => {
          if (onProgress && typeof m.progress === 'number') {
            onProgress(m.status || 'Processando OCR...', Math.round(m.progress * 100));
          }
        },
      });
      return worker;
    })();
  }
  return workerPromise;
}

export async function recognizeCanvas(canvas, { psm = 6, whitelist = null, onProgress = null } = {}) {
  const worker = await getOcrWorker(onProgress);
  const params = {
    tessedit_pageseg_mode: String(psm),
    preserve_interword_spaces: '1',
  };
  if (whitelist) {
    params.tessedit_char_whitelist = whitelist;
  } else {
    params.tessedit_char_whitelist = '';
  }
  await worker.setParameters(params);
  const { data } = await worker.recognize(canvas);
  return {
    text: data.text || '',
    lines: data.lines || [],
    words: data.words || [],
  };
}
