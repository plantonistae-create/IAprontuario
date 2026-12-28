# Gravador remoto — base desligada

Arquitetura A. No futuro, o celular grava e transcreve; o computador recebe somente frases concluídas e alimenta o Radar do atendimento vinculado.

## Pronto nesta rodada

- `nexa-gravador-core.js` (UMD) sem DOM, rede ou persistência. Código de 128 bits aleatórios (hex, adequado a QR), hash SHA-256 em memória, validade de cinco minutos, consumo único e uma sessão ativa por conta no registro local. Consentimento afirmativo registrado por referência é obrigatório para iniciar. A troca de atendimento encerra a sessão; revogação é definitiva. Com 20 s sem batimento a gravação pausa, e o mesmo aparelho pode reconectar e retomar explicitamente. Expiração total provisória de 12 horas.
- Emissor e receptor preservam o versionamento pelo campo `versao` em `{versao, sessao, seq, id, texto, em}` (v1, sequência desde 1, `em` em milissegundos Unix). Buffer em memória, deduplicação por sequência e ID, entrega contígua e pedido por intervalos de sequências faltantes. O anúncio da última sequência também sinaliza perda da cauda. O emissor conserva todas as frases da sessão para reenvio; `confirmadasDesde` permite recuperar a sequência contígua caso o consumo local falhe. Um emissor/receptor por sessão; reconectar reutiliza os mesmos objetos.
- WebCrypto ECDH P-256 efêmero + HKDF-SHA-256 vinculado à sessão + AES-256-GCM. Chaves privadas e AES não exportáveis; IV de 96 bits com prefixo e contador reservado antes de cifrar, único por chave inclusive no reenvio. `estabelecer` exige impressão SHA-256 da chave pública remota verificada por via independente. Frases cifradas autenticam versão, sessão e sequência; o receptor recebe o envelope após decifrá-lo.
- SQL aguardando revisão, sem aplicação; testes locais com `/tmp/nbin/node --test tests/nexa-gravador-core.test.cjs`.

## Falta antes de qualquer ativação

- UI e captura/transcrição no celular, integração no computador, vínculo do atendimento opaco e autenticação confiável de conta/dispositivo. O adaptador deve chamar `trocarAtendimento` imediatamente, interromper captura na queda, tratar resultados ainda em processamento e verificar os estados em cada operação. Relógio/timer e chamadas de batimento são responsabilidade do adaptador. Pareamento real exige verificação independente das impressões (ex.: QR), controle de tentativas e consumo transacional no servidor.
- Supabase: RPC de criação, consumo, encerramento, consentimento e expiração; limpeza de sessões vencidas antes de criar outra; validação das políticas/canal privado, revogação de canais já abertos e autenticação dos controles (batimento, anúncio da última sequência e pedido de reenvio). A RLS por conta ajuda a isolar usuários; a identidade dos dois dispositivos exige o protocolo de pareamento. Nunca confiar em contexto vindo somente do payload.
- Reconexão garantida enquanto os buffers e chaves estão vivos. Queda do processo, recarga ou perda de energia exige recuperação autorizada; antes de finalizar normalmente, confirmar o último `seq` e todas as lacunas, sinalizando explicitamente qualquer interrupção sem confirmação. Uma troca de atendimento bloqueia imediatamente as entregas tardias; material pendente precisa de tratamento vinculado ao atendimento original. Não há garantia de recuperação durável nesta base.

## NEXA Core e decisões do proprietário

O transcritor móvel atual ou o futuro NEXA Core produz o mesmo envelope v1 de frases concluídas. O receptor desconhece o motor; só entrega a sequência autêntica e íntegra. A integração deverá registrar a origem do reconhecimento separadamente no contrato Data/Audit existente, sem confundir reconhecimento com validação médica.

- **Data e Audit — lacuna de integração.** Fazer a ligação com `core/schemas/radar-record.mjs` e `nexa-radar-capture-v524.js`, seguindo o contrato de registros versionados e append-only. Consentimento real e proveniência devem ser registrados nos contratos existentes. A base só guarda referência opaca de consentimento e o SQL só metadados de sessão.
- **Preservação e recuperação — cobertura em memória, lacuna durável.** Usar a infraestrutura de recuperação existente, com autorização explícita para texto e pseudonimização dos identificadores. Decidir limites, retenção e comportamento ao interromper a sessão.
- **Exportação e evolução Core — lacuna de integração.** Reusar `core/export/*` e o centro de exportação, com rechecagem de direitos e separação A/B/C/D; exportação real, avaliação e treino seguem desabilitados. O contrato de envelope independe do motor de transcrição.

Decisões do proprietário: confirmar QR/código e verificação de chave, prazo máximo de sessão, consentimento e política de retenção/recuperação; autorizar a revisão e eventual aplicação do SQL e, em outra rodada, a integração/ativação. Nada foi ativado nesta rodada.
