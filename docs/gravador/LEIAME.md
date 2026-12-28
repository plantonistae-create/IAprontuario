# Gravador remoto — base, telas e adaptador desligados

Arquitetura A. No futuro, o celular grava e transcreve; o computador recebe somente frases concluídas e alimenta o Radar do atendimento vinculado.

## Base existente

- `nexa-gravador-core.js` (UMD) sem DOM, rede ou persistência. Código de 128 bits aleatórios (hex, adequado a QR), hash SHA-256 em memória, validade de cinco minutos, consumo único e uma sessão ativa por conta no registro local. Consentimento afirmativo registrado por referência é obrigatório para iniciar. A troca de atendimento encerra a sessão; revogação é definitiva. Com 20 s sem batimento a gravação pausa, e o mesmo aparelho pode reconectar e retomar explicitamente. Expiração total provisória de 12 horas.
- Emissor e receptor preservam o versionamento pelo campo `versao` em `{versao, sessao, seq, id, texto, em}` (v1, sequência desde 1, `em` em milissegundos Unix). Buffer em memória, deduplicação por sequência e ID, entrega contígua e pedido por intervalos de sequências faltantes. O anúncio da última sequência também sinaliza perda da cauda. O emissor conserva todas as frases da sessão para reenvio; `confirmadasDesde` permite recuperar a sequência contígua caso o consumo local falhe. Um emissor/receptor por sessão; reconectar reutiliza os mesmos objetos.
- WebCrypto ECDH P-256 efêmero + HKDF-SHA-256 vinculado à sessão + AES-256-GCM. Chaves privadas e AES não exportáveis; IV de 96 bits com prefixo e contador reservado antes de cifrar, único por chave inclusive no reenvio. `estabelecer` exige impressão SHA-256 da chave pública remota verificada por via independente. Frases cifradas autenticam versão, sessão e sequência; o receptor recebe o envelope após decifrá-lo.
- SQL aguardando revisão, sem aplicação; testes locais com `/tmp/nbin/node --test tests/nexa-gravador-core.test.cjs`.

## Telas e adaptador (segunda rodada)

- `nexa-gravador-ui.js` (UMD) só publica a API no navegador quando `window.NEXA_GRAVADOR === true` no carregamento. A montagem também verifica o flag. CommonJS permite testar a lógica sem DOM. `nexa-gravador-ui.css` é isolado e usa os tokens e a tipografia Commercial 4.1, incluindo os dois atributos de tema do NEXA. Nenhuma inclusão em `index.html` ou `sw.js`.
- Computador com convite temporário, nome do aparelho, estados e Desconectar. Celular com código, consentimento, Iniciar/Pausar/Encerrar, relógio acumulado de captura e aviso de conexão perdida; montar em página exclusiva sem carregar prontuário, Radar ou o aplicativo clínico. Área de QR reservada; **QR ainda não implementado**.
- A UI usa a máquina de estados e o emissor/receptor do Core. O adaptador conserva os objetos e sequências na reconexão, solicita as lacunas e anuncia a última sequência periodicamente, inclusive quando pausado. A entrega síncrona ao consumidor é em ordem e não repete as frases cuja entrega foi bem-sucedida. O cursor de consumo pode ser retentado após falha.
- Ao encerrar normalmente, inclusive por Desconectar no computador, o celular pausa a captura, recebe resultados finais ainda pendentes, pausa o estado Core, anuncia a sequência final e só encerra após confirmação dessa sequência completa pelo consumidor no computador. O pedido e a confirmação podem ser repetidos. Se a drenagem falhar ou a conexão estiver perdida, o encerramento normal fica pendente. Na troca de atendimento, o bloqueio e o encerramento são imediatos; a tela avisa sobre confirmação incompleta e nenhuma frase tardia entra no novo atendimento. Expiração e desmontagem são interrupções, com possível perda.
- Um tick por segundo atualiza o estado e o relógio; batimento do celular a cada cinco segundos, queda após 20 s sem sucesso, interrupção local da captura e retorno pausado. O temporizador mede o tempo entre início e pedido de pausa ou detecção da queda. Resultados tardios de uma captura interrompida são rejeitados; resultados ainda em processamento na queda podem ser perdidos.
- Testes de lógica em `tests/nexa-gravador-ui.test.cjs`; transporte de teste em `tests/helpers/gravador-memoria.js`. E2E em `tests/nexa-gravador-ui.e2e.cjs` com o servidor de `tests/helpers/radar3-harness.cjs`, duas instâncias e temas claro/escuro em 390 e 1440 px. O E2E foi escrito e teve sintaxe verificada; execução em navegador pendente. Validação de lógica com `/tmp/nbin/node --test tests/nexa-gravador-core.test.cjs tests/nexa-gravador-ui.test.cjs`.

### Porta de transporte (injetada por aparelho)

O adaptador recebe um objeto `transporte` com seis propriedades. O falso de teste utiliza uma única autoridade Core e duas portas de mensagens em RAM. Esta fronteira é interna ao protótipo e não representa uma implementação de autorização distribuída.

| Propriedade | Contrato |
|---|---|
| `sessoes` | Facade síncrona da autoridade no formato de `core.criarSessoes()`. O adaptador usa `consultar(contexto)`, `registrarConsentimento`, `iniciar`, `pausar`, `encerrar`, `trocarAtendimento`, `validarFrase` e `reservarPapel`. `consultar` acrescenta `nome` (nome de exibição confiável, sem identificador clínico). |
| `criar({conta, atendimento})` | Promise de `{contexto, codigo}` para o computador. O contexto é opaco e vinculado à sessão/conta/atendimento. |
| `parear({codigo, gravador, nome})` | Promise do contexto vinculado ao gravador. O código curto é resolvido e consumido pela autoridade, que aplica validade, exclusividade e isolamento de conta. |
| `assinar(contexto, receber)` | Inscreve o papel nas mensagens autenticadas do outro aparelho; retorna função de cancelamento. Entregas assíncronas, inclusive depois de reenvio, podem chegar fora de ordem. |
| `enviar(contexto, mensagem)` | Enfileira mensagem para o outro papel, sem entrega reentrante, armazenamento durável ou log. Quedas/perdas transitórias podem descartar mensagens; recuperação por protocolo. |
| `bater(contexto)` | Atualiza a autoridade somente após confirmação de comunicação entre os dois aparelhos. Sem confirmação, mantém o último batimento. A atualização síncrona da fachada pode refletir uma confirmação assíncrona já obtida pelo transporte. |

O código de seis dígitos do falso é sequencial e serve exclusivamente ao teste. O Core mantém o segredo aleatório de 128 bits. O código curto de produção exige resolução autenticada, limitação de tentativas e associação à verificação independente da chave; o curto, sozinho, é insuficiente. Não há implementação de rede ou transporte de produção nesta rodada.

Mensagens no limite da porta, vinculadas ao contexto autenticado pela implementação:

- Celular → computador: `{tipo: 'frase', frase: envelopeV1}`, `{tipo: 'ultima', seq, final, interrompida}` (o último campo sinaliza interrupção de captura, inclusive com a fila confirmada).
- Computador → celular: `{tipo: 'reenviar', faltam: [{de, ate}]}`, `{tipo: 'encerrar'}`, `{tipo: 'final-confirmado', seq}`. A confirmação final só é enviada quando todas as frases até esse seq foram entregues ao consumidor e a captura está pausada ou nunca foi iniciada.

A interface é de objetos já autenticados e decifrados no dispositivo. Para uma implementação real, usar as chaves e cifras do Core antes da transmissão, autenticar também os controles e implementar a autoridade por RPC, com confirmação do servidor e cache local validado (ou adaptação das transições síncronas para assíncronas). Contexto recebido por payload não é fonte de autorização. O falso usa envelopes em claro somente em memória e com dados inventados. Não usar esta porta falsa em produção.

### Porta de captura e consumo

`NexaGravadorUI.montar(elemento, opcoes)` cria a tela, inicia o tick e retorna `{adaptador, destruir}`. No computador as opções são `papel: 'computador', transporte, conta, atendimento, aoFrase`; no celular, `papel: 'celular', transporte, gravador, nome, captura`. As duas opções aceitam `agora` e `crypto` injetáveis. `criarAdaptador(opcoes)` oferece a mesma lógica sem DOM, com `tick()` explícito e `observar(callback)` para estado sem conteúdo clínico.

- `captura.iniciar(emitir)` inicia o produtor, com callback `emitir(texto, em?)` exclusivamente para frases concluídas da captura atual. A operação pode retornar Promise. A UI só permite iniciar após consentimento afirmativo; a referência local de consentimento é provisória.
- `captura.pausar()` deve parar a entrada de áudio e esvaziar resultados em processamento antes de resolver. O adaptador aceita esses resultados enquanto termina a pausa. `captura.interromper()` deve cancelar imediatamente a captura, inclusive início/pausa concorrente (resolvendo ou rejeitando suas Promises), sem aguardar transcrição; o adaptador invalida o callback anterior. Não há microfone ou transcritor real nesta rodada.
- `aoFrase(envelope)` recebe a frase no computador. Deve ser síncrono, livre de persistência/log nesta fatia, atômico ou idempotente por `id` se puder falhar após produzir efeito. Seu retorno bem-sucedido é a confirmação de consumo; lançar erro deixa a frase pendente para nova tentativa. Não anexar esta função ao Radar ainda.
- O controlador do atendimento deve chamar `adaptador.trocarAtendimento(novoToken)` imediatamente antes de mudar o vínculo clínico. Para encerramento normal, chamar `adaptador.encerrar()` e observar `estado === 'encerrado' && filaConfirmada === true` antes de desmontar ou processar a consulta. `interrupcaoCaptura` sinaliza que resultados em processamento podem ter sido perdidos mesmo com a fila confirmada. A Promise de `encerrar` só representa o pedido/pausa, não a confirmação remota. `destruir()` é desmontagem forçada: cancela tick e assinatura, solta buffers e encerra a sessão; não garante entrega.
- Transcrição fica em RAM apenas dentro dos buffers de sessão e do consumidor de teste. A UI não apresenta o texto, não chama armazenamento nem console, e não possui integração com o aplicativo clínico.

## Falta antes de qualquer ativação

- Captura/transcrição real do celular, tela exclusiva/rota e integração no computador, Wake Lock, autenticação de conta/dispositivo, associação do atendimento opaco e consentimento assistencial auditável. Implementar QR, a verificação independente das impressões das chaves e a proteção contra tentativa de códigos curtos.
- Supabase: RPC de criação, consumo, encerramento, consentimento e expiração; limpeza de sessões vencidas antes de criar outra; validação das políticas/canal privado, revogação de canais já abertos e autenticação dos controles. A RLS por conta ajuda a isolar usuários; a identidade dos dois dispositivos exige o protocolo de pareamento. O SQL continua sem aplicação.
- Reconciliar batimento confirmado, transições autorizadas e filas do adaptador em dois processos/dispositivos reais, incluindo quedas assimétricas e suspensões. A reconexão é somente enquanto buffers e chaves vivem. Queda do processo, recarga, perda de energia ou falha de drenagem exigem recuperação autorizada e decisão de interrupção incompleta. A troca de atendimento bloqueia entregas tardias; recuperar material pendente vinculado ao atendimento original é uma lacuna. Não há garantia de recuperação durável nesta base.
- Transferência e processamento final de áudio, testes locais em navegador, testes em dois aparelhos iOS/Android e avaliação de latência e custo. Sem validação visual executada nesta rodada.

## NEXA Core e decisões do proprietário

O transcritor móvel atual ou o futuro NEXA Core produz o mesmo envelope v1 de frases concluídas. O receptor desconhece o motor; só entrega a sequência autêntica e íntegra. A integração deverá registrar a origem do reconhecimento separadamente no contrato Data/Audit existente, sem confundir reconhecimento com validação médica.

- **Data e Audit — lacuna de integração.** Fazer a ligação com `core/schemas/radar-record.mjs` e `nexa-radar-capture-v524.js`, seguindo o contrato de registros versionados e append-only. Consentimento real e proveniência devem ser registrados nos contratos existentes. A base guarda referência local opaca de consentimento e o SQL só metadados de sessão. As telas não introduzem registro clínico novo nem alteram o envelope v1; nenhuma frase entrou no Radar. A proveniência do dispositivo, a origem do reconhecimento e o consentimento real ainda devem ser vinculados à captura append-only.
- **Preservação e recuperação — cobertura em memória, lacuna durável.** A entrega final confirmada e a retentativa estão cobertas em RAM; captura interrompida e troca de atendimento podem perder resultados pendentes. Usar a infraestrutura de recuperação existente, com autorização explícita para texto e pseudonimização dos identificadores. Decidir limites, retenção e comportamento ao interromper a sessão.
- **Exportação e evolução Core — lacuna de integração.** Reusar `core/export/*` e o centro de exportação, com rechecagem de direitos e separação A/B/C/D; exportação real, avaliação e treino seguem desabilitados. O contrato de envelope independe do motor de transcrição.

Decisões do proprietário: confirmar QR/código e verificação de chave, prazo máximo de sessão, consentimento e política de retenção/recuperação; autorizar a revisão e eventual aplicação do SQL e, em outra rodada, a integração/ativação. Nada foi ativado nesta rodada.
