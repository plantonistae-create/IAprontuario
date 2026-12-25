# Radar piloto: aprovações do médico

O documento de revisão é o `Relatorio-Radar-NEXA.pdf`, gerado por `node piloto-radar/relatorio.cjs`. A revisão é feita em `radar-revisao.html`, gerado por `node piloto-radar/montar.cjs`. As tabelas de vitais do adulto e de avisos combinados são escritas no próprio `relatorio.cjs` e precisam ser atualizadas junto com `core.js`.

Aprovado pelo proprietário em 25/12/2026, só para o piloto:

1. Perguntas e ordem de 12 roteiros, marcados com `aprovado` em `roteiros.js`. O texto de conduta não entra nessa aprovação.
2. Faixas dos vitais. Em lactente e criança, FC e FR ficam vermelhas fora de p10 a p90. O adolescente mantém a faixa amarela até p1 e p99 (escolha técnica, informada ao proprietário).
3. Avisos combinados.
4. Condutas não aparecem na tela.
5. Sem botão "Levar para a HDA": o Radar continua sem escrever no prontuário.
6. Até cinco perguntas por vez (`CLAUDE.md` atualizado).

A pedido do proprietário, voltaram no fim da lista as perguntas tiradas julgadas necessárias (`devolvidas`): visão no AVC, desmaio e vômitos na alergia, conseguir beber na dengue, tempo na pancada na cabeça. Continuam fora: melhora espontânea no AVC, diurético na convulsão e febre na criança. Esta última fica em `escuta`: nunca é perguntada, mas conta se alguém disser, porque alimenta avisos aprovados.

Pendente:

1. Os outros 36 roteiros, já reordenados seguindo o padrão dos 12 aprovados (nenhuma pergunta tirada ou incluída).
2. Chamadas pagas, só com casos sintéticos, para testar a leitura da conversa por IA.

Impacto no NEXA Core: Data e Audit, lacuna (perfil, vitais e respostas sem registro próprio). Preservação, recuperação e exportação, não se aplica (o piloto não grava). Evolução, coberto (banco de perguntas reutilizável).
