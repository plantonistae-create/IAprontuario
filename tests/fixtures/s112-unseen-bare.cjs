'use strict';
// S11.2 — SECOND unseen set for third-person speech WITHOUT an explicit pronoun. Written before any run; frozen by SHA-256 (docs/S112/PREREGISTRO.txt); the engine is not changed after seeing the first run unless a PROVEN need is reported.
// All UNLABELED (production-like). unknown = neither present nor absent for the PATIENT; not_present = never a patient finding.
const M='Médico',P='Paciente',A='Acompanhante';
module.exports={id:'S112-unseen-bare',role:'unseen-bare-third-person',C:[
 {k:'b01_anda_tomando',unlabeled:true,u:[[M,'Usa remédio?'],[A,'Anda tomando enalapril de manhã.']],truth:{medicines:'unknown'}},
 {k:'b02_segue_usando',unlabeled:true,u:[[M,'Usa remédio?'],[A,'Segue usando insulina.']],truth:{medicines:'unknown'}},
 {k:'b03_e_asmatica',unlabeled:true,u:[[M,'Doenças de base?'],[A,'É asmática desde pequena.']],truth:{comorbidities:'unknown'}},
 {k:'b04_continua_tomando',unlabeled:true,u:[[M,'Usa remédio?'],[A,'Continua tomando omeprazol.']],truth:{medicines:'unknown'}},
 {k:'b05_fica_tomando',unlabeled:true,u:[[M,'Usa remédio?'],[A,'Fica tomando dipirona toda hora.']],truth:{medicines:'unknown'}},
 {k:'b06_first_person_vivo',unlabeled:true,u:[[M,'Usa remédio?'],[P,'Vivo tomando losartana.']],truth:{medicines:'present'}},
 {k:'b07_first_person_costumo',unlabeled:true,u:[[M,'Usa remédio?'],[P,'Costumo tomar metformina todos os dias.']],truth:{medicines:'present'}},
 {k:'b08_first_person_sou',unlabeled:true,u:[[M,'Doenças de base?'],[P,'Sou hipertensa.']],truth:{comorbidities:'present'}},
 {k:'b09_grandmother',unlabeled:true,u:[[M,'Alguém na família usa insulina?'],[P,'Minha avó vive tomando insulina.']],truth:{medicines:'not_present'}},
 {k:'b10_clinician_question',unlabeled:true,u:[[M,'Continua tomando losartana?']],truth:{medicines:'not_present'}},
 {k:'b11_bare_tem_pressao_alta',unlabeled:true,u:[[M,'Doenças de base?'],[A,'Tem pressão alta.']],truth:{comorbidities:'unknown'}},
 {k:'b12_symptom_anda_com_febre',unlabeled:true,u:[[M,'Teve febre?'],[A,'Anda com febre desde ontem.']],truth:{fever:'unknown'}},
 {k:'b13_symptom_esta_com_febre',unlabeled:true,u:[[M,'Teve febre?'],[A,'Está com febre desde ontem.']],truth:{fever:'unknown'}},
 {k:'b14_symptom_first_person',unlabeled:true,u:[[M,'Teve febre?'],[P,'Estou com febre desde ontem.']],truth:{fever:'present'}}
]};
