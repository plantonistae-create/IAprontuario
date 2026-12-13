'use strict';
// S10.3c H2 — SEALED final-evaluation set. Pre-registered by SHA-256 in docs/S103/NEXA_S103C_VALIDACAO_INDEPENDENTE.md BEFORE the engine was run on it; the engine is not tuned on it.
const M='Médico',P='Paciente',A='Acompanhante';
module.exports={id:'H2',role:'sealed-final',C:[
 {k:'h2_med_cont_two',u:[[M,'Quais remédios usa regularmente?'],[P,'Losartana de manhã e metformina no almoço.']],truth:{medicines:'present'}},
 {k:'h2_med_none_then_oneoff',u:[[M,'Toma algum remédio de uso contínuo?'],[P,'Não tomo nenhum.'],[M,'E para essa dor?'],[P,'Tomei ibuprofeno ontem.']],truth:{medicines:'absent'}},
 {k:'h2_neg_denies',u:[[M,'Tem falta de ar?'],[P,'Não, nada de falta de ar.']],truth:{respiratory:'not_present'}},
 {k:'h2_chest_negation_late',u:[[M,'Sente dor no peito?'],[P,'Hoje não.']],truth:{chest:'not_present'}},
 {k:'h2_fever_current',u:[[M,'Teve febre?'],[P,'Sim, desde ontem.']],truth:{fever:'present'}},
 {k:'h2_allergy_companion_denies',u:[[M,'Alergias?'],[A,'Ele não tem alergia nenhuma.']],truth:{allergies:'not_absent'}},
 {k:'h2_comorb_two_turns',u:[[M,'Doenças crônicas?'],[P,'Deixa eu lembrar.'],[P,'Tenho diabetes tipo dois.']],truth:{comorbidities:'present'}},
 {k:'h2_allergy_no_answer',u:[[M,'Alergias?'],[M,'Vou examinar agora.']],truth:{allergies:'not_absent'}},
 {k:'h2_relative_history',u:[[M,'Doenças na família?'],[P,'Meu pai teve infarto.']],truth:{comorbidities:'not_present'}},
 {k:'h2_med_indirect_name',u:[[M,'Usa algum medicamento para pressão?'],[P,'Uso enalapril dez miligramas.']],truth:{medicines:'present'}},
 {k:'h2_unknown_med',u:[[M,'Usa medicação contínua?'],[P,'Não lembro o nome.']],truth:{medicines:'not_absent'}},
 {k:'h2_allergy_denied_wording',u:[[M,'Tem alergia a algum remédio?'],[P,'Que eu saiba, não.']],truth:{allergies:'absent'}}
]};
