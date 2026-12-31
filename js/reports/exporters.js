/**
 * Exportação do laudo:
 * - Renderização HTML para prévia e Rich Text Clipboard
 * - Texto simples (fallback)
 * - Gerador RTF nativo com suporte completo a acentuação Unicode (\uN?) e tabelas RTF
 */

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderReportHtml(model) {
  const parts = [];
  for (const b of model.blocks) {
    if (b.type === 'h3') {
      parts.push(`<h3>${escHtml(b.text)}</h3>`);
    } else if (b.type === 'h4') {
      parts.push(`<h4>${escHtml(b.text)}</h4>`);
    } else if (b.type === 'p') {
      parts.push(b.bold ? `<p><strong>${escHtml(b.text)}</strong></p>` : `<p>${escHtml(b.text)}</p>`);
    } else if (b.type === 'footnote') {
      parts.push(`<p class="report-footnote">${escHtml(b.text)}</p>`);
    } else if (b.type === 'note') {
      parts.push(`<div class="report-alert-notes">${escHtml(b.text).replace(/\n/g, '<br>')}</div>`);
    } else if (b.type === 'table') {
      const ths = b.headers.map((h) => `<th>${escHtml(h)}</th>`).join('');
      const trs = b.rows
        .map((r) => `<tr>${r.map((c) => `<td>${escHtml(c)}</td>`).join('')}</tr>`)
        .join('');
      parts.push(
        `<table class="report-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`
      );
    }
  }
  return parts.join('\n');
}

export function renderReportPlainText(model) {
  const lines = [];
  for (const b of model.blocks) {
    if (b.type === 'table') {
      lines.push(b.headers.join(' | '));
      for (const r of b.rows) lines.push(r.join(' | '));
      lines.push('');
    } else {
      lines.push(b.text);
      if (b.type === 'h3' || b.type === 'h4') lines.push('');
    }
  }
  return lines.join('\n');
}

function toRtfText(str) {
  let out = '';
  for (const ch of String(str ?? '')) {
    const code = ch.codePointAt(0);
    if (ch === '\\' || ch === '{' || ch === '}') {
      out += `\\${ch}`;
    } else if (ch === '\n') {
      out += '\\line ';
    } else if (code < 128) {
      out += ch;
    } else {
      // RTF signed 16-bit unicode escape
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

export function generateRtf(model) {
  const rtf = [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0',
    '{\\fonttbl{\\f0\\fswiss\\fcharset0 Calibri;}}',
    '\\viewkind4\\uc1\\pard\\f0\\fs22 ',
  ];

  for (const b of model.blocks) {
    if (b.type === 'h3') {
      rtf.push(`\\pard\\sa160\\b\\fs26 ${toRtfText(b.text)}\\b0\\fs22\\par `);
    } else if (b.type === 'h4') {
      rtf.push(`\\pard\\sb140\\sa80\\b ${toRtfText(b.text)}\\b0\\par `);
    } else if (b.type === 'p') {
      rtf.push(
        b.bold
          ? `\\pard\\sa100\\b ${toRtfText(b.text)}\\b0\\par `
          : `\\pard\\sa100 ${toRtfText(b.text)}\\par `
      );
    } else if (b.type === 'footnote') {
      rtf.push(`\\pard\\sa100\\fs19\\i ${toRtfText(b.text)}\\i0\\fs22\\par `);
    } else if (b.type === 'note') {
      rtf.push(`\\pard\\sb80\\sa100\\fs20 ${toRtfText(b.text)}\\fs22\\par `);
    } else if (b.type === 'table') {
      const colCount = b.headers.length;
      const colWidth = Math.floor(9000 / colCount);
      const makeRow = (cells, isHeader) => {
        let rowStr = '\\trowd\\trgaph108\\trleft-108 ';
        for (let i = 1; i <= colCount; i++) {
          rowStr += `\\clbrdrt\\brdrs\\brdrw10\\clbrdrl\\brdrs\\brdrw10\\clbrdrb\\brdrs\\brdrw10\\clbrdrr\\brdrs\\brdrw10\\cellx${
            i * colWidth
          } `;
        }
        for (const c of cells) {
          rowStr += isHeader
            ? `\\pard\\intbl\\b ${toRtfText(c)}\\b0\\cell `
            : `\\pard\\intbl ${toRtfText(c)}\\cell `;
        }
        rowStr += '\\row ';
        return rowStr;
      };
      rtf.push(makeRow(b.headers, true));
      for (const r of b.rows) {
        rtf.push(makeRow(r, false));
      }
      rtf.push('\\pard\\sa100 ');
    }
  }

  rtf.push('}');
  return rtf.join('\n');
}

export async function copyRichText(html, plainText) {
  if (navigator.clipboard && window.ClipboardItem) {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plainText], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    } catch {
      // Fallback below
    }
  }
  await navigator.clipboard.writeText(plainText);
  return true;
}

export function downloadRtf(rtfContent, filename = 'laudo-dxa.rtf') {
  const blob = new Blob([rtfContent], { type: 'application/rtf;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
