# DXA Laudo Local — Hologic Horizon Wi

Aplicação web **100% client-side (sem API externa, compatível com LGPD)** para leitura automática de telas do aparelho **Hologic Horizon Wi** e do **Questionário de Histórico do Paciente**, com auditoria matemática, alertas clínicos baseados nas diretrizes **ISCD 2023**, **CBR/PADI 2026** e **ROS/NOGG 2025**, e geração instantânea de laudos em **Modelo Clínica** ou **PADI 2026**.

## Recursos Principais

- **100% Local no Navegador**: OCR via `Tesseract.js` (WebAssembly) + detecção geométrica em `<canvas>` para radio buttons (`Sim`/`Não`) e checkboxes + leitura direta de PDF nativo via `PDF.js` (zero OCR quando exportado em PDF).
- **4 Formas de Entrada**: Arrastar/soltar JPG/PNG/PDF, clicar para selecionar, colar direto com `Ctrl+V`, ou usar a **Captura de Tela** (`Alt+C`).
- **Auditoria Matemática Automática**:
  - Prova real linha a linha (`CMO ÷ Área ≈ DMO`) para barrar erros de OCR.
  - Validação automática de sinal (`PR% < 100` / `AM% < 100` garante T-score / Z-score negativo).
  - Regra vertebral **ISCD > 1,0 DP** entre vértebras adjacentes com sugestão de 1 clique usando as combinações pré-calculadas pelo Hologic (`L1-L3`, `L1-L2,L4`, `L1,L3-L4`, `L2-L4`, etc.).
  - Bloqueio diagnóstico caso restem menos de 2 vértebras válidas.
- **Regras Clínicas & Questionário**:
  - Seleção automática **T-score vs. Z-score** conforme idade/menopausa (com seletor manual para o radiologista; imprime apenas o escore escolhido).
  - Detecção de corticoide oculto em texto livre (ex.: `PREDNISOLONA`) mesmo quando a pergunta 5 está desmarcada.
  - Alertas de fratura por fragilidade prévia, indicação de Rádio 33% (hiperparatireoidismo), indicação de VFA e comparação evolutiva pela **MVS** configurável da clínica.
- **Exportação**: Alternância instantânea entre **Modelo Clínica** e **PADI 2026**, **Copiar Formatado**, **Baixar `.RTF`** e **Imprimir / PDF**.
- **Composição Corporal por DXA**: Aba dedicada com cálculo de IMC (OMS), Índice de Massa Magra Apendicular (MMA/h²), Índice de Gordura (FMI) e Relação Androide/Ginóide.

## Publicação no GitHub Pages

1. Faça `git push` desta pasta para um repositório no seu GitHub.
2. No GitHub, acesse **Settings → Pages**.
3. Em **Build and deployment → Source**, selecione **Deploy from a branch**, escolha `main` e pasta `/ (root)` e clique em **Save**.
4. Em ~1 minuto o site estará disponível na URL do seu GitHub Pages, pronto para uso em qualquer estação da clínica.

## Uso Local (Desenvolvimento)

```bash
python -m http.server 8765
```

Acesse `http://localhost:8765`.
