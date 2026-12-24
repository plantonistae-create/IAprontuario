# Radar piloto: o que precisa da aprovação do médico

O documento de revisão é o `Relatorio-Radar-NEXA.pdf`, gerado por `node piloto-radar/relatorio.cjs`. Fichas, perguntas, faixas pediátricas e fontes saem de `roteiros.js` e `core.js`; as tabelas de vitais do adulto e de avisos combinados são escritas no próprio `relatorio.cjs` e precisam ser atualizadas junto com `core.js`.

Nada foi aprovado clinicamente. Pendente de decisão:

1. Roteiros, faixas de vitais e avisos combinados.
2. Vermelho de FC e FR na criança: fora de p1 a p99 (atual) ou já fora de p10 a p90.
3. Condutas: hoje só no relatório, nunca na tela.
4. Botão "Levar para a HDA": muda a regra de o Radar não escrever no prontuário.
5. Cinco perguntas por vez: o `CLAUDE.md` ainda diz três.
6. Chamadas pagas, só com casos sintéticos, para testar a leitura da conversa por IA.

Impacto no NEXA Core: Data e Audit, lacuna (perfil, vitais e respostas sem registro próprio). Preservação, recuperação e exportação, não se aplica (o piloto não grava). Evolução, coberto (banco de perguntas reutilizável).
