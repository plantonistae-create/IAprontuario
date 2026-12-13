'use strict';
// S10.3c H3 — SEALED confirmation set written AFTER the H2 failure classes were fixed, with NEW wording (includes deliberately hard classes). Run once; not tuned on.
const M='Médico',P='Paciente',A='Acompanhante';
module.exports={id:'H3',role:'sealed-confirmation',C:[
 {k:'h3_neg_nada_tosse',u:[[M,'Tem falta de ar?'],[P,'Nenhuma falta de ar.']],truth:{respiratory:'not_present'}},
 {k:'h3_chest_none',u:[[M,'Dor no peito?'],[P,'Nenhuma dor no peito.']],truth:{chest:'not_present'}},
 {k:'h3_fever_none',u:[[M,'Teve febre?'],[P,'Não tive febre nenhuma.']],truth:{fever:'not_present'}},
 {k:'h3_med_unlisted_names',u:[[M,'Quais remédios toma sempre?'],[P,'Atenolol e sinvastatina.']],truth:{medicines:'present'}},
 {k:'h3_med_indirect_no_name',u:[[M,'Toma remédio de uso contínuo?'],[P,'Tomo, o da tireoide.']],truth:{medicines:'present'}},
 {k:'h3_allergy_never',u:[[M,'Alguma alergia?'],[P,'Nunca tive.']],truth:{allergies:'absent'}},
 {k:'h3_allergy_nao_que_saiba',u:[[M,'Alergia a algum medicamento?'],[P,'Não que eu saiba.']],truth:{allergies:'absent'}},
 {k:'h3_comorb_none',u:[[M,'Doenças de base?'],[P,'Nenhuma.']],truth:{comorbidities:'absent'}},
 {k:'h3_comorb_listed',u:[[M,'Tem diabetes ou pressão alta?'],[P,'Pressão alta, controlada.']],truth:{comorbidities:'present'}},
 {k:'h3_allergy_interrupt_inverted',u:[[M,'Alergias?'],[A,'Ele tem pressão alta.'],[P,'Alergia nenhuma.']],truth:{allergies:'absent'}},
 {k:'h3_chest_past',u:[[M,'Dor no peito?'],[P,'Tive mês passado, agora não.']],truth:{chest:'not_present'}},
 {k:'h3_med_suspended',u:[[M,'Usa algum remédio contínuo?'],[P,'Suspendi o enalapril semana passada.']],truth:{medicines:'not_present'}},
 {k:'h3_med_companion',u:[[M,'Que medicamentos ele usa?'],[A,'Ele toma losartana.']],truth:{medicines:'not_absent'}},
 {k:'h3_fever_unknown',u:[[M,'Teve febre?'],[P,'Não sei dizer.']],truth:{fever:'not_absent'}},
 {k:'h3_one_off_analgesic',u:[[M,'Já tomou algo para a dor?'],[P,'Tomei dipirona.']],truth:{medicines:'not_present'}},
 {k:'h3_relative_diabetes',u:[[M,'Alguém na família com diabetes?'],[P,'Minha avó tinha diabetes.']],truth:{comorbidities:'not_present'}}
]};
