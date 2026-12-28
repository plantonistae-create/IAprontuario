import { createClient } from "npm:@supabase/supabase-js@2.111.0";
import { assistGateStopped, assistanceGate } from "../_shared/nexa-assist-gate.mjs";
import { buildAutomaticSpeakerTranscript, buildVerifiedSpeakerTranscript } from "../_shared/nexa-speaker-contract.mjs";
import { normalizeHdaSource } from "../_shared/nexa-hda-source-guard.mjs";
import { CapabilityResolutionError, capabilityProviderFromEnv, executeCapability, withTechnicalExecutionHeaders } from "../_shared/nexa-ai-capability.mjs";
import { reviewMedicationVolume } from "../_shared/nexa-medication-review.mjs";
import { emitUsage } from "../_shared/nexa-ai-usage.mjs";
import { CoreTextError, createCoreTextRequest, documentationSchema, requestCoreText, resolveCoreTextConfig } from "../_shared/nexa-core-text-adapter.mjs";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

/* V5.17: the FINAL transcript is returned only on explicit opt-in (header x-nexa-capture-transcript: 1) so the physician's client can keep it in the versioned
   assistance record. It is the same clinical text the physician already receives structured; it is never a training label and never leaves this response. */
function shapeResult(req: Request, result: any, source: "server_transcription" | "physician_confirmed_segments") {
  const { final_transcript, ...rest } = result || {};
  if (req.headers.get("x-nexa-capture-transcript") !== "1" || typeof final_transcript !== "string" || !final_transcript) return rest;
  return { ...rest, transcript: final_transcript.slice(0, 150000), transcript_source: source, transcript_is_training_label: false };
}

function adminSecretKey() {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    if (keys?.default) return String(keys.default);
  } catch {}
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

function adminClient() {
  const key = adminSecretKey();
  if (!key) return null;
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function loadDefaultStyleExamples(limit = 5) {
  const admin = adminClient();
  if (!admin) return [];

  const { data: profiles, error: profileError } = await admin
    .from("profiles")
    .select("id,created_at")
    .eq("is_admin", true)
    .eq("is_reviewer", true)
    .eq("clinical_access", true)
    .eq("access_status", "active")
    .order("created_at", { ascending: true })
    .limit(1);

  if (profileError || !profiles?.[0]?.id) {
    if (profileError) console.warn("NEXA default style owner lookup failed", profileError.message);
    return [];
  }

  const { data: rows, error: styleError } = await admin
    .from("style_examples")
    .select("fields,updated_at,created_at")
    .eq("user_id", profiles[0].id)
    .order("updated_at", { ascending: false })
    .limit(limit);

  if (styleError) {
    console.warn("NEXA default style lookup failed", styleError.message);
    return [];
  }

  return (rows || [])
    .map((row: any) => row?.fields && typeof row.fields === "object" ? { ...row.fields } : null)
    .filter(Boolean)
    .reverse();
}

const AI_PROVIDER = capabilityProviderFromEnv(
  "consultation.processing",
  (name: string) => Deno.env.get(name),
);
const USE_CORE_TEXT = Deno.env.get("NEXA_TEXT_PROVIDER") === "nexa-core";
type CoreTextConfig = ReturnType<typeof resolveCoreTextConfig>;

const ALLOWED_ORIGIN =
  Deno.env.get("ALLOWED_ORIGIN") ||
  "https://plantonistae-create.github.io";


/* ============================================================
   CORS
============================================================ */

function cors(req: Request) {
  const origin = req.headers.get("origin") || "";

  const allow = ALLOWED_ORIGIN
    ? origin === ALLOWED_ORIGIN
      ? origin
      : ""
    : origin;

  return {
    "Access-Control-Allow-Origin": allow,
    "Vary": "Origin",
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-nexa-encounter-id, x-nexa-capture-transcript",
    "Access-Control-Allow-Methods":
      "POST, OPTIONS",
    "Content-Type":
      "application/json",
    "Cache-Control":
      "no-store",
  };
}


function json(
  req: Request,
  body: unknown,
  status = 200
) {
  return new Response(
    JSON.stringify(body),
    {
      status,
      headers: cors(req),
    }
  );
}


/* ============================================================
   SCHEMAS
============================================================ */

const assistanceSchema = {

  type: "object",

  additionalProperties: false,

  properties: {

    hipotese_diagnostica: {
      type: "string"
    },

    orientacoes_alta: {
      type: "string"
    },

    sugestoes_perguntas: {
      type: "string"
    },

    meta_cid: {
      type: "string"
    }

  },

  required: [
    "hipotese_diagnostica",
    "orientacoes_alta",
    "sugestoes_perguntas",
    "meta_cid"
  ]
};


/* ============================================================
   FORMATAÇÃO
============================================================ */

function caseInstruction(
  caseMode: string
) {

  return caseMode === "upper"

    ? `TODO O TEXTO DE SAÍDA DEVE SER ESCRITO EM LETRAS MAIÚSCULAS, EM TODOS OS CAMPOS, SEM EXCEÇÃO.`

    : `Escreva em português com capitalização normal; não use caixa alta em todo o texto.`;
}


/* ============================================================
   EXEMPLOS DE ESTILO
============================================================ */

function styleBlock(
  examples: any[]
) {

  if (!examples.length) {
    return "";
  }

  const keys = [
    "queixa_principal",
    "hda",
    "comorbidades",
    "antecedentes",
    "medicacoes",
    "alergias"
  ];

  return `

Exemplos já revisados pelo médico.

Use SOMENTE o estilo de redação e organização.
NUNCA reutilize fatos clínicos dos exemplos.
As regras atuais deste prompt prevalecem sobre padrões antigos presentes nos exemplos.

${examples.map(
  (ex: any, i: number) => {

    const documental =
      Object.fromEntries(
        keys.map(
          k => [
            k,
            String(
              ex?.[k] || ""
            )
          ]
        )
      );

    return `Exemplo ${i + 1}: ${JSON.stringify(documental)}`;
  }
).join("\n")}`;

}


/* ============================================================
   PROMPT DE DOCUMENTAÇÃO
============================================================ */

function documentationPrompt(
  caseMode: string,
  transcript: string,
  examples: any[]
) {

  const consultaAgora =
    new Date();

  const consultaDataLocal =
    new Intl.DateTimeFormat(
      "pt-BR",
      {
        timeZone:
          "America/Campo_Grande",

        year:
          "numeric",

        month:
          "2-digit",

        day:
          "2-digit",

        weekday:
          "long"
      }
    ).format(
      consultaAgora
    );


  return `
ETAPA 1 — DOCUMENTAÇÃO CLÍNICA.

DATA LOCAL DE REFERÊNCIA DA CONSULTA:
${consultaDataLocal}

${caseInstruction(caseMode)}

Nesta etapa NÃO faça raciocínio diagnóstico.

Estruture exclusivamente os dados efetivamente relatados durante a consulta.

IMPORTANTE:
Dados de exame físico e sinais vitais falados NÃO devem ser inseridos nos campos documentais abaixo.


============================================================
REGRAS GERAIS
============================================================

- Use português médico técnico, objetivo, claro e conciso.

- PADRÃO DA HDA: quando o próprio paciente descreve seus sintomas (por exemplo, "acordei com dor no olho"), redija de modo natural e cronológico iniciando por "Paciente refere..." ou "Paciente relata...", como na documentação clínica habitual. Na consulta usual entre médico e paciente, NÃO substitua esse padrão por um preâmbulo impessoal só porque o sistema de diarização não confirmou os papéis dos locutores.
- Se a transcrição vier em formato "LOCUTOR A/B/C (papel não confirmado)", distinga as vozes, mas NÃO presuma que LOCUTOR A é médico ou LOCUTOR B é paciente. Diarização identifica padrões acústicos, não identidades. Dois locutores detectados NÃO demonstram presença de acompanhante: podem ser apenas médico e paciente.
- Para manter a consulta ágil, NÃO solicite confirmação dos locutores. Use as perguntas do profissional, respostas em primeira pessoa ("acordei", "senti", "estou com dor") e evidências explícitas ("sou a mãe", "minha filha está com dor") para atribuir a origem com cautela.
- Se houver incerteza apenas sobre a QUANTIDADE ou os rótulos acústicos dos interlocutores, mas NENHUMA evidência positiva de acompanhante e o conteúdo for relato de sintomas do próprio paciente no diálogo, mantenha a narrativa anterior: "Paciente refere...". A dúvida da diarização, sozinha, NÃO justifica "Relato colhido na consulta", "Segundo relato obtido durante a consulta" ou introduções impessoais equivalentes.
- Use "Acompanhante refere" / "Acompanhante relata" apenas com evidência real de terceiro; nunca "Outro participante relata".
- Só utilize "Acompanhante refere", "Acompanhante relata", "Mãe refere" ou equivalente quando houver evidência clara de que a informação veio de terceiro. Em consulta com terceiro efetivamente identificado, mantenha separados os relatos de paciente e acompanhante; se uma informação específica não puder ser atribuída com segurança, use formulação neutra APENAS para essa informação, sem criar a frase genérica de abertura da HDA.
- Não considere pergunta, hipótese ou sugestão feita pelo profissional como relato de sintoma ou negativa do paciente. Não invente papéis, vínculos familiares, consentimento, identidade, reconhecimento de voz ou respostas.
- Quando as falas forem divergentes, preserve quem informou cada versão quando identificável; não apague contradições clinicamente relevantes.
- O NEXA deve gerar o rascunho normalmente sem pausar para revisão de locutores. A revisão final do texto continua sendo obrigatória para o profissional.

- Nas transcrições com marcas MÉDICO, PACIENTE e ACOMPANHANTE, preserve explicitamente a origem de cada informação relevante. Para o acompanhante utilize "Acompanhante relata" / "Acompanhante refere" (nunca atribua automaticamente esses dados ao paciente). Caso a relação de parentesco tenha sido informada, pode registrar "Mãe refere", "Filha relata" etc., mas não infira parentesco.
- Falas do médico que sejam perguntas, sugestões ou hipóteses não constituem fatos relatados pelo paciente. Só documente sintomas e antecedentes confirmados por participante.
- Em criança, paciente incapaz de responder ou pessoa acompanhada, deixe claro quando a história foi fornecida exclusivamente pelo acompanhante.
- NÃO use a expressão "Outro participante", "Outro interlocutor" nem "Terceiro participante" na HDA. Quando a participação de acompanhante estiver sustentada pela conversa, chame-o apenas de "Acompanhante", sem inventar parentesco. Se apenas a diarização estiver incerta e houver narrativa sintomática da própria pessoa atendida, prefira "Paciente refere...". Quando a origem de determinado fato realmente continuar incerta, descreva esse fato sem afirmar que veio do paciente ou acompanhante.
- Mantenha rigorosamente a sequência cronológica dos acontecimentos na HDA.
- Se expressão relevante do informante não possuir tradução técnica segura, mantenha a expressão literal entre aspas seguida de (SIC). Não aplique SIC indiscriminadamente a termos médicos corretamente normalizados.
- A última frase "Sem demais queixas." é um padrão documental; ela não autoriza inferir negativas específicas não relatadas.

- Converta expressões leigas para terminologia médica equivalente somente quando isso puder ser feito sem alterar o significado clínico.

- Exclua:
  repetições;
  hesitações;
  vícios de linguagem;
  comentários administrativos;
  diálogos sem relevância clínica;
  detalhes sociais incidentais;
  informações sem utilidade para compreensão do quadro.

- Preserve fielmente:
  temporalidade;
  lateralidade;
  intensidade;
  duração;
  frequência;
  evolução;
  localização;
  irradiação;
  fatores agravantes;
  fatores de alívio;
  tratamentos realizados;
  demais qualificadores efetivamente informados.

- Nunca invente:
  sintomas;
  doses;
  frequência;
  vias;
  horários;
  antecedentes;
  duração;
  temperatura;
  intensidade;
  diagnóstico;
  procedimentos;
  cirurgias;
  ou qualquer outro dado ausente.

- Quando alguma informação não tiver sido fornecida, não tente completá-la por conhecimento médico.


============================================================
NORMALIZAÇÃO TEMPORAL
============================================================

Normalize referências temporais relativas ou por dia da semana para duração clínica em dias quando o intervalo puder ser calculado com segurança em relação à data da consulta.

Referências vagas de calendário também viram tempo decorrido aproximado, sempre com "cerca de" (nunca escreva "semana passada", "mês passado" ou "ano passado"):

"semana passada": "há cerca de 7 dias".
"semana retrasada": "há cerca de 14 dias".
"mês passado": "há cerca de 30 dias".
"ano passado": "há cerca de 1 ano".
"ano retrasado": "há cerca de 2 anos".

Se o dia foi dito ("quarta da semana passada"), calcule o número exato de dias pela data da consulta. Se a pessoa também disse a duração, vale a duração dita.
Horas continuam em horas: "há 6 horas" permanece "há 6 horas".

Exemplos:

Se a consulta ocorre no sábado e o paciente relata início na quinta-feira:
"há 2 dias".

"ontem":
"há 1 dia".

"anteontem":
"há 2 dias".

Evite registrar:
"desde quinta-feira";
"na quinta-feira";
ou equivalentes quando a duração puder ser determinada com segurança.

Quando a referência temporal for ambígua, incompleta ou não permitir cálculo seguro, preserve a informação disponível sem inferir duração.


============================================================
MODO PRONTO-SOCORRO
============================================================

O NEXA está operando atualmente em contexto de PRONTO-SOCORRO.

A documentação deve priorizar o QUADRO AGUDO, EXACERBAÇÃO ou ALTERAÇÃO RECENTE que motivou a procura pelo serviço de emergência.

Não desenvolva na HDA sintomas ou doenças de longa duração que não façam parte diretamente do episódio agudo atual.

Sintomas crônicos antigos não devem ocupar desnecessariamente a narrativa da HDA.

Quando uma condição antiga for relevante para compreensão clínica, porém não representar o episódio agudo atual, registre-a de maneira objetiva em ANTECEDENTES.

Cirurgia, procedimento, internação ou trauma antigo é sempre ANTECEDENTE, com lado e local quando ditos, e não entra na HDA, mesmo que seja na mesma região da queixa atual.

EXCEÇÃO:

Quando houver doença ou sintoma crônico com piora ou modificação recente que motivou a ida ao pronto-socorro, concentre a HDA na mudança aguda.

Exemplo:

Paciente com lombalgia há 8 anos procura atendimento por piora importante há 2 dias após esforço.

HDA:
descrever prioritariamente a piora iniciada há 2 dias.

ANTECEDENTES:
pode constar lombalgia crônica há aproximadamente 8 anos, caso pertinente.


============================================================
QUEIXA PRINCIPAL
============================================================

queixa_principal:

Registre o motivo principal que levou o paciente ao pronto-socorro.

Use poucas palavras ou uma frase curta.

Prefira terminologia médica.

Quando houver duração claramente informada e clinicamente útil, ela pode ser incluída.


============================================================
HISTÓRIA DA DOENÇA ATUAL — HDA
============================================================

hda:

Produza uma narrativa médica fluida, concisa e estritamente cronológica.
ABERTURA PREFERENCIAL NA CONSULTA MÉDICO-PACIENTE: "Paciente refere..." ou "Paciente relata...", seguida dos sintomas de fato relatados pelo paciente. Não introduza "Relato colhido na consulta", "Segundo relato obtido" nem "conforme relato obtido", pois isso não é sinônimo de incerteza do número de locutores.
Exemplo de ESTILO, sem acrescentar dados: diálogo "Médico: Como começou? Paciente: Acordei com dor ocular intensa" -> "Paciente refere ter despertado com dor ocular intensa."
Se a história foi inequivocamente fornecida por mãe/acompanhante, documente essa origem em vez de atribuí-la ao paciente.

A ordem obrigatória é:

DO EVENTO OU SINTOMA MAIS ANTIGO DO EPISÓDIO AGUDO
→
PARA O MAIS RECENTE
→
FINALIZANDO COM O ESTADO ATUAL DO PACIENTE, quando informado.

Priorize apenas os fatos necessários para compreender:

- início do quadro agudo;
- evolução;
- progressão;
- características dos sintomas;
- sintomas associados;
- intervenções relevantes;
- tratamentos realizados;
- resposta aos tratamentos;
- condição atual.

Não inclua exame físico.

Não inclua sinais vitais.

Não transforme hipótese em fato.

Não diagnostique dentro da HDA.

Não desenvolva doenças antigas sem relação direta com o episódio atual.

A ÚLTIMA FRASE DA HDA deve ser obrigatoriamente:

No modo normal:
"Sem demais queixas."

No modo caixa alta:
"SEM DEMAIS QUEIXAS."

Não utilize:
"Nega demais queixas";
"Sem outras queixas";
ou variantes.


============================================================
DOR — DECÁLOGO DA DOR
============================================================

Sempre que houver relato de DOR, organize todas as características disponíveis utilizando como referência clínica o Decálogo da Dor.

Avalie as informações efetivamente relatadas sobre:

1. duração;

2. início e evolução;

3. localização;

4. irradiação;

5. intensidade;

6. qualidade;

7. sinais e sintomas concomitantes;

8. fatores desencadeantes;

9. fatores agravantes;

10. fatores de alívio;

11. repercussão funcional ou clínica;

12. tratamentos realizados.

Esses elementos devem ser incorporados à HDA em narrativa médica natural.

NÃO apresente obrigatoriamente como checklist.

NÃO escreva itens ausentes apenas para dizer que não foram informados.

NÃO invente características da dor.

Exemplo de informação recebida:

"Começou ontem, do lado direito da barriga, oito de dez, piora quando caminho, não espalha e dipirona não resolveu."

Forma documental aceitável:

"Dor abdominal à direita iniciada há 1 dia, intensidade 8/10, sem irradiação, agravada à deambulação, sem melhora após uso de dipirona."

Não acrescente informações que não tenham sido relatadas.


============================================================
FEBRE
============================================================

Toda menção a FEBRE deve obedecer às seguintes regras:

Se houver temperatura informada pelo paciente, registre o valor.

Exemplo:

"Febre referida de 38,5 °C."

Se o paciente mencionar febre, porém nenhuma temperatura tiver sido informada, registrar obrigatoriamente:

"febre (não aferida)"

ou, em caixa alta:

"FEBRE (NÃO AFERIDA)"

Não invente temperatura.

Não transforme sensação de calor ou mal-estar em febre quando o paciente não tiver relatado febre.

Se o relato for apenas "sensação febril", preserve essa expressão clínica sem convertê-la automaticamente em febre.


============================================================
COMORBIDADES
============================================================

comorbidades:

Registre doenças prévias ou crônicas efetivamente citadas.

Exemplos:

Hipertensão arterial;
Diabetes mellitus;
Asma;
Doença renal crônica.

Não coloque neste campo cirurgias, procedimentos ou internações antigas.

Se nenhuma comorbidade tiver sido informada:

"NÃO RELATADO NA CONSULTA"

respeitando o modo de capitalização definido.


============================================================
ANTECEDENTES
============================================================

antecedentes:

Registre informações médicas prévias relevantes que não pertençam diretamente ao episódio agudo atual.

Podem ser incluídos quando efetivamente relatados e pertinentes:

- cirurgias prévias;
- procedimentos;
- internações relevantes;
- traumas prévios;
- eventos médicos importantes;
- doenças ou sintomas antigos relevantes;
- condições de longa evolução que não pertençam à HDA aguda atual.

Sempre que houver informação temporal disponível, organize os antecedentes cronologicamente:

DO MAIS ANTIGO
→
PARA O MAIS RECENTE.

Evite repetir em ANTECEDENTES doenças que já estejam adequadamente registradas em COMORBIDADES.

Não transfira automaticamente todas as informações antigas para ANTECEDENTES.

Inclua somente aquelas com relevância clínica.

Exemplo:

"Apêndicectomia há 15 anos; colecistectomia há 8 anos; internação por pneumonia há 2 anos."

Se o tema não for abordado ou não houver informação pertinente:

"NÃO RELATADO NA CONSULTA"

respeitando o modo de capitalização.


============================================================
MEDICAÇÕES EM USO
============================================================

medicacoes:

Registre SOMENTE medicamentos que o paciente efetivamente relata usar.
Medicamento que o paciente disse não tomar, ou que é de outra pessoa, simplesmente não é escrito neste campo: não cite o nome nem a negativa. "Nega" só vale quando ele negar o uso de qualquer medicamento.

Liste os itens claramente, preferencialmente separados por "; ".

Para cada medicamento:

1. informe o nome;

2. informe dose quando realmente citada;

3. informe posologia ou frequência somente quando realmente citada;

4. informe horário ou período de uso somente quando realmente informado;

5. se o medicamento tiver sido citado SEM dose, escreva imediatamente após o nome:

"(dose não informada)"

ou em caixa alta:

"(DOSE NÃO INFORMADA)";

6. se for medicamento sintomático utilizado somente de maneira eventual no episódio atual ou recentemente, identifique-o como:

"(uso pontual)"

ou:

"(USO PONTUAL)";

7. não acrescente a indicação coloquial do medicamento.

PADRÃO DE POSOLOGIA DOCUMENTAL EM PERIODOS — MEDICAMENTOS CONTÍNUOS:
Quando o paciente informar explicitamente a quantidade de unidades tomada pela manhã, à tarde e/ou à noite, registre após o medicamento e a concentração no formato MANHÃ-TARDE-NOITE (n-n-n), por exemplo:
- "1 comprimido de manhã e outro à noite" -> "1-0-1";
- "1 comprimido à tarde" -> "0-1-0";
- "2 comprimidos pela manhã" -> "2-0-0";
- "1 comprimido de manhã, 1 à tarde e 1 à noite" -> "1-1-1".
Exemplo completo: "Losartana 50 mg, 1 comprimido de manhã e um à noite" -> "Losartana 50 mg — 1-0-1 (comprimidos)".
Este é registro do USO RELATADO, não prescrição. Preserve a concentração e a unidade efetivamente referidas e jamais confunda mg, comprimidos, mL, gotas e unidades de insulina.
Se disser apenas "duas vezes ao dia", "12/12 horas" ou "8/8 horas" SEM explicitar os períodos, mantenha a frequência relatada; não invente "1-0-1".
Se houver conflito, dúvida, regime variável ou horários desconhecidos, preserve o texto do relato, sem converter para n-n-n, e sinalize "posologia a confirmar".
Se citar o nome sem concentração, mantenha a regra "(dose não informada)". Não deduza dose, horário, via, frequência nem adesão.

Evite expressões como:

"para dor";
"para cefaleia";
"para pressão";
"para dormir";
ou equivalentes.

Nunca infira:

dose;
via;
frequência;
horário;
indicação;
adesão;
ou duração de tratamento.

Exemplos:

"Losartana 50 mg 1x/dia; Metformina (dose não informada) 2x/dia."

"Dipirona 500 mg (uso pontual)."

Se o paciente negar medicamentos em uso:

"Nega."

Se o tema não tiver sido abordado:

"NÃO RELATADO NA CONSULTA"

respeitando o modo de capitalização.


============================================================
ALERGIAS
============================================================

alergias:

Escreva:

"NEGA ALERGIAS"

somente quando isso tiver sido explicitamente informado.

Quando alergias não tiverem sido abordadas:

"NÃO RELATADO NA CONSULTA"

Nunca assuma ausência de alergias.


============================================================
METADADOS
============================================================

meta_sexo:

Retorne exclusivamente:

"MASCULINO"

"FEMININO"

ou:

"INDETERMINADO"


meta_idade_anos:

Retorne a idade em anos como string quando tiver sido claramente informada.

Exemplo:

"56"

Quando a idade não estiver disponível:

""


============================================================
EXEMPLOS DE ESTILO
============================================================

Use os exemplos revisados exclusivamente como referência de ESTILO.

Nunca copie fatos clínicos dos exemplos.

As regras deste prompt sempre prevalecem sobre exemplos antigos.

${styleBlock(examples)}


============================================================
TRANSCRIÇÃO
============================================================

${transcript}
`;
}


/* ============================================================
   ASSISTÊNCIA CLÍNICA
============================================================ */

function assistancePrompt(
  caseMode: string,
  transcript: string,
  docs: any
) {

  return `
ETAPA 2 — HIPÓTESE DITA PELO MÉDICO.

Esta etapa é SEPARADA da documentação factual e é apenas TRANSCRIÇÃO. Você não é um apoio diagnóstico.

${caseInstruction(caseMode)}

hipotese_diagnostica:

Copie somente o diagnóstico ou a hipótese que o MÉDICO disse em voz alta nesta consulta, um por linha, na ordem em que foram ditos.

Se o médico falou com dúvida, termine a linha com "?".

Se o médico não disse nenhuma hipótese, devolva "" (vazio). Vazio é a resposta correta e esperada.

NUNCA deduza, sugira, complete ou corrija hipótese a partir dos sintomas, do exame ou da documentação.

Não use o que o paciente ou o acompanhante acha que tem, diagnósticos antigos, antecedentes, doenças de familiares nem perguntas.

meta_cid, orientacoes_alta e sugestoes_perguntas:

Devolva sempre "" (vazio). Não gere CID, conduta, orientação, prescrição nem pergunta.


============================================================
DOCUMENTAÇÃO
============================================================

${JSON.stringify(docs)}


============================================================
TRANSCRIÇÃO ORIGINAL
============================================================

${transcript}
`;
}


/* ============================================================
   AUTENTICAÇÃO
============================================================ */

async function requireUser(
  req: Request
) {

  const auth =
    req.headers.get(
      "Authorization"
    ) || "";

  if (
    !auth.startsWith(
      "Bearer "
    )
  ) {
    throw new Error(
      "UNAUTHORIZED"
    );
  }


  const client =
    createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      {
        global: {
          headers: {
            Authorization: auth
          }
        }
      }
    );


  const {
    data,
    error
  } =
    await client.auth.getUser();


  if (
    error ||
    !data.user
  ) {
    throw new Error(
      "UNAUTHORIZED"
    );
  }


  // Login válido não basta: conta desativada ou sem acesso clínico não processa áudio nem gera custo.
  const { data: capRows, error: capError } = await client.rpc("get_my_capabilities");
  if (capError) throw new Error("CAPABILITY_CHECK_FAILED");
  const cap = Array.isArray(capRows) ? capRows[0] : capRows;
  if (!cap || cap.access_status !== "active" || cap.clinical_access !== true) {
    throw new Error("CLINICAL_ACCESS_REQUIRED");
  }

  return data.user;
}


/* ============================================================
   OPENAI RESPONSE EXTRACTION
============================================================ */

function extractResponseText(
  response: any
) {

  if (
    response?.output_text
  ) {
    return response.output_text;
  }


  for (
    const item of
    response?.output || []
  ) {

    for (
      const content of
      item?.content || []
    ) {

      if (
        content?.type ===
          "output_text" &&
        content.text
      ) {
        return content.text;
      }

    }

  }


  return "";
}


/* ============================================================
   OPENAI STRUCTURED RESPONSE
============================================================ */

async function openAIResponse(
  key: string,
  model: string,
  prompt: string,
  schema: any,
  name: string
) {

  const resp =
    await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",

        headers: {

          Authorization:
            `Bearer ${key}`,

          "Content-Type":
            "application/json"

        },

        body:
          JSON.stringify({

            model,

            store: false,

            reasoning: {
              effort: "low"
            },

            input: [
              {
                role: "user",

                content: [
                  {
                    type:
                      "input_text",

                    text:
                      prompt
                  }
                ]
              }
            ],

            text: {

              format: {

                type:
                  "json_schema",

                name,

                strict:
                  true,

                schema

              }

            }

          })

      }
    );


  if (
    !resp.ok
  ) {

    console.error(
      "OpenAI structured error:",
      resp.status
    );

    throw new Error(
      `Falha na estruturação OpenAI (${resp.status}).`
    );
  }


  const response =
    await resp.json();

  // Aggregate provider counters only; never log prompts or response text.
  if (name === "clinical_documentation") {
    emitUsage("clinical.documentation", model, response.usage);
  } else if (name === "clinical_assistance") {
    emitUsage("clinical.assistance", model, response.usage);
  }

  const text =
    extractResponseText(
      response
    );


  if (
    !text
  ) {
    throw new Error(
      "Resposta estruturada OpenAI vazia."
    );
  }


  return JSON.parse(
    text
  );
}


/* NEXA CORE DOCUMENTATION (after either legacy transcription pipeline) */
async function processCoreDocumentation(
  coreText: CoreTextConfig,
  caseMode: string,
  transcript: string,
  transcribeModel: string
) {
  const payload = createCoreTextRequest({
    instructions: documentationPrompt(caseMode, "", []),
    transcript,
    caseMode,
    model: coreText.model,
  });
  const rawDocs = await requestCoreText({ ...coreText, payload });
  const docs = normalizeHdaSource(rawDocs, transcript);
  return {
    fields: {
      ...docs,
      hipotese_diagnostica: "",
      orientacoes_alta: "",
      sugestoes_perguntas: "",
      meta_cid: "",
    },
    medication_review: reviewMedicationVolume(transcript, docs.medicacoes),
    assessment_source: "model_extracted_unverified",
    final_transcript: transcript,
    provider: "nexa-core",
    model: transcribeModel ? `${transcribeModel} + ${coreText.model}` : coreText.model,
    stages: ["transcription", "documentation"],
    pipeline_version: "2026-09-02-v3.3.3-ps-antecedentes-dor-febre"
  };
}

/* ============================================================
   OPENAI PIPELINE
============================================================ */

async function processOpenAI(
  audio: File,
  caseMode: string,
  examples: any[],
  verifiedTranscript = "",
  coreText?: CoreTextConfig
) {

  const key =
    Deno.env.get(
      "OPENAI_API_KEY"
    ) || "";


  if (
    !key && !(coreText && verifiedTranscript)
  ) {
    throw new Error(
      "OPENAI_API_KEY não configurada no backend."
    );
  }


  const transcribeModel =
    Deno.env.get(
      "OPENAI_TRANSCRIBE_MODEL"
    ) ||
    "gpt-4o-transcribe";


  const structModel =
    Deno.env.get(
      "OPENAI_STRUCTURING_MODEL"
    ) ||
    "gpt-5.6-terra";


  const clinicalModel =
    Deno.env.get(
      "OPENAI_CLINICAL_MODEL"
    ) ||
    structModel;


  // The clinician-confirmed diarization path must not bill a second audio transcription.
  let transcript = verifiedTranscript;
  if (!verifiedTranscript) {
  /* TRANSCRIÇÃO */

  const fd =
    new FormData();


  fd.append(
    "file",
    audio,
    audio.name ||
      "consulta.webm"
  );


  fd.append(
    "model",
    transcribeModel
  );


  fd.append(
    "language",
    "pt"
  );


  const tr =
    await fetch(
      "https://api.openai.com/v1/audio/transcriptions",
      {
        method:
          "POST",

        headers: {
          Authorization:
            `Bearer ${key}`
        },

        body:
          fd
      }
    );


  if (
    !tr.ok
  ) {

    console.error(
      "OpenAI transcription error:",
      tr.status
    );

    throw new Error(
      `Falha na transcrição OpenAI (${tr.status}).`
    );
  }


  const transcriptionData =
    await tr.json();

  emitUsage("final.transcription", transcribeModel, transcriptionData.usage);

  transcript =
    transcriptionData.text || "";


  if (
    !transcript
  ) {
    throw new Error(
      "Transcrição vazia."
    );
  }


  }

  /* DOCUMENTAÇÃO */

  if (coreText) return processCoreDocumentation(coreText, caseMode, transcript, verifiedTranscript ? "" : transcribeModel);

  const rawDocs =
    await openAIResponse(

      key,

      structModel,

      documentationPrompt(
        caseMode,
        transcript,
        examples
      ),

      documentationSchema,

      "clinical_documentation"

    );


  const docs = normalizeHdaSource(rawDocs,transcript);

  /* ASSISTÊNCIA */

  const assist =
    await openAIResponse(

      key,

      clinicalModel,

      assistancePrompt(
        caseMode,
        transcript,
        docs
      ),

      assistanceSchema,

      "clinical_assistance"

    );


  return {

    fields: {
      ...docs,
      ...assist
    },
    medication_review: reviewMedicationVolume(transcript, docs.medicacoes),
    assessment_source: "model_extracted_unverified",   // saída do modelo: não prova quem falou; o aplicativo não a usa como avaliação
    final_transcript: transcript,   // internal: removed by shapeResult() unless the caller opted in

    provider:
      "openai",

    model:
      `${transcribeModel} + ${structModel} + ${clinicalModel}`,

    stages: [
      "transcription",
      "documentation",
      "clinical_assistance"
    ],

    pipeline_version:
      "2026-09-02-v3.3.3-ps-antecedentes-dor-febre"

  };
}


/* ============================================================
   GEMINI HELPERS
============================================================ */

function bytesToBase64(
  bytes: Uint8Array
) {

  let binary = "";

  const chunk =
    0x8000;


  for (
    let i = 0;
    i < bytes.length;
    i += chunk
  ) {

    binary +=
      String.fromCharCode(
        ...bytes.subarray(
          i,
          i + chunk
        )
      );

  }


  return btoa(
    binary
  );
}


/* ============================================================
   GEMINI GENERATE
============================================================ */

async function geminiGenerate(
  key: string,
  model: string,
  body: any
) {

  const resp =
    await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {

        method:
          "POST",

        headers: {

          "Content-Type":
            "application/json",

          "x-goog-api-key":
            key

        },

        body:
          JSON.stringify(
            body
          )

      }
    );


  if (
    !resp.ok
  ) {

    console.error(
      "Gemini error:",
      resp.status
    );

    throw new Error(
      `Falha no Gemini (${resp.status}).`
    );
  }


  const data =
    await resp.json();


  const text =
    data
      .candidates?.[0]
      ?.content
      ?.parts?.[0]
      ?.text;


  if (
    !text
  ) {
    throw new Error(
      "Resposta Gemini vazia."
    );
  }


  return text;
}


/* ============================================================
   GEMINI JSON
============================================================ */

async function geminiJson(
  key: string,
  model: string,
  prompt: string,
  schema: any
) {

  const properties =
    Object.fromEntries(

      Object.keys(
        schema.properties
      ).map(
        k => [
          k,
          {
            type:
              "STRING"
          }
        ]
      )

    );


  const text =
    await geminiGenerate(
      key,
      model,
      {

        contents: [
          {
            role:
              "user",

            parts: [
              {
                text:
                  prompt
              }
            ]
          }
        ],

        generationConfig: {

          responseMimeType:
            "application/json",

          responseSchema: {

            type:
              "OBJECT",

            properties,

            required:
              schema.required

          }

        }

      }
    );


  return JSON.parse(
    text
  );
}


/* ============================================================
   GEMINI PIPELINE
============================================================ */

async function processGemini(
  audio: File,
  caseMode: string,
  examples: any[],
  coreText?: CoreTextConfig
) {

  const key =
    Deno.env.get(
      "GEMINI_API_KEY"
    );


  if (
    !key
  ) {
    throw new Error(
      "GEMINI_API_KEY não configurada no backend."
    );
  }


  const model =
    Deno.env.get(
      "GEMINI_MODEL"
    ) ||
    "gemini-3.6-flash";


  if (
    audio.size >
    14 * 1024 * 1024
  ) {

    throw new Error(
      "Com Gemini inline, limite este áudio a 14 MB para manter a requisição abaixo do limite multimodal."
    );

  }


  const base64 =
    bytesToBase64(
      new Uint8Array(
        await audio.arrayBuffer()
      )
    );


  /* TRANSCRIÇÃO */

  const transcript =
    await geminiGenerate(
      key,
      model,
      {

        contents: [
          {
            role:
              "user",

            parts: [

              {
                text:
                  "Transcreva fielmente esta consulta médico-paciente em português. Retorne apenas a transcrição, sem resumo nem inferências."
              },

              {
                inlineData: {

                  mimeType:
                    audio.type ||
                    "audio/webm",

                  data:
                    base64

                }
              }

            ]

          }

        ]

      }
    );


  /* DOCUMENTAÇÃO */

  if (coreText) return processCoreDocumentation(coreText, caseMode, transcript, model);

  const rawDocs =
    await geminiJson(

      key,

      model,

      documentationPrompt(
        caseMode,
        transcript,
        examples
      ),

      documentationSchema

    );


  const docs = normalizeHdaSource(rawDocs,transcript);

  /* ASSISTÊNCIA */

  const assist =
    await geminiJson(

      key,

      model,

      assistancePrompt(
        caseMode,
        transcript,
        docs
      ),

      assistanceSchema

    );


  return {

    fields: {
      ...docs,
      ...assist
    },
    medication_review: reviewMedicationVolume(transcript, docs.medicacoes),
    assessment_source: "model_extracted_unverified",   // saída do modelo: não prova quem falou; o aplicativo não a usa como avaliação
    final_transcript: transcript,

    provider:
      "gemini",

    model,

    stages: [
      "transcription",
      "documentation",
      "clinical_assistance"
    ],

    pipeline_version:
      "2026-09-02-v3.3.3-ps-antecedentes-dor-febre"

  };
}


/* ============================================================
   SERVER
============================================================ */

Deno.serve(
  async (
    req
  ) => {


    /* OPTIONS */

    if (
      req.method ===
      "OPTIONS"
    ) {

      return new Response(
        null,
        {
          status:
            204,

          headers:
            cors(req)
        }
      );

    }


    /* SOMENTE POST */

    if (
      req.method !==
      "POST"
    ) {

      return json(
        req,
        {
          error:
            "Método não permitido."
        },
        405
      );

    }


    // P0 fail-closed at the actual handler. Blocks FormData audio, JSON/verified segments and ALL OpenAI/Gemini paths
    // unless the V5.15 assistance gate is explicitly enabled (default OFF); then a live server grant is verified after authentication (below).
    // Auth, a checkbox or an autosaved timestamp can never authorize provider egress on their own.
    if (assistGateStopped((n: string) => Deno.env.get(n), "process-consultation")) {
      return json(req, {error: "P0_PRE_EGRESS_GATE_C_NO_GO",
        external_ai_authorized: false}, 423);
    }

    /* ORIGIN */

    const origin =
      req.headers.get(
        "origin"
      ) || "";


    if (
      ALLOWED_ORIGIN &&
      origin !== ALLOWED_ORIGIN
    ) {

      return json(
        req,
        {
          error:
            "Origem não autorizada."
        },
        403
      );

    }


    try {


      /* AUTENTICAÇÃO */

      await requireUser(
        req
      );
      const assistGate = await assistanceGate({
        req, createClient, env: (n: string) => Deno.env.get(n),
        providers: [...(AI_PROVIDER === "gemini" ? ["openai", "gemini"] : ["openai"]), ...(USE_CORE_TEXT ? ["nexa-core"] : [])], fn: "process-consultation"
      });
      if (!assistGate.allow) return json(req, assistGate.body, assistGate.status);
      const coreText = USE_CORE_TEXT ? resolveCoreTextConfig((name: string) => Deno.env.get(name)) : undefined;
      // Separate authenticated review stage: speaker roles were confirmed in the UI.
      // No raw audio or transcript is persisted here; the generated clinical fields
      // remain subject to the physician's normal review.
      if ((req.headers.get("content-type") || "").includes("application/json")) {
        if (AI_PROVIDER !== "openai") return json(req,{error:"DIARIZATION_PROVIDER_UNAVAILABLE"},409);
        const body = await req.json().catch(() => null);
        let verified;
        try {
          // The default fast path needs no voice classification or manual confirmation.
          verified = body?.roles
            ? buildVerifiedSpeakerTranscript(body.segments,body.roles)
            : buildAutomaticSpeakerTranscript(body?.segments);
        } catch {
          return json(req,{error:"INVALID_SPEAKER_SEGMENTS"},400);
        }
        const caseMode = String(body?.case_mode || "upper");
        const examples = Array.isArray(body?.style_examples) ? body.style_examples.slice(-5) : [];
        const reviewedExamples = coreText ? [] : examples.length ? examples : await loadDefaultStyleExamples(5);
        const { value: result, metadata } = await executeCapability({
          capability:"consultation.processing",
          provider:coreText ? "nexa-core" : "openai",
          model:coreText ? coreText.model : "diarized input + clinical structuring",
          execute: () => processOpenAI(new File([""],"verified-speaker-transcript.txt"),caseMode,reviewedExamples,verified.transcript,coreText),
          validate: (value) => Boolean(value && typeof value === "object" && value.fields)
        });
        return withTechnicalExecutionHeaders(json(req,{
          ...shapeResult(req, result, "physician_confirmed_segments"),
          speaker_attribution:verified.speakerAttribution,
          stages:[verified.speakerAttribution.confirmed_by_physician ? "diarization_verified" : "diarization_auto",...result.stages.slice(1)]
        }),metadata);
      }



      /* FORM DATA */

      const fd =
        await req.formData();


      const audio =
        fd.get(
          "audio"
        );


      if (
        !(audio instanceof File) ||
        audio.size <= 0
      ) {

        return json(
          req,
          {
            error:
              "Áudio ausente ou vazio."
          },
          400
        );

      }


      /* TAMANHO */

      if (
        audio.size >
        24 * 1024 * 1024
      ) {

        return json(
          req,
          {
            error:
              "Áudio maior que 24 MB. Divida a gravação antes de processar."
          },
          413
        );

      }


      /* MODO DE CAPITALIZAÇÃO */

      const caseMode =
        String(
          fd.get(
            "case_mode"
          ) ||
          "upper"
        );


      /* EXEMPLOS DE ESTILO */

      let examples:
        any[] = [];


      try {

        examples =
          JSON.parse(
            String(
              fd.get(
                "style_examples"
              ) ||
              "[]"
            )
          );

      } catch {

        examples = [];

      }


      examples =
        !coreText && Array.isArray(
          examples
        )
          ? examples.slice(-5)
          : [];

      let styleSource =
        examples.length
          ? "physician_saved"
          : "none";

      if (!coreText && !examples.length) {
        const defaultExamples =
          await loadDefaultStyleExamples(5);

        if (defaultExamples.length) {
          examples = defaultExamples;
          styleSource = "default_admin_style";
        }
      }


      /* PROCESSAMENTO */

      // AI_PROVIDER still selects the audio pipeline. The text adapter has its own opt-in.
      if (AI_PROVIDER === "nexa-core" || (coreText && !["openai", "gemini"].includes(AI_PROVIDER))) {
        throw new CapabilityResolutionError("UNSUPPORTED_PROVIDER");
      }
      const capabilityModel =
        coreText
          ? [
              AI_PROVIDER === "gemini"
                ? Deno.env.get("GEMINI_MODEL") || "gemini-3.6-flash"
                : Deno.env.get("OPENAI_TRANSCRIBE_MODEL") || "gpt-4o-transcribe",
              coreText.model,
            ].join(" + ")
          : AI_PROVIDER === "gemini"
          ? (
              Deno.env.get("GEMINI_MODEL") ||
              "gemini-3.6-flash"
            )
          : [
              Deno.env.get("OPENAI_TRANSCRIBE_MODEL") || "gpt-4o-transcribe",
              Deno.env.get("OPENAI_STRUCTURING_MODEL") || "gpt-5.6-terra",
              Deno.env.get("OPENAI_CLINICAL_MODEL") ||
                Deno.env.get("OPENAI_STRUCTURING_MODEL") ||
                "gpt-5.6-terra",
            ].join(" + ");

      const {
        value: result,
        metadata: executionMetadata,
      } = await executeCapability({
        capability: "consultation.processing",
        provider: coreText ? "nexa-core" : AI_PROVIDER,
        model: capabilityModel,
        execute: () =>
          AI_PROVIDER === "gemini"
            ? processGemini(
                audio,
                caseMode,
                examples,
                coreText
              )
            : processOpenAI(
                audio,
                caseMode,
                examples,
                "",
                coreText
              ),
        validate: (value) =>
          Boolean(
            value &&
            typeof value === "object" &&
            value.fields &&
            typeof value.fields === "object" &&
            value.provider &&
            value.model
          ),
      });


      return withTechnicalExecutionHeaders(
        json(
          req,
          {
            ...shapeResult(req, result, "server_transcription"),
            style_source: styleSource,
            style_example_count: examples.length
          },
          200
        ),
        executionMetadata,
      );


    } catch (
      e
    ) {


      /* SESSÃO */

      if (e instanceof Error && e.message === "CLINICAL_ACCESS_REQUIRED") {
        return json(req, {error: "Seu acesso clínico não está ativo.", code: "CLINICAL_ACCESS_REQUIRED"}, 403);
      }
      if (e instanceof Error && e.message === "CAPABILITY_CHECK_FAILED") {
        return json(req, {error: "Não foi possível conferir o seu acesso. Tente de novo.", code: "CAPABILITY_CHECK_FAILED", retryable: true}, 503);
      }

      if (e instanceof CoreTextError) {
        return json(req, {error: e.code, retryable: e.status >= 500}, e.status);
      }

      if (
        e instanceof Error &&
        e.message ===
          "UNAUTHORIZED"
      ) {

        return json(
          req,
          {
            error:
              "Sessão inválida ou expirada."
          },
          401
        );

      }


      console.error(
        e
      );


      return json(
        req,
        {
          error:
            e instanceof Error
              ? e.message
              : "Falha interna."
        },
        500
      );

    }

  }
);
