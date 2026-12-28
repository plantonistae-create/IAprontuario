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
