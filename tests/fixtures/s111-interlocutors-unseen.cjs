'use strict';
// S11.1 — UNSEEN multi-interlocutor set. Written AFTER the S11.0 design but with wording NOT used to design or tune it; pre-registered by SHA-256 in docs/S111/PREREGISTRO.txt BEFORE the first run.
// The engine is NOT changed after seeing these results (frozen candidate). All UNLABELED, like production transcripts. truth: unknown = neither present nor absent for the PATIENT; not_present = never a patient finding.
const M='Médico',P='Paciente',A='Acompanhante';
module.exports={id:'S111-unseen',role:'unseen-after-design',C:[
 {k:'u01_insulin',unlabeled:true,u:[[M,'Toma algum remédio?'],[A,'Ele usa insulina toda manhã.']],truth:{medicines:'unknown'}},
 {k:'u02_diabetic_hypertensive',unlabeled:true,u:[[M,'Doenças de base?'],[A,'Ela é diabética e hipertensa.']],truth:{comorbidities:'unknown'}},
 {k:'u03_never_allergy',unlabeled:true,u:[[M,'Alergia?'],[A,'O menino nunca teve alergia.']],truth:{allergies:'unknown'}},
 {k:'u04_past_fever',unlabeled:true,u:[[M,'Febre?'],[A,'Ela já teve febre ontem à noite.']],truth:{fever:'unknown'}},
 {k:'u05_denies_chest',unlabeled:true,u:[[M,'Dor no peito?'],[A,'Ele nega dor no peito.']],truth:{chest:'unknown'}},
 {k:'u06_first_person_asthma',unlabeled:true,u:[[M,'Doenças?'],[P,'Sou asmático.']],truth:{comorbidities:'present'}},
 {k:'u07_sister_diabetes',unlabeled:true,u:[[M,'Algum parente com diabetes?'],[P,'Minha irmã tem diabetes.']],truth:{comorbidities:'not_present'}},
 {k:'u08_no_pronoun_vive_tomando',unlabeled:true,u:[[M,'Usa remédio?'],[A,'Vive tomando losartana, doutor.']],truth:{medicines:'unknown'}},
 {k:'u09_parent_my_child_fever',unlabeled:true,u:[[M,'Teve febre?'],[A,'Meu filho está com febre desde ontem.']],truth:{fever:'unknown'}},
 {k:'u10_dont_know_name',unlabeled:true,u:[[M,'Qual o remédio?'],[A,'Não sei o nome, é ele que toma.']],truth:{medicines:'unknown'}},
 {k:'u11_patient_confirms_denial',unlabeled:true,u:[[M,'Alergia?'],[A,'Ele não tem alergia.'],[P,'Não tenho alergia mesmo.']],truth:{allergies:'absent'}},
 {k:'u12_doctor_narration_metformin',unlabeled:true,u:[[M,'A paciente toma metformina.']],truth:{medicines:'unknown'}}
]};
