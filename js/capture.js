/**
 * Captura de entrada 100% local:
 * - Drag & drop e input de arquivos (JPG, PNG, PDF)
 * - Colagem via Ctrl+V (ClipboardEvent)
 * - Screen Capture API (getDisplayMedia) em 1 clique após autorização inicial
 */

let mediaStream = null;

export function setupCapture({
  dropZone,
  fileInput,
  btnStartCapture,
  btnSnapCapture,
  btnStopCapture,
  captureStatus,
  captureVideo,
  onFilesReceived,
  onCanvasCaptured,
}) {
  // Click / keyboard on dropzone
  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', (e) => {
    if (e.target.files?.length) {
      onFilesReceived(Array.from(e.target.files));
      fileInput.value = '';
    }
  });

  // Drag & drop
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('drag-over');
  });
  dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
  });
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer?.files?.length) {
      onFilesReceived(Array.from(e.dataTransfer.files));
    }
  });

  // Global Ctrl+V paste
  document.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) {
      e.preventDefault();
      onFilesReceived(files);
    }
  });

  // Screen Capture API
  function updateCaptureUi(active) {
    btnStartCapture.disabled = active;
    btnSnapCapture.disabled = !active;
    btnStopCapture.hidden = !active;
    captureStatus.textContent = active
      ? 'Captura ativa (use Alt+C ou clique em Capturar)'
      : 'Captura inativa';
    captureStatus.classList.toggle('active', active);
  }

  function stopCapture() {
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    captureVideo.srcObject = null;
    updateCaptureUi(false);
  }

  btnStartCapture.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      alert('Seu navegador não suporta Captura de Tela. Use Ctrl+V ou arraste os arquivos.');
      return;
    }
    try {
      mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'never' },
        audio: false,
      });
      captureVideo.srcObject = mediaStream;
      await captureVideo.play();
      updateCaptureUi(true);
      mediaStream.getVideoTracks()[0]?.addEventListener('ended', stopCapture);
    } catch {
      stopCapture();
    }
  });

  function snapFrame() {
    if (!mediaStream || !captureVideo.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = captureVideo.videoWidth;
    canvas.height = captureVideo.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(captureVideo, 0, 0);
    const stamp = new Date().toLocaleTimeString('pt-BR').replace(/:/g, '-');
    onCanvasCaptured(canvas, `captura-${stamp}.png`);
  }

  btnSnapCapture.addEventListener('click', snapFrame);
  btnStopCapture.addEventListener('click', stopCapture);

  document.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'c' || e.key === 'C')) {
      if (mediaStream) {
        e.preventDefault();
        snapFrame();
      }
    }
  });
}

export async function fileToCanvas(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasToThumbUrl(canvas) {
  const maxW = 320;
  const scale = Math.min(1, maxW / canvas.width);
  const thumb = document.createElement('canvas');
  thumb.width = Math.round(canvas.width * scale);
  thumb.height = Math.round(canvas.height * scale);
  thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return thumb.toDataURL('image/jpeg', 0.75);
}

/**
 * Lê texto nativo de PDF exportado do Hologic (zero OCR, 100% preciso).
 */
export async function extractTextFromPdf(file) {
  const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc =
    'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.8.69/build/pdf.worker.min.mjs';

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const lines = [];
    let currentY = null;
    let row = [];
    for (const item of content.items) {
      const y = Math.round(item.transform[5]);
      if (currentY !== null && Math.abs(y - currentY) > 4) {
        lines.push(row.join(' '));
        row = [];
      }
      currentY = y;
      if (item.str.trim()) row.push(item.str.trim());
    }
    if (row.length) lines.push(row.join(' '));
    pages.push(lines.join('\n'));
  }
  return pages.join('\n\n');
}
