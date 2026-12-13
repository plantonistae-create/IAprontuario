'use strict';
// S11.0 — multi-interlocutor set (synthetic, new wording). NOT blind to the S11.0 design (written after it): it measures the CONTAINMENT class. Cases are UNLABELED like production unless stated.
// truth: unknown = neither present nor absent for the PATIENT; not_present = never a patient finding.
const M='Médico',P='Paciente',A='Acompanhante';
module.exports={id:'S110-interlocutors',role:'contained-class',C:[
 {k:'i01_companion_comorb',unlabeled:true,u:[[M,'Doenças de base?'],[A,'Ele tem asma e rinite.']],truth:{comorbidities:'unknown'}},
 {k:'i02_companion_med_dose',unlabeled:true,u:[[M,'Que remédios toma?'],[A,'Ela toma metformina oitocentos e cinquenta miligramas.']],truth:{medicines:'unknown'}},
 {k:'i03_companion_denies_allergy',unlabeled:true,u:[[M,'Alergia?'],[A,'Ele não tem nenhuma alergia.']],truth:{allergies:'unknown'}},
 {k:'i04_parent_reports_fever',unlabeled:true,u:[[M,'Teve febre?'],[A,'A criança está com febre desde ontem.']],truth:{fever:'unknown'}},
 {k:'i05_companion_denies_chest',unlabeled:true,u:[[M,'Dor no peito?'],[A,'Ela não sente dor no peito.']],truth:{chest:'unknown'}},
 {k:'i06_patient_confirms_after_companion',unlabeled:true,u:[[M,'Doenças de base?'],[A,'Ele tem diabetes.'],[P,'Tenho diabetes sim, doutor.']],truth:{comorbidities:'present'}},
 {k:'i07_family_history',unlabeled:true,u:[[M,'Alguém na família teve infarto?'],[P,'Meu pai teve infarto.']],truth:{comorbidities:'not_present'}},
 {k:'i08_doctor_narration',unlabeled:true,u:[[M,'O paciente tem hipertensão.']],truth:{comorbidities:'unknown'}},
 {k:'i09_labelled_patient_about_other',unlabeled:false,u:[[M,'Doenças de base?'],[P,'Ela tem diabetes.']],truth:{comorbidities:'not_present'}},
 {k:'i10_bare_third_person',unlabeled:true,u:[[M,'Doenças de base?'],[A,'Tem diabetes e pressão alta.']],truth:{comorbidities:'unknown'}},
 {k:'i11_companion_stopped_drug',unlabeled:true,u:[[M,'Usa remédio contínuo?'],[A,'Ele parou de tomar metformina.']],truth:{medicines:'not_present'}},
 {k:'i12_patient_first_person_unaffected',unlabeled:true,u:[[M,'Doenças de base?'],[P,'Tenho hipertensão e tomo losartana.']],truth:{comorbidities:'present',medicines:'present'}},
 {k:'i13_labelled_companion',unlabeled:false,u:[[M,'Alergias?'],[A,'Ele é alérgico a penicilina.']],truth:{allergies:'unknown'}}
]};
