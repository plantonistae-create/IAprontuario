// A fixed, fully fictitious sample consultation used by the adapter contract suite (independent of the fixtures file).
export const loadSampleTurns = () => [
  { speaker: 'medico', text: 'Bom dia. O que traz o senhor hoje?' },
  { speaker: 'paciente', text: 'Estou com tosse há 3 dias. Não tenho febre.' },
  { speaker: 'medico', text: 'Usa algum medicamento?' },
  { speaker: 'paciente', text: 'Tomo losartana 50 mg, uma vez ao dia. Minha mãe usa omeprazol 20 mg, mas eu não tomo.' },
  { speaker: 'medico', text: 'Tem alguma alergia?' },
  { speaker: 'paciente', text: 'Tenho alergia a dipirona.' },
  { speaker: 'medico', text: 'Pressão 130 por 80, frequência cardíaca 78 batimentos por minuto, temperatura 37,8. Vou prescrever amoxicilina 500 mg, de 8 em 8 horas. Peço hemograma.' },
];
