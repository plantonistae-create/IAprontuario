# Radar piloto: o que precisa da sua aprovação

Tudo abaixo é rascunho escrito por IA, sem revisão clínica. Só a tabela pediátrica de FC e FR tem fonte. Marque, corrija ou risque.

## 1. Perguntas, na ordem em que aparecem (3 por vez)

**GECA (A09):** sangue/muco/pus (alarme) · tempo de evolução · febre (alarme) · dor abdominal · evacuações por dia · tolera líquidos (alarme se não) · vômitos · urina diminuída (alarme).

**Quadro respiratório:** início súbito (alarme) · piora aos esforços · tosse seca ou com catarro · febre · dor no peito (alarme) · sangue no catarro (alarme) · tempo de evolução · chiado.

**Sempre:** alergias · comorbidades · medicações em uso. **Opcional:** antecedentes.

## 2. Faixas consideradas normais

**Adulto e idoso (rascunho sem fonte conferida):** PA 90–139 / 60–89 · FC 60–100 · FR 12–20.
**Todas as idades (rascunho sem fonte conferida):** saturação ≥ 95% · temperatura 35,5–37,7 °C.

**Pediatria, FC e FR por idade.** Fonte: Fleming et al., Lancet 2011;377:1011-18, Web Tables 4 e 5, lidas da reprodução no apêndice 7 de https://cdn.clinicaltrials.gov/large-docs/92/NCT04237792/Prot_000.pdf (o artigo original não foi aberto).
Normal = percentis 10 a 90. Limítrofe = entre 1 e 10 ou entre 90 e 99. Alterado = abaixo do 1 ou acima do 99.

| Idade | FC normal (p10–p90) | FC alterada (< p1 ou > p99) | FR normal (p10–p90) | FR alterada (< p1 ou > p99) |
|---|---|---|---|---|
| < 3 meses | 123–164 | < 107 ou > 181 | 34–57 | < 25 ou > 66 |
| 3 a 5 meses | 120–159 | < 104 ou > 175 | 33–55 | < 24 ou > 64 |
| 6 a 8 meses | 114–152 | < 98 ou > 168 | 31–52 | < 23 ou > 61 |
| 9 a 11 meses | 109–145 | < 93 ou > 161 | 30–50 | < 22 ou > 58 |
| 12 a 17 meses | 103–140 | < 88 ou > 156 | 28–46 | < 21 ou > 53 |
| 18 a 23 meses | 98–135 | < 82 ou > 149 | 25–40 | < 19 ou > 46 |
| 2 anos | 92–128 | < 76 ou > 142 | 22–34 | < 18 ou > 38 |
| 3 anos | 86–123 | < 70 ou > 136 | 21–29 | < 17 ou > 33 |
| 4 e 5 anos | 81–117 | < 65 ou > 131 | 20–27 | < 17 ou > 29 |
| 6 e 7 anos | 74–111 | < 59 ou > 123 | 18–24 | < 16 ou > 27 |
| 8 a 11 anos | 67–103 | < 52 ou > 115 | 16–22 | < 14 ou > 25 |
| 12 a 14 anos | 62–96 | < 47 ou > 108 | 15–21 | < 12 ou > 23 |
| 15 a 17 anos | 58–92 | < 43 ou > 104 | 13–19 | < 11 ou > 22 |

Pontos a decidir:
- Onde cortar "alterado" na criança (p99 é mais tolerante; p90 avisa mais cedo). Febre e choro também sobem a FC.
- Recém-nascido (primeiros dias) separado de "< 3 meses"?
- PA pediátrica: não classificada, porque depende de idade, sexo e altura.
- Febre em lactente com menos de 3 meses como sinal de alarme? Não está na tela.
- Saturação no DPOC e faixa do idoso.

## 3. Sinais que mudam a conduta (NÃO estão na tela)

| Hipótese | Se | Sugestão a mostrar | Sua decisão |
|---|---|---|---|
| GECA | sangue, muco ou pus **com** febre | avaliar antibiótico e exames | |
| GECA | não tolera líquidos ou urina muito diminuída | avaliar hidratação venosa / observação | |
| GECA | nenhum sinal de alarme | sintomáticos, hidratação e orientações de retorno | |
| Respiratório | saturação baixa, falta de ar súbita ou dor no peito | avaliar com prioridade e solicitar exames | |
| Respiratório | sangue no catarro | investigar antes de liberar | |

## 4. Impacto no NEXA Core (piloto)

- Data e Audit: lacuna. O piloto não grava nada; o formato de registro do Radar ainda não cobre perfil, vitais nem respostas por conversa.
- Preservação e recuperação: não se aplica (nada é salvo).
- Export: não se aplica (`REAL_EXPORT_ENABLED=false` intocado).
- Evolução do Core: lacuna, mesma causa.
