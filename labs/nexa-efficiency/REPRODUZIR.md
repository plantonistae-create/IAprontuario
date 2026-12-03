# Central de Custos · laboratório NEXA Efficiency 2.0

A Central fica em **Painel Auditor → Custos e Consumo** para administradores ativos. O modal **Uso OpenAI** consta no checkout de referência como cliente de um endpoint administrativo. A definição desse endpoint não está versionada nessa base. A implantação e o acesso ao endpoint legado ficaram fora deste laboratório. A Central reutiliza o controle de capacidades e o helper de telemetria, além do repertório de modelagem e conciliação da S10.1.

## Entradas e limites

- O servidor obtém a identidade com `auth.getUser()`. O payload de metering aceita somente os campos financeiros listados pelo RPC. O ID financeiro de consulta é um pseudônimo derivado no servidor de escopo autorizado. Uma rota sem vínculo comprovado produz consumo registrado sem consulta atribuída.
- O catálogo registra custo inteiro em nanoUSD e versão por evento. Alterações futuras do catálogo não recomputam histórico. Sem métricas adequadas ou preço verificável, o custo permanece vazio. WebRTC direto, tentativas cuja finalidade o servidor não conhece e histórico anterior têm cobertura declaradamente parcial.
- A custódia financeira pode importar evidência verificada do provedor em um lote separado. Faturas agregadas entram em `billing_windows` e ficam sem atribuição. Apenas um recibo itemizado vinculado ao evento entra em `event_settlements`. As importações ficam fora das permissões do navegador e do gravador. O laboratório valida ambos os casos, inclusive períodos sobrepostos.
- A cotação é opcional. A tabela admite a PTAX venda em USD do Banco Central com a data e hash da evidência. BRL é somente conversão estimada usando a cotação mostrada. O painel fica sem BRL quando não houver cotação verificada no envelope. O laboratório não configura uma taxa operacional. [Fonte PTAX](https://dadosabertos.bcb.gov.br/dataset/dolar-americano-usd-todos-os-boletins-diarios)
- Alterações do orçamento usam revisão otimista e preservam histórico. O orçamento inicial é US$ 10 por semana, o mensal é opcional e os alertas são informativos. Projeções refletem somente eventos com custo conhecido no recorte coberto. Os percentuais não acionam lógica assistencial.
- O endpoint aceita inclusive o dia final em America/Campo_Grande e devolve até 366 dias e 10 mil eventos sem truncamento silencioso. Se o limite for excedido, reduza o recorte. A exportação usa exatamente os filtros da visualização. JSON e CSV mantêm a separação entre estimado, conciliado itemizado e conta do provedor. As saídas são financeiras e a estrutura do relatório permite futura renderização PDF.

## PostgreSQL 16 isolado

O harness cria um cluster sintético em um diretório privado e o remove após o teste. O socket é privado e o bind TCP está desabilitado. Requer PostgreSQL 16, Node e Seatbelt do macOS. Use `NEXA_PG_BIN` se o executável estiver fora do Homebrew.

```sh
policy='(version 1)(allow default)(deny network*)(allow network-inbound network-outbound network-bind (local unix-socket))'
/usr/bin/sandbox-exec -p "$policy" /usr/bin/env \
  NEXA_PG_BIN="${NEXA_PG_BIN:-/opt/homebrew/opt/postgresql@16/bin}" \
  "$(command -v node)" --test labs/nexa-efficiency/postgres.test.mjs
```

O teste usa o handler HTTP do candidato com autenticação sintética ligada a papéis reais do PostgreSQL. O diretório `supabase/proposals/EFFICIENCY20/` inclui a proposta versionada, a inspeção de ACL/RLS e a reversão que revoga acesso e preserva histórico. A execução Deno e a integração de rede da Edge Function exigem nova ação em ambiente autorizado. A proposta não aplica migração automaticamente.

## Interface

Com Playwright e navegadores já instalados, execute:

```sh
NEXA_PLAYWRIGHT=/caminho/node_modules/playwright \
  node labs/nexa-efficiency/browser.mjs /diretorio/privado/novo
node --test tests/nexa-efficiency-report.test.mjs tests/nexa-efficiency-panel.test.mjs tests/nexa-efficiency-collector.test.mjs
node scripts/validate.cjs --build
```

A matriz abre o Auditor das fontes do checkout, substitui a conexão pela fixture local e intercepta o transporte dos navegadores. Os médicos e todos os valores nas prévias são exemplos fictícios. Desktop e mobile simulado cobrem tema, filtros, extrato, orçamento, exportação e revogação da interface. Consulte a nota do coletor para tarifas confirmadas e limites de mensuração. A infraestrutura de faturamento, a configuração de coleta e os fluxos clínicos existentes permanecem dependências de uma futura revisão aprovada.

## Efficiency 2.1

As respostas do provedor para transcrição Realtime podem trazer uso por duração ou tokens, conforme o modelo. No trajeto WebRTC atual, esses eventos chegam ao navegador, enquanto a Edge abre a negociação SDP. Sem um canal autenticado do provedor associado à sessão e ao vínculo do servidor, uma declaração do navegador não pode alimentar a contabilidade individual. A mídia direta fica em `UNVERIFIED_CLIENT_ONLY`. Transcrição final e chunks observados no servidor mantêm a contabilização existente. [Eventos e custos Realtime](https://developers.openai.com/api/docs/guides/voice-latency-cost?voice-api=realtime)

O adaptador administrativo de reconciliação prepara recibos da Costs API oficiais por projeto e dia UTC. Ele nunca atribui esse total a médico ou consulta, e seu envelope explicita que não está pronto para importar. Um dia UTC não é um dia em America/Campo_Grande. A conversão desses períodos exige evidência compatível e revisão da custódia, em separado da escrituração do laboratório. Nesta etapa, apenas respostas sintéticas e transporte injetado entram nos testes. [Costs API](https://developers.openai.com/api/reference/resources/organization/subresources/costs/)

O CI da PR verifica a função administrativa com `deno check` e os recibos com `deno test`. O laboratório PostgreSQL continua aplicando a proposta exclusivamente em socket privado.
