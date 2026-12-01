# NEXA S7.8 — MediaRecorder: janela de perda antes da confirmação durável

**Escopo/limites:** tom sintético de 440 Hz, **sem microfone e sem paciente**; motores Playwright 1.62.1 (Chromium headless e WebKit do Playwright) em macOS. **Não é** Safari app, nem Windows, nem Edge. Resultado bruto: `labs/nexa-s78/mediarecorder-timeslice-probe.result.json` (reprodutível com `mediarecorder-timeslice-probe.cjs`).

## Fato do código
Com o vault ligado (piloto), `index.html` usa `mediaRecorder.start(10000)`; sem piloto, `start()` sem timeslice (fluxo antigo, inalterado). Logo, a **janela de áudio ainda não confirmada como durável** é de até ~10 s (+ tempo de `append`) em qualquer navegador.

## Medição (36 s, 6 estratégias, ambos os motores)
| Estratégia | Chunks (36 s) | Maior intervalo | Áudio não confirmado numa morte simulada em 27 s |
|---|---|---|---|
| timeslice 10 000 ms (atual) | 4 | ~10,0 s | **~7,0 s** (Chromium 6,96 · WebKit 6,98) |
| 5 000 ms | 8 | ~5,0 s | ~1,8–2,0 s |
| 2 000 ms | 18 | ~2,0 s | 0,5 (Chromium) · 0,96 s (WebKit) |
| 1 000 ms | 36 | ~1,0 s | 0,5 · 0,91 s |
| 10 000 + `requestData()` a cada 2 s | 18–21 | ~2,0 s | ~1,0 s |
Tamanho total praticamente igual entre estratégias (diferença <0,2 % no Chromium; idêntico no WebKit).

## Conclusões
1. **Neste WebKit emulado a entrega respeita o timeslice** (a frequência menor observada antes **não foi reproduzida** com tom sintético). Se persistir no Safari real ou com microfone real, é efeito do app/Safari, **não comprovado aqui**; precisa da sessão física.
2. O risco real é o parâmetro: 10 s ⇒ até 10 s de áudio perdido num encerramento abrupto. Reduzir para **2 s** corta a janela para ≤~2 s sem custo de tamanho. Custo esperado: 5× mais `append` cifrados (chunks de ~32 KB a 128 kbps) — **não medido** em computador modesto.
3. `requestData()` periódico é equivalente e mais portátil, mas mais complexo que simplesmente reduzir o timeslice.

## Recomendação (não aplicada ao `index.html`)
Tornar o timeslice configurável (`APP_CONFIG.vaultTimesliceMs`, padrão 10 000 ⇒ comportamento idêntico) e, após a sessão física Windows (mic real, CPU/memória em máquina modesta), propor 2 000 ms. Patch preparado em `docs/patches/S78-vault-timeslice-config.PROPOSED.patch` (não aplicado; exige e2e de vault + autorização por tocar arquivo servido).

## Custo do `append` no cofre (1 h modelada a 128 kbps, bytes aleatórios; `labs/nexa-s78/vault-append-bench.cjs`)
| Motor (emulado) | Cadência | Appends | p50 / p95 / máx | Tempo ocupado em 1 h |
|---|---|---|---|---|
| Chromium | 10 s (360 × 160 KB) | 360 | 1,2 / 1,4 / 13,6 ms | 0,012 % |
| Chromium | 2 s (1800 × 32 KB) | 1800 | 1,1 / 1,3 / 13,3 ms | 0,058 % |
| WebKit | 10 s | 360 | 5 / 7 / 8 ms | 0,052 % |
| WebKit | 2 s | 1800 | 5 / 6 / 8 ms | 0,231 % |
Todos os appends concluídos sem erro. Isso foi num Mac moderno: **computador modesto Windows NÃO medido**; o executor/sessão física deve repetir (CPU e memória). Pelo que foi medido, o custo de 2 s é desprezível.
