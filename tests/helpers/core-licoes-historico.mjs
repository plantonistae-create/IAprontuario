// Modelo falso só para as consultas inventadas do teste. Sem MLX ou rede.
import { falaSegura } from '../../tools/core-licoes/conferencia.mjs';

export const gerarConversasFalsas = async ({ roteiros }) => ({
  casos: roteiros.map(roteiro => ({ blocos: roteiro.map(falaSegura) })),
});

// Respostas de Auth e PostgREST inteiramente inventadas.
export function fetchContaFalsa(registros, chamadas = []) {
  return async (endereco, opcoes) => {
    const url = new URL(endereco);
    chamadas.push({ url, opcoes });
    if (url.pathname === '/auth/v1/token') {
      return { ok: true, json: async () => ({ access_token: 'token-ficticio', user: { id: '00000000-0000-4000-8000-000000000001' } }) };
    }
    const offset = Number(url.searchParams.get('offset'));
    return { ok: true, json: async () => registros.slice(offset, offset + 200).map(r => ({
      id: r.id, fields: r.fields, originalNexaFields: r.processing_meta?.originalNexaFields, sem_ia: r.sem_ia,
    })) };
  };
}
