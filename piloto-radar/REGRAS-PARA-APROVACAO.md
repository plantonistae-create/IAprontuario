# Radar guiado: aprovações do médico

O documento de revisão é o `Relatorio-Radar-NEXA.pdf`, gerado por `node piloto-radar/relatorio.cjs`. A revisão é feita em `radar-revisao.html`, gerado por `node piloto-radar/montar.cjs`. As tabelas de vitais do adulto e de avisos combinados são escritas no próprio `relatorio.cjs` e precisam ser atualizadas junto com `nexa-radar-guiado-core.js`.

Aprovado pelo proprietário em 25/12/2026:

1. Perguntas e ordem dos 48 roteiros (`nexa-radar-roteiros.js`).
2. Faixas dos vitais. Em lactente e criança, FC e FR ficam vermelhas fora de p10 a p90. O adolescente mantém a faixa amarela até p1 e p99 (escolha técnica, informada ao proprietário).
3. Avisos combinados.
4. Condutas revisadas aparecem num canto, recolhidas, como "Conduta proposta". O proprietário avalia no uso; `MOSTRAR_CONDUTA=false` em `nexa-radar-guiado.js` tira da tela.
5. Sem botão "Levar para a HDA": o Radar continua sem escrever no prontuário.
6. Até cinco perguntas por vez (`CLAUDE.md` atualizado).

A pedido do proprietário, voltaram no fim da lista as perguntas tiradas julgadas necessárias (`devolvidas`): visão no AVC, desmaio e vômitos na alergia, conseguir beber na dengue, tempo na pancada na cabeça. Continuam fora: melhora espontânea no AVC, diurético na convulsão e febre na criança. Esta última fica em `escuta`: nunca é perguntada, mas conta se alguém disser, porque alimenta avisos aprovados.

Pendente: chamadas pagas, só com casos sintéticos, para testar a leitura da conversa por IA.

Impacto no NEXA Core:

- Data e Audit: coberto por contrato (`RadarGuidedRecordSchema`, `core/radar/guided.mjs`) e por captura (`diffGuided`). Lacuna: a captura Data/Audit só roda com o piloto do cofre, que segue desligado em produção; até lá o registro fica no salvamento da própria consulta.
- Preservação e recuperação: coberto (`nexaRadar.snapshot().guided`, salvamento automático e recuperação da consulta).
- Exportação: representável e pseudonimizada, só com registros sintéticos. A exportação real continua desligada. O manifesto de exportação ainda não inclui este registro (lacuna).
- Evolução: coberto (banco versionado, ids estáveis, respostas ouvidas e confirmadas pelo médico separadas).
