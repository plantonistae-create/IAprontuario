// Modelo falso só para as consultas inventadas do teste. Sem MLX ou rede.
export function conversaFiel(fatos) {
  const falas = [
    fatos.queixa_principal,
    fatos.hda,
    fatos.comorbidades,
    fatos.antecedentes,
    `Tomo ${fatos.medicacoes}`,
    `Tenho alergia a ${fatos.alergias}`,
    `Sou ${fatos.meta_sexo === 'FEMININO' ? 'mulher' : 'homem'}`,
    `Tenho ${fatos.meta_idade_anos} anos`,
  ];
  return ['MÉDICO: O que aconteceu?', ...falas.map(fala => `PACIENTE: ${fala}`)].join('\n');
}

export const gerarConversasFalsas = async ({ fatos }) => ({
  casos: fatos.map(fato => ({ conversa: conversaFiel(fato) })),
});

export const conversaNatural = `MÉDICO: Boa tarde, como está se sentindo?
PACIENTE: Boa tarde, estou com uma dor no punho esquerdo.
MÉDICO: Pode me dizer há quanto tempo está com essa dor?
PACIENTE: Há 6 dias.
MÉDICO: A dor piora ao dobrar o punho?
PACIENTE: Sim, piora.
MÉDICO: Tem febre?
PACIENTE: Não, nego febre.
MÉDICO: Sua idade é 43 anos e é do sexo feminino.
PACIENTE: Correto.
MÉDICO: Tem algum problema de saúde crônico?
PACIENTE: Tenho hipertensão.
MÉDICO: E algum antecedente cirúrgico ou traumatológico?
PACIENTE: Há 8 anos, fraturei o antebraço esquerdo.
MÉDICO: Usa algum medicamento?
PACIENTE: Uso enalapril 2,5 mg.
MÉDICO: Tem alergia a algum medicamento?
PACIENTE: Tenho alergia à dipirona, com coceira.`;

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
