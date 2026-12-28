# NEXA sem OpenAI — ensaio de laboratório

O comando cria oito consultas inventadas em português, gera o WAV com duas vozes locais, transcreve pelo Whisper, escreve pelo modelo MLX, aplica `ajustar`, executa `revisar` e registra os resultados. Cada etapa termina antes da próxima começar, inclusive quando há falha. Toda a execução de ferramentas externas usa o bloqueio de rede do macOS. Se o bloqueio falhar, a etapa é interrompida.

## Rodar no Mac

Disponibilize os pesos locais do Whisper e execute na raiz:

```sh
NEXA_WHISPER_MODEL="/caminho/absoluto/dos/pesos.bin" /tmp/nbin/node tools/core-offline/ensaio.mjs
```

O arquivo `~/nexa-core-lab/speech32/paths.txt` pode ter uma linha com o caminho do Whisper (formato atual), ou linhas `CHAVE=valor` com os nomes abaixo. Variáveis do ambiente têm prioridade. Nenhuma peça será instalada ou baixada.

| Variável | O que indica |
| --- | --- |
| `NEXA_WHISPER` | Executável whisper-cli local |
| `NEXA_WHISPER_MODEL` | Arquivo local dos pesos Whisper |
| `NEXA_PYTHON` | Python com MLX, padrão `~/nexa-core-lab/.venv/bin/python` |
| `NEXA_TEXT_MODEL` | Pasta local do modelo, padrão `~/nexa-core-lab/models/qwen3-8b-4bit` |
| `NEXA_PATHS` | Outro arquivo de caminhos locais |
| `NEXA_VOZ_MEDICO` e `NEXA_VOZ_PACIENTE` | Duas vozes brasileiras instaladas, padrões Felipe e Luciana |
| `NEXA_WHISPER_GPU=1` | Usar GPU se o executável comportar; padrão CPU, 4 threads |
| `NEXA_CASE_MODE=upper` | Corpo do site em letras maiúsculas; padrão capitalização normal |
| `NEXA_CAPTURE_TRANSCRIPT=1` | Incluir a transcrição no corpo do site, conforme o opt-in existente |

Se faltar uma voz, consulte as vozes brasileiras já instaladas com `/usr/bin/say -v '?'` e indique duas diferentes. O ensaio precisa de uma versão do Whisper que gere JSON com os parâmetros e os segmentos, e de um modelo de texto compatível com `tools/core-texto-local/gerar.py`.

O argumento opcional é o caminho de uma lista JSON de **casos inventados** no formato de [casos.json](casos.json). Os IDs são únicos e usam somente letras, números, hífen ou sublinhado. Os exemplos começam com `inventado-`. Cada caso tem `falas` com `quem` (médico, paciente ou mãe) e `texto`, e `esperado` com critérios de transcrição e de prontuário. Os padrões `tem` e `nao` são expressões regulares em minúsculas e sem acentos. Na transcrição, a pontuação vira espaço. Não use prontuários reais.

## Ler o resultado

O comando mostra uma pasta temporária exclusiva fora do repositório. Nela ficam `relatorio.json`, `relatorio.md` e uma pasta por caso com o WAV, transcrição, saída crua, saída ajustada, revisão e `resposta-site.json`. Os relatórios são atualizados a cada caso; os artefatos intermediários permanecem para conferência de falhas.

- Os erros de transcrição verificam termos e frases clínicas selecionadas. Os erros de texto verificam campos contra o esperado, antes e depois das regras. Com uma falha anterior na transcrição, a causa do erro de texto pode ser indeterminada.
- O resultado ajustado é validado por `nexa-core-text-v1` e o corpo do site inclui os campos vazios de assistência, a revisão de medicamentos e a origem ainda não verificada. O controle de fala usado no áudio não é entregue ao modelo. As travas de texto têm limitações sem identificação dos falantes.
- O tempo inclui a carga e a conclusão de cada etapa. A memória vem de `/usr/bin/time -l`; para MLX também é registrado o pico informado pelo gerador. A medição de RSS não cobre toda a memória unificada.
- Uma falha técnica gera código de saída 1 e é registrada, sem executar as etapas seguintes daquele caso. Diferenças clínicas são registradas para conferência, mesmo que todos os processos terminem normalmente.

## Verificação

```sh
/tmp/nbin/node --test tests/nexa-core-offline.test.mjs
/tmp/nbin/node tests/nexa-core-offline.e2e.cjs
```

O E2E usa executáveis falsos, a chamada real do comando e as regras fixas reais. Requer o sandbox e a medição do macOS disponíveis. Não usa navegador, modelo ou voz.

## Impacto e limites

- **Data e Audit:** casos e versões inventados, sem identificação pessoal, grant ou autorização de treino. A saída crua e ajustada é guardada para o dono conferir. O relatório é de desenvolvimento, sem registrar dados de atendimento (A) ou auditoria clínica (B) e sem presumir elegibilidade de avaliação (C) ou treino (D).
- **Preservação:** uma pasta exclusiva por execução, sem sobrescrever ensaios anteriores. **Recuperação:** artefatos e relatórios parciais permitem investigar falhas; retomar automaticamente um ensaio ainda não existe.
- **Exportação:** JSON e Markdown locais, sem exportação clínica, envio, assinatura ou alteração dos contratos de captura e direitos existentes.
- **Core:** usa o esquema de documentação e o formato do corpo de resposta vigente. Exame, sinais vitais e avaliação pertencem ao médico. A separação de falantes, transcrição ao vivo, integração do transporte local, autenticação, cabeçalhos e captura autorizada são lacunas. Radar guiado e auditoria possuem peças locais que serão reutilizadas na futura integração.
- Gate C, flags, site, infraestrutura de dados e versão de publicação seguem sob as regras do proprietário.
