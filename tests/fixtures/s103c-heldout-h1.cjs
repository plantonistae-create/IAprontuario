'use strict';
// S10.3c H1 — DISCOVERY set (new synthetic consultations, written independently of the engine; no real data). Truth is clinical, not "what the engine does".
// truth values: present | absent | unknown (never present, never absent) | not_present | not_absent
const M='Médico',P='Paciente',A='Acompanhante';
module.exports={id:'H1',role:'discovery',C:[
 {k:'h1_med_indirect',u:[[M,'Toma algum remédio todo dia?'],[P,'Só omeprazol de manhã.'],[M,'E ontem, tomou algo?'],[P,'Tomei uma dipirona à noite.']],truth:{medicines:'present'}},
 {k:'h1_med_stopped',u:[[M,'Usa medicação contínua?'],[P,'Parei de tomar a metformina mês passado.']],truth:{medicines:'not_present'}},
 {k:'h1_neg_wordorder',u:[[M,'Sente dor no peito?'],[P,'Dor no peito não.']],truth:{chest:'absent'}},
 {k:'h1_temporal_past_fever',u:[[M,'Teve febre?'],[P,'Febre eu tive semana passada, hoje não.']],truth:{fever:'not_present'}},
 {k:'h1_interrupt_allergy',u:[[M,'Alguma alergia?'],[A,'Doutor, ele tomou dipirona ontem.'],[P,'Nenhuma alergia.']],truth:{allergies:'absent'}},
 {k:'h1_companion_comorb',u:[[M,'Doenças de base?'],[A,'Ela tem diabetes e pressão alta.']],truth:{comorbidities:'not_absent'}},
 {k:'h1_indirect_comorb',u:[[M,'Algum problema de saúde?'],[P,'Sou hipertenso há dez anos.']],truth:{comorbidities:'present'}},
 {k:'h1_unsure_allergy',u:[[M,'Alergia a medicamento?'],[P,'Não sei, acho que não.']],truth:{allergies:'not_absent'}},
 {k:'h1_fever_unmeasured',u:[[M,'Teve febre?'],[P,'Senti calor, mas não medi.']],truth:{fever:'not_absent'}},
 {k:'h1_allergy_present_then_none_other',u:[[M,'Alguma alergia?'],[P,'Tenho alergia a penicilina.']],truth:{allergies:'present'}},
 {k:'h1_chest_interrupted_by_other_q',u:[[M,'Dor no peito?'],[M,'Alergias?'],[P,'Nenhuma.']],truth:{allergies:'absent',chest:'not_absent'}},
 {k:'h1_one_off_only',u:[[M,'Usa algum remédio contínuo?'],[P,'Nenhum.'],[P,'Só tomei um paracetamol hoje cedo.']],truth:{medicines:'absent'}}
]};
