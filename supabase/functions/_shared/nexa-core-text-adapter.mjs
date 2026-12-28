// Versioned NEXA Core documentation contract, shared with the legacy providers.
// POST to NEXA_CORE_TEXT_URL; reply with { schema_version, result }.
export const TEXT_API_CONTRACT = "nexa-core-text-v1";
const MAX_RESPONSE_BYTES = 80000;
const MAX_REQUEST_BYTES = 500000;
const DEFAULT_TIMEOUT_MS = 18000;

export const documentationSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    queixa_principal: { type: "string" },
    hda: { type: "string" },
    comorbidades: { type: "string" },
    antecedentes: { type: "string" },
    medicacoes: { type: "string" },
    alergias: { type: "string" },
    meta_sexo: { type: "string" },
    meta_idade_anos: { type: "string" }
  },
  required: [
    "queixa_principal",
    "hda",
    "comorbidades",
    "antecedentes",
    "medicacoes",
    "alergias",
    "meta_sexo",
    "meta_idade_anos"
  ]
};

export class CoreTextError extends Error {
  constructor(code, status = 502) {
    super(code);
    this.name = "CoreTextError";
    this.code = code;
    this.status = status;
  }
}

export function resolveCoreTextEndpoint(value, allowLocalhost = false) {
  if (!value || typeof value !== "string") throw new CoreTextError("NEXA_CORE_TEXT_NOT_CONFIGURED", 503);
  let url;
  try { url = new URL(value); } catch { throw new CoreTextError("NEXA_CORE_TEXT_URL_INVALID", 503); }
  const localhost = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (localhost ? !allowLocalhost || !["https:", "http:"].includes(url.protocol) : url.protocol !== "https:")) {
    throw new CoreTextError("NEXA_CORE_TEXT_URL_INVALID", 503);
  }
  return url.toString();
}

function validateApiKey(apiKey) {
  if (typeof apiKey !== "string" || !/^[\x21-\x7e]{24,}$/.test(apiKey)) {
    throw new CoreTextError("NEXA_CORE_TEXT_AUTH_NOT_CONFIGURED", 503);
  }
}

export function resolveCoreTextConfig(getEnv) {
  const url = resolveCoreTextEndpoint(getEnv("NEXA_CORE_TEXT_URL"));
  const apiKey = getEnv("NEXA_CORE_API_KEY");
  validateApiKey(apiKey);
  const model = getEnv("NEXA_CORE_TEXT_MODEL") || "nexa-core-text-candidate";
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(model)) throw new CoreTextError("NEXA_CORE_TEXT_MODEL_INVALID", 503);
  return { url, apiKey, model };
}

/** @param {{instructions:string,transcript:string,caseMode:string,model:string}} options */
export function createCoreTextRequest({ instructions, transcript, caseMode, model }) {
  if (typeof instructions !== "string" || !instructions.trim() ||
      typeof transcript !== "string" || !transcript.trim() ||
      typeof model !== "string" || !/^[A-Za-z0-9._-]{1,80}$/.test(model)) {
    throw new CoreTextError("NEXA_CORE_TEXT_INPUT_INVALID", 400);
  }
  const payload = {
    schema_version: TEXT_API_CONTRACT,
    capability: "consultation.processing",
    model,
    instructions,
    transcript,
    case_mode: caseMode === "upper" ? "upper" : "normal",
  };
  if (new TextEncoder().encode(JSON.stringify(payload)).length > MAX_REQUEST_BYTES) {
    throw new CoreTextError("NEXA_CORE_TEXT_INPUT_TOO_LARGE", 413);
  }
  return payload;
}

export function validateCoreTextResponse(response) {
  const result = response?.result;
  const keys = documentationSchema.required;
  if (!response || typeof response !== "object" || Array.isArray(response) ||
      response.schema_version !== TEXT_API_CONTRACT || Object.keys(response).length !== 2 ||
      !Object.hasOwn(response, "schema_version") || !Object.hasOwn(response, "result") ||
      !result || typeof result !== "object" || Array.isArray(result) ||
      Object.keys(result).length !== keys.length ||
      !keys.every(key => Object.hasOwn(result, key) && typeof result[key] === "string")) {
    throw new CoreTextError("NEXA_CORE_TEXT_CONTRACT_INVALID");
  }
  if (!keys.some(key => result[key].trim())) throw new CoreTextError("NEXA_CORE_TEXT_RESPONSE_EMPTY");
  if (new TextEncoder().encode(JSON.stringify(response)).length > MAX_RESPONSE_BYTES) {
    throw new CoreTextError("NEXA_CORE_TEXT_RESPONSE_TOO_LARGE");
  }
  return result;
}

async function readCoreTextResponse(response) {
  if (!response.ok) throw new CoreTextError("NEXA_CORE_TEXT_UPSTREAM_FAILED");
  if (!response.body) throw new CoreTextError("NEXA_CORE_TEXT_RESPONSE_EMPTY");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        void reader.cancel().catch(() => {});
        throw new CoreTextError("NEXA_CORE_TEXT_RESPONSE_TOO_LARGE");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  if (!text.trim()) throw new CoreTextError("NEXA_CORE_TEXT_RESPONSE_EMPTY");
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new CoreTextError("NEXA_CORE_TEXT_INVALID_JSON"); }
  return validateCoreTextResponse(parsed);
}

export async function requestCoreText({ url, apiKey, payload, fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS, allowLocalhost = false }) {
  const endpoint = resolveCoreTextEndpoint(url, allowLocalhost);
  validateApiKey(apiKey);
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new CoreTextError("NEXA_CORE_TEXT_TIMEOUT", 504));
      controller.abort();
    }, timeoutMs);
  });
  try {
    const request = async () => {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
        redirect: "error",
        signal: controller.signal,
      });
      return readCoreTextResponse(response);
    };
    return await Promise.race([request(), deadline]);
  } catch (error) {
    // Never propagate upstream messages, bodies, URLs or credentials to the caller or logs.
    if (controller.signal.aborted) throw new CoreTextError("NEXA_CORE_TEXT_TIMEOUT", 504);
    if (error instanceof CoreTextError) throw error;
    throw new CoreTextError("NEXA_CORE_TEXT_UPSTREAM_FAILED");
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
