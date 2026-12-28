// Regras fixas e travas do Core para escrever sem OpenAI. Não chama modelo nem rede.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {ajustar,revisar,negativas,negativasLivres} from '../tools/core-texto-local/ajustar.mjs';
const base={queixa_principal:'',hda:'',comorbidades:'',antecedentes:'',medicacoes:'',alergias:'NÃO RELATADO NA CONSULTA',meta_sexo:'',meta_idade_anos:''},f=(x,t)=>revisar({...base,...x},t).join(' | ');
test('regras fixas: frase final e tempo, sem repetir nem criar fato',()=>{const r=ajustar({...base,hda:'Paciente refere tosse desde a semana passada. Nega demais queixas'});assert.equal(r.hda,'Paciente refere tosse há cerca de 7 dias. Sem demais queixas.');assert.equal(ajustar(r).hda,r.hda);assert.equal(ajustar(base).hda,'')});
test('regras fixas: vírgula antes de sem demais queixas não vira vírgula e ponto',()=>{const r=ajustar({...base,hda:'Paciente refere tosse, sem demais queixas'});assert.equal(r.hda,'Paciente refere tosse. Sem demais queixas.');assert.equal(ajustar(r).hda,r.hda)});
test('dose, idade e lado que ninguém disse geram aviso',()=>{assert.match(f({medicacoes:'Losartana 50 mg'},'PACIENTE: Tomo losartana.'),/dose não dita/);assert.equal(f({medicacoes:'Losartana 50 mg'},'PACIENTE: Tomo losartana cinquenta de manhã.'),'');assert.match(f({meta_idade_anos:'45'},'PACIENTE: Oi.'),/idade não dita/);assert.match(f({hda:'Dor à direita.'},'PACIENTE: Dor.'),/lado não dito/)});
test('alergia dita não pode sumir',()=>assert.match(f({},'MÉDICO: Tem alergia?\nPACIENTE: Tenho a dipirona.'),/alergia respondida e não escrita/));
test('negativa inventada ou invertida gera aviso; a verdadeira não',()=>{const n=(h,a,t)=>negativas({...base,hda:h,alergias:a},t).join();
 assert.match(n('Nega falta de ar.','','MÉDICO: Falta de ar?\nPACIENTE: Um pouco.'),/ao contrário.*falta de ar/);assert.match(n('','Nega alergias','PACIENTE: Coceira.'),/inventada: alergia/);
 assert.equal(n('Nega febre e falta de ar.','Nega alergias','MÉDICO: Febre?\nPACIENTE: Nem febre nem falta de ar.\nMÉDICO: Alergia?\nPACIENTE: Não.'),'')});
test('casos são inventados, de desenvolvimento e nunca para treino',()=>{for(const a of ['casos','casos-conferencia']){const c=JSON.parse(fs.readFileSync(new URL(`../tools/core-texto-local/${a}.json`,import.meta.url)));assert.equal(c.classe,'desenvolvimento');assert.match(c.origem,/nunca para treino/)}});
test('negativa de alergia sem ninguém falar em alergia é retirada, nunca vira afirmação',()=>{assert.equal(ajustar({...base,alergias:'Nega alergias'},'Estou rouco. Teve febre? Não.').alergias,'NÃO RELATADO NA CONSULTA');assert.equal(ajustar({...base,alergias:'Nega alergias'},'Tem alergia? Não.').alergias,'Nega alergias');assert.equal(ajustar({...base,alergias:'Dipirona'},'Tomei remédio.').alergias,'Dipirona');assert.equal(ajustar({...base,alergias:'Nega alergias'}).alergias,'Nega alergias')});
test('qualquer queixa dita e escrita como negada gera aviso, com ou sem falante',()=>{const n=(h,t)=>negativasLivres({...base,hda:h},t).join();
 assert.match(n('Refere nariz entupido. Nega dor no calcanhar.','Estou com o nariz entupido. Também estou com dor no calcanhar.'),/ao contrário.*calcanhar/);
 assert.match(n('Nega tontura e zumbido.','MÉDICO: Tem tontura?\nPACIENTE: Tenho sim.\nMÉDICO: E zumbido?\nPACIENTE: Não.'),/ao contrário.*tontura$/);
 assert.equal(n('Nega dor lombar, tontura e zumbido.','Tem dor lombar? Não. Tontura? Nunca. Não tenho zumbido.'),'');
 assert.equal(n('Nega trauma. Sem demais queixas.','Bateu em algum lugar? Não.'),'')});
