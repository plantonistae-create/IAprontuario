# O Core escreve o prontuário sem OpenAI? (28/12/2026)

**Resposta: ainda não.** Sem treino, os modelos locais cometem erros graves. Nada foi ligado ao NEXA.

Medido neste Mac (M5, 16 GB), sem rede, com 26 consultas inventadas. Desenvolvimento, amostra pequena, mesmo autor das instruções e dos casos: não é avaliação independente nem prova de segurança.

| Modelo e instruções | Consultas sem falha | Tempo mediano | Memória |
|---|---|---|---|
| Qwen3 8B, instruções atuais do servidor | 9 de 16 | 7,3 s | 6,0 GB |
| Qwen3 4B, instruções atuais do servidor | 7 de 16 | 6,2 s | 3,8 GB |
| Qwen3 8B, instruções curtas | 10 de 16 | 7,2 s | 4,9 GB |
| Qwen3 8B, instruções curtas, 10 consultas novas | 4 de 10 | 9,2 s | 4,9 GB |

As contagens já incluem as regras fixas (`ajustar`), que levaram o 8B de 3 para 9 de 16 com as instruções atuais.

**Erros graves vistos:** alergia a dipirona perdida; dose e horário de losartana inventados; idade inventada; "nega falta de ar" para quem tinha; "nega alergias" sem ninguém ter perguntado.

**Travas (`revisar`)** comparam o texto com a conversa e avisam, sem completar nada. Foram ampliadas depois de ver estes resultados, então o número é otimista: das 12 consultas com falha nas instruções curtas, 1 não gerou aviso. Elas também avisam demais: foram 32 avisos em 26 consultas, e nem todos apontam erro.

**O que isto decide**
1. As travas e regras fixas servem para qualquer modelo, inclusive o atual.
2. O 8B precisa de treino antes de escrever prontuário. O material de treino não pode vir da OpenAI, do Codex nem do Claude.
3. A tomada para ligar o Core existe e está desligada (`nexa-core-text-v1`).

Repetir: `montar.mjs` → `gerar.py` → `conferir.mjs`, em `core/bench/texto-local`. Os 10 casos de conferência já foram vistos e contam como desenvolvimento daqui em diante.

NEXA Core: Data e Audit não aplicáveis (nenhum dado real); preservação, recuperação e exportação não mudam; evolução coberta pelos casos e testes.
