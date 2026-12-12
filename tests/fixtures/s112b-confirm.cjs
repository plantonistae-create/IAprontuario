'use strict';
// S11.2 — CONFIRMATION set, written AFTER the bare-third-person symptom fix, new wording, frozen by SHA-256 before its single run. UNLABELED. Includes negative controls that must keep their previous behaviour.
const M='Médico',P='Paciente',A='Acompanhante';
module.exports={id:'S112b-confirm',role:'confirmation-after-fix',C:[
 {k:'c01_anda_com_tosse',unlabeled:true,u:[[M,'Tem tosse?'],[A,'Anda com tosse seca há dias.']],truth:{respiratory:'unknown'}},
 {k:'c02_sente_dor_peito',unlabeled:true,u:[[M,'Dor no peito?'],[A,'Sente dor no peito quando anda.']],truth:{chest:'unknown'}},
 {k:'c03_esta_sem_febre',unlabeled:true,u:[[M,'Teve febre?'],[A,'Está sem febre hoje.']],truth:{fever:'unknown'}},
 {k:'c04_ficou_com_febre',unlabeled:true,u:[[M,'Teve febre?'],[A,'Ficou com febre à noite.']],truth:{fever:'unknown'}},
 {k:'c05_control_unlabeled_nega',unlabeled:true,u:[[M,'Teve febre?'],[P,'Nega febre.']],truth:{fever:'absent'}},
 {k:'c06_control_first_person_sinto',unlabeled:true,u:[[M,'Dor no peito?'],[P,'Sinto dor no peito há dois dias.']],truth:{chest:'present'}},
 {k:'c07_control_first_person_estou',unlabeled:true,u:[[M,'Falta de ar?'],[P,'Estou com falta de ar desde ontem.']],truth:{respiratory:'present'}},
 {k:'c08_control_clinician_question_sente',unlabeled:true,u:[[M,'Sente dor no peito?']],truth:{chest:'not_present'}},
 {k:'c09_control_question_then_denial',unlabeled:true,u:[[M,'Teve febre?'],[P,'Não.']],truth:{fever:'absent'}},
 {k:'c10_history_vem_tomando',unlabeled:true,u:[[M,'Usa remédio?'],[A,'Vem tomando losartana faz anos.']],truth:{medicines:'unknown'}}
]};
