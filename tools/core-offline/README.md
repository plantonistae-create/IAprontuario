# NEXA sem OpenAI — ensaio de laboratório

O comando usa oito consultas inventadas em português por padrão, gera o WAV com vozes locais, transcreve pelo Whisper, escreve pelo modelo MLX, aplica `ajustar`, executa `revisar` e registra os resultados. Cada etapa termina antes da próxima começar, inclusive quando há falha. Toda a execução de ferramentas externas usa o bloqueio de rede do macOS. Se o bloqueio falhar, a etapa é interrompida.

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
| `NEXA_PYTHON` | Python com MLX e, para comparar vozes, numpy. Padrão `~/nexa-core-lab/.venv/bin/python` |
| `NEXA_TEXT_MODEL` | Pasta local do modelo, padrão `~/nexa-core-lab/models/qwen3-8b-4bit` |
| `NEXA_PATHS` | Outro arquivo de caminhos locais |
| `NEXA_VOZ_MEDICO` e `NEXA_VOZ_PACIENTE` | Duas vozes brasileiras instaladas, padrões Reed (Portuguese (Brazil)) e Luciana |
| `NEXA_VOZ_ACOMPANHANTE` | Terceira voz brasileira instalada, usada quando há criança/paciente e mãe/acompanhante na mesma consulta. Padrão Felipe |
| `NEXA_WHISPER_GPU=1` | Usar GPU se o executável comportar; padrão CPU, 4 threads |
| `NEXA_CASE_MODE=upper` | Corpo do site em letras maiúsculas; padrão capitalização normal |
| `NEXA_CAPTURE_TRANSCRIPT=1` | Incluir a transcrição no corpo do site, conforme o opt-in existente |

Se faltar uma voz, consulte as vozes brasileiras já instaladas com `/usr/bin/say -v '?'` e indique vozes diferentes para os papéis presentes. O ensaio precisa de uma versão do Whisper que gere JSON com os parâmetros e os segmentos, e de um modelo de texto compatível com `tools/core-texto-local/gerar.py`.

O argumento opcional é o caminho de uma lista JSON de **casos inventados** no formato de [casos.json](casos.json). Os IDs são únicos e usam somente letras, números, hífen ou sublinhado. Os exemplos começam com `inventado-`. Cada caso tem `falas` com `quem` (médico, paciente, mãe ou acompanhante) e `texto`, e `esperado` com critérios de transcrição e de prontuário. Os padrões `tem` e `nao` são expressões regulares em minúsculas e sem acentos. Na transcrição, a pontuação vira espaço. Não use prontuários reais.

## Consultas longas, papéis e ruído

A lista [casos-longos.json](casos-longos.json) traz quatro consultas de pronto-socorro inventadas, de desenvolvimento, com 34 a 37 falas. A duração estimada é de 2 a 3 minutos com a velocidade usual de fala e as pausas de áudio. Confira a duração medida no relatório.

```sh
# Uma execução compara o texto sem papéis e com papéis estimados.
/tmp/nbin/node tools/core-offline/ensaio.mjs tools/core-offline/casos-longos.json --quem-falou

# A mesma comparação com ruído branco leve ou forte.
/tmp/nbin/node tools/core-offline/ensaio.mjs tools/core-offline/casos-longos.json --quem-falou --ruido=leve
/tmp/nbin/node tools/core-offline/ensaio.mjs tools/core-offline/casos-longos.json --quem-falou --ruido=forte
```

Os comandos pressupõem os caminhos locais configurados acima. A opção `--ruido` sozinha usa o nível leve. Os dois níveis somam ruído uniforme de semente 12345, com relação sinal/ruído alvo de 20 dB (leve) e 10 dB (forte), calculada sobre o RMS do áudio inteiro. O relatório informa a saturação de amostras. `consulta-limpa.wav` guarda o original. `consulta.wav` é o áudio entregue ao Whisper e ao eventual ensaio ao vivo.

Com `--quem-falou`, o agrupador local `vozes.py` compara a altura e o timbre das vozes usando os tempos do Whisper no WAV efetivamente transcrito, inclusive com barulho. As pistas de texto já existentes votam no papel de cada grupo. O relatório compara acertos, erros e incertos por palavra igual alinhada às falas inventadas, separando as palavras sem par. `quem-falou-texto.json` guarda a comparação só pelo texto. `quem-falou.json` guarda o resultado de voz e texto, com apenas `texto`, `grupo`, `folga` e `papel` em cada linha. Grupo é um número local à consulta (0 ou 1), ou nulo quando a voz não pode ser separada. A folga varia de 0 a 1 e indica a diferença de distância entre os dois grupos, sem representar uma probabilidade de acerto. `consultation-speakers.json` tem os segmentos no formato do site (`speaker`, `start`, `end`, `text`), com tempos em segundos. Trechos sem grupo recebem um locutor incerto individual. Os papéis estimados exigem confirmação do médico.

As travas de segurança são provisórias e explicadas abaixo.

- Um trecho precisa ter pelo menos 350 ms, incluindo pelo menos 250 ms com altura de voz identificável e pelo menos um quarto dos quadros com energia de fala. Trechos com tempos sobrepostos, alteração grande de altura ou indícios de duas vozes simultâneas ficam incertos. Ruído ou fala sobreposta podem ser indistinguíveis em alguns sinais.
- Para separar dois grupos, são necessários ao menos dois trechos úteis em cada um. A distância entre os centros dos grupos precisa ser de pelo menos 3 unidades na escala usada pelo agrupador e de pelo menos 1,2 vez a soma dos raios RMS dos grupos acrescida de 1. As medidas de timbre têm escala mínima de 1 e as de altura de 0,12 oitava, com peso 4 para a altura. Isso reduz o risco de dividir pequenas variações de uma mesma voz em dois grupos. Uma divisão em três grupos bem separados, com redução superior a 45% do custo de agrupamento, deixa os papéis incertos. Pistas diretas de três papéis também deixam a identificação incerta.
- Cada trecho que vota precisa ter folga de pelo menos 0,15. Cada grupo exige pelo menos dois votos a mais que o segundo colocado e pelo menos dois terços dos votos diretos. Atribuição só ocorre se os dois papéis forem distintos e um deles for médico. Respostas curtas inferidas pela sequência não votam. Linha com pistas conflitantes ou folga baixa fica incerta.

A voz é comparada em um processo Python local, com numpy e com bloqueio de rede. O WAV e os tempos entram pela memória do processo. Altura, timbre e vetores são descartados quando ele termina. Se faltar numpy ou falhar o processo, o resultado de voz fica inteiro INCERTO e o relatório dá um aviso. Os casos são inventados. A síntese usa uma terceira voz distinta quando criança e mãe participam. Os limites foram exercitados com tons e ruído gerados por programa e precisam ser conferidos em fala natural.

A transcrição original fica em `transcricao.txt` e a versão com papéis em `transcricao-com-papeis.txt`. As duas entradas usam a mesma instrução, a mesma transcrição do Whisper e uma única carga do modelo MLX. Os papéis são estimativas explicitadas ao modelo. As falas de referência ficam fora do pedido de texto. O ajuste usa a transcrição original para normalizar a origem da HDA. A revisão da versão com papéis usa o texto rotulado. Os arquivos da segunda versão começam com `com-papeis-` e a comparação de erros e avisos fica em ambos os relatórios.

O alvo é aproximadamente 60 segundos de processamento por caso, com a síntese, a transcrição e as duas gerações incluídas. O relatório mede o total de parede, o tempo de cada etapa e o tempo de geração informado pelo MLX. O ensaio não espera os 2 a 3 minutos de reprodução. O tempo com modelos e vozes instalados ainda precisa ser medido.

## Ler o resultado

O comando mostra uma pasta temporária exclusiva fora do repositório. Nela ficam `relatorio.json`, `relatorio.md` e uma pasta por caso com o WAV, transcrição, saída crua, saída ajustada, revisão e `resposta-site.json`. Os relatórios são atualizados a cada caso; os artefatos intermediários permanecem para conferência de falhas.

- Os erros de transcrição verificam termos e frases clínicas selecionadas. Os erros de texto verificam campos contra o esperado, antes e depois das regras. Com uma falha anterior na transcrição, a causa do erro de texto pode ser indeterminada.
- O resultado ajustado é validado por `nexa-core-text-v1` e o corpo do site inclui os campos vazios de assistência, a revisão de medicamentos e a origem ainda não verificada. Os rótulos da síntese ficam fora do modelo. As travas de texto têm limitações quando os papéis são desconhecidos ou estimados. A regra de negativa de comorbidade omitida gera um aviso para conferência e mantém o campo original.
- O tempo inclui a carga e a conclusão de cada etapa. A memória vem de `/usr/bin/time -l`; para MLX também é registrado o pico informado pelo gerador. A medição de RSS não cobre toda a memória unificada.
- Uma falha técnica gera código de saída 1 e é registrada, sem executar as etapas seguintes daquele caso. Se só a comparação de vozes falhar, o ensaio registra o aviso e segue com papéis incertos. Diferenças clínicas são registradas para conferência, mesmo que todos os processos terminem normalmente.

## Ao vivo

Depois de gerar o áudio e a transcrição final de uma consulta inventada com `ensaio.mjs`, rode um dos comandos abaixo. A pasta com os resultados anteriores é apenas lida. O novo relatório fica em uma pasta exclusiva indicada pelo comando. Para o ensaio ao vivo, bastam o executável e os pesos locais do Whisper. Quando o relatório anterior inclui `--quem-falou`, a comparação de vozes também usa o Python com numpy.

```sh
# Todas as consultas inventadas de um ensaio anterior, modo acelerado
/tmp/nbin/node tools/core-offline/aovivo.mjs /tmp/nexa-core-offline-XXXXX

# Uma consulta inventada, respeitando a velocidade do áudio
/tmp/nbin/node tools/core-offline/aovivo.mjs /caminho/consulta.wav /caminho/transcricao.txt --tempo-real

# Opcional: um único modelo carregado, se whisper-server já existir ao lado de whisper-cli
/tmp/nbin/node tools/core-offline/aovivo.mjs /tmp/nexa-core-offline-XXXXX --server
```

Use apenas WAV inventado mono PCM de 16 bits e 16 kHz, como o gerado por `audio.py`. Se omitir o segundo arquivo no comando de uma consulta, é usado `transcricao.txt` na mesma pasta do WAV. O modo acelerado simula a chegada do áudio e mede os tempos reais dos processos. O modo tempo real entrega os blocos de 250 ms pelos tempos do WAV e o reconhecimento trabalha em fila, sem parar a chegada de áudio. Um trecho com falha fica marcado e os próximos continuam.

Fala com menos de 2,5 s espera a próxima, até 3 s de silêncio, porque o Whisper erra frases curtas isoladas. Nas demais, o corte ocorre após 500 ms de pausa (RMS abaixo de 0,8% da amplitude máxima) ou no limite de 12 segundos, incluindo a sobreposição de 500 ms nos cortes por limite. O modelo recebe apenas trechos com energia de fala nova. Em uma sobreposição, o maior encontro de até oito palavras entre o fim do trecho anterior e o início do atual é retirado, ignorando acentos, caixa e pontuação. A energia é uma aproximação de voz. Ruído, voz baixa, palavras cortadas e reconhecimento diferente do mesmo áudio podem afetar o resultado. O texto bruto permanece disponível para conferência.

O evento de sucesso é exatamente `{ "type": "conversation.item.input_audio_transcription.completed", "item_id": "trecho-1", "transcript": "..." }` e a falha usa `conversation.item.input_audio_transcription.failed` com o mesmo identificador. As referências no site são `index.html:3897-3903` (tratamento do evento), `index.html:3938` (evento do plano alternativo), `index.html:5922` (transcrição entregue ao Radar), `nexa-radar-controller.js:455-465` (buffer em ordem) e `nexa-radar-guiado.js:29-42` (novas linhas entregues a `frases` e `ouvir`). A medição usa o buffer e o núcleo guiado reais em Node, incluindo as cinco perguntas em foco (`nexa-radar-guiado-core.js:286-288,346-347`). Na tela, a leitura ocorre a cada 500 ms (`nexa-radar-guiado.js:205`).

O `aovivo.json` de cada caso registra o texto bruto e o texto entregue ao Radar, os eventos, os tempos de corte, de fila, de processo, de carga do modelo (quando informada pelo Whisper) e as mudanças nas perguntas em foco. O atraso usa o fim do último bloco com energia de fala no trecho, com resolução de 250 ms. Em cortes por limite, a fala ainda pode estar em andamento. O tempo do núcleo exclui o navegador e a espera da tela. A diferença de palavras usa a distância de edição (inserções, remoções e trocas) em relação à transcrição final, sem acentos, caixa e pontuação. O Radar é também executado com o texto final e estado novo. O relatório apresenta o número de respostas ao vivo, com o final e coincidentes, além dos valores e pedidos de confirmação em JSON. A transcrição final é uma referência de comparação, sem validação médica.

Quando a comparação de vozes está ativa, `criarQuemFalouAoVivo` recebe o WAV e os tempos de cada trecho novo, reavalia os grupos anteriores e devolve as linhas atualizadas. A confirmação explícita via `confirmar(indice, papel)` está ligada ao trecho, mesmo que seu grupo mude ou que apareça uma terceira voz. Cada confirmação ou correção fica no histórico com data e hora. Os resultados sucessivos e confirmações são guardados no `aovivo.json` do ensaio inventado. A fala original e as entradas do Radar continuam preservadas. Trechos deduplicados por sobreposição e retornos sem tempos (como o modo servidor atual) ficam incertos. O processamento incremental repete a comparação da voz acumulada na memória a cada trecho. A latência em fala natural ainda precisa ser medida.

O `whisper-cli` carrega os pesos a cada trecho, sob o bloqueio de rede do macOS. O `--server` inicia um processo próprio restrito a `127.0.0.1:18089`, bloqueia conexões externas, usa a mesma fila e encerra o processo ao terminar. A porta precisa estar livre. O relatório separa o tempo até o servidor ficar pronto (que inclui a carga inicial) e a carga de modelo informada pelo Whisper, quando disponível. Nenhuma peça é baixada, instalada ou compilada. A opção do servidor depende da compatibilidade do binário local e ainda requer ensaio com esse binário.

## Verificação

```sh
/tmp/nbin/node --test tests/nexa-core-offline.test.mjs
/tmp/nbin/node tests/nexa-core-offline.e2e.cjs
/tmp/nbin/node --test tests/nexa-core-offline-longo.test.mjs
/tmp/nbin/node tests/nexa-core-offline-longo.e2e.cjs
/tmp/nbin/node --test tests/nexa-core-offline-vozes.test.mjs
/tmp/nbin/node tests/nexa-core-offline-vozes.e2e.cjs
/tmp/nbin/node --test tests/nexa-core-aovivo.test.mjs
/tmp/nbin/node tests/nexa-core-aovivo.e2e.cjs
```

O E2E usa executáveis falsos, a chamada real do comando e as regras fixas reais. Requer o sandbox e a medição do macOS disponíveis. Não usa navegador, modelo ou voz de computador. Os testes de voz usam tons e ruído gerados por programa e pulam a parte que depende de numpy se ele faltar na venv local.

## Impacto e limites

- **Data e Audit:** casos e versões inventados, sem identificação pessoal, grant ou autorização de treino. A saída crua e ajustada das duas versões, a transcrição original, as estimativas, as confirmações explícitas e o áudio limpo (quando há ruído) são guardados para o dono conferir. O registro de voz e texto e suas versões ao vivo são validados pelos esquemas estritos em `core/schemas/radar-record.mjs`. As medidas de voz ficam na memória. O relatório é de desenvolvimento, sem registrar dados de atendimento (A) ou auditoria clínica (B) e sem presumir elegibilidade de avaliação (C) ou treino (D).
- **Preservação:** uma pasta exclusiva por execução, sem sobrescrever ensaios anteriores. **Recuperação:** artefatos e relatórios parciais permitem investigar falhas; retomar automaticamente um ensaio ainda não existe.
- **Exportação:** JSON e Markdown locais, sem exportação clínica, envio, assinatura ou alteração dos contratos de captura e direitos existentes.
- **Core:** usa o esquema de documentação e o formato do corpo de resposta vigente. O ensaio ao vivo também usa o formato de evento do site e o núcleo guiado, com os históricos de respostas reconhecidas convertidos pelo `buildGuidedRecord` ao esquema `RadarGuidedRecordSchema`. Os históricos ao vivo e final são distintos, com o mesmo ID fictício de consulta, texto livre minimizado e respostas sem validação médica. Os tempos e o áudio são artefatos do ensaio. Exame, sinais vitais e avaliação pertencem ao médico. A inferência de papéis é experimental e não equivale à confirmação médica. A medição com fala natural e modelos locais, integração do transporte local, autenticação, cabeçalhos e captura autorizada são lacunas. O ensaio ao vivo guarda os eventos e resultados parciais por trecho para investigação, com retomada manual a partir do WAV original.
- Gate C, flags, site, infraestrutura de dados e versão de publicação seguem sob as regras do proprietário.

## Prontuário por fatos com prova

```sh
/tmp/nbin/node tools/core-offline/ensaio.mjs tools/core-offline/casos-longos.json --fatos
```

O modo `--fatos` compara a consulta inteira com a leitura por pares de pergunta e resposta, seis por bloco. Use `--so-fatos` para pedir somente os blocos de fatos ao modelo. Há uma só transcrição e uma só carga do modelo por caso. Com `--quem-falou`, os papéis estimados ajudam a separar as falas. Sem papel conhecido, o programa usa a interrogação e reconhece instruções médicas usuais. Uma fala do médico abre outro par, inclusive quando é uma instrução. Respostas contíguas podem fazer parte do mesmo par. Pergunta sem resposta e relato espontâneo também têm lugar no formato.

Cada entrada de fatos usa `fatos/instrucao-pares.txt`, com números locais a partir de 1. Espera-se uma linha por par. A prova é a pergunta e a resposta que o programa enviou naquele número. O programa confere os dados específicos, interpreta a polaridade, classifica o destino pela pergunta e avisa quando falta uma linha ou quando há dúvida. O léxico `fatos/lexico-v1.mjs` permite sugerir nomes de remédios por semelhança sonora de até três palavras, apenas em contexto de remédio ou alergia. O nome ouvido permanece no texto, seguido da sugestão entre colchetes e com interrogação. Nomes próximos demais ficam sem sugestão. Termos clínicos parecidos na pergunta geram apenas aviso. Os avisos registram a versão do léxico e mantêm as provas do par. História familiar e idade em meses ficam em avisos. Respostas de tempo e características podem compor uma frase de HDA com mais de um par, mantendo as duas provas. O resultado respeita o contrato atual, passa pelo ajuste de texto e pela revisão local.

`pedidos.jsonl` e `gerado.jsonl` guardam as entradas numeradas e saídas do modelo na ordem da execução. `fatos-cru.json`, `fatos-ajustado.json`, `fatos-revisao.json` e `fatos-resposta-site.json` guardam os resultados. `fatos-audit.json` reutiliza o esquema estrito de auditoria de fatos, restrito a desenvolvimento sintético. Em cada fato, `pedaco` identifica o bloco, `linha` é o número local do **par**, `pergunta` e `trecho` têm as falas originais do par, e `provas` contém essas falas. A vinculação de uma frase final usa os IDs dos fatos. O hash em execução do CLI é o da transcrição original; no replay da fixture histórica, é o do texto dos pares recebidos. Uma interrupção posterior do uso de um remédio preserva o fato anterior na auditoria e registra o aviso com a nova prova.

A separação sem rótulo pode confundir falas quando o reconhecimento perde interrogações ou mistura locutores no mesmo trecho. Uma prova textual não equivale a confirmação médica. O vocabulário de nomes, a identificação de negações mistas e a conferência de unidades e tempo têm limites. O relatório mede padrões de falsidade selecionados por caso, sem representar validação clínica geral. Nenhum caso é elegível para avaliação formal ou treino. O prontuário por fatos permanece no ensaio local; a captura clínica e a exportação clínica continuam sob os contratos existentes. Os arquivos intermediários permitem conferência e recuperação manual.

Testes focados locais (sem modelos):

```sh
/tmp/nbin/node --test tests/nexa-core-fatos.test.mjs tests/nexa-core-fatos-conferencia.test.mjs
/tmp/nbin/node --test --test-name-pattern='auditoria offline de fatos' tests/core/radar-record.test.mjs
```

A fixture de regressão ativa é `tests/fixtures/core-fatos-pares-saida-real.json` (vinte e quatro consultas inventadas). O teste `tests/nexa-core-fatos-conferencia.test.mjs` usa os critérios originais (que também detectam nomes dentro de sugestões entre colchetes) e mede, separadamente, os padrões proibidos por consulta e os vazamentos de dados conhecidos entre pares. As saídas históricas incluem imperfeições do reconhecimento e da montagem anterior dos pares; são lidas tal como foram enviadas ao modelo, sem completar com as falas de referência.

Fixtures aposentadas, preservadas para comparação histórica:

- `core-fatos-saida-real.json` e `core-fatos-saida-real-2.json` vieram da instrução de prova copiada.
- `core-fatos-linhas-saida-real.json` veio do formato por linhas numeradas.

Esses formatos têm unidades de leitura e saídas diferentes. Alterar as saídas históricas para o formato de pares invalidaria a comparação.

Os E2E `tests/nexa-core-fatos.e2e.cjs` e `tests/nexa-core-fatos-conferencia.e2e.cjs` usam processos falsos e a chamada real do CLI, com o sandbox e a medição do macOS. Não abrem navegador nem usam modelos.
