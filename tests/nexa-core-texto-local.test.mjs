// Regras fixas e travas do Core para escrever sem OpenAI. Não chama modelo nem rede.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {ajustar,revisar,negativas} from '../tools/core-texto-local/ajustar.mjs';
const base={queixa_principal:'',hda:'',comorbidades:'',antecedentes:'',medicacoes:'',alergias:'NÃO RELATADO NA CONSULTA',meta_sexo:'',meta_idade_anos:''},f=(x,t)=>revisar({...base,...x},t).join(' | ');
test('regras fixas: frase final e tempo, sem repetir nem criar fato',()=>{const r=ajustar({...base,hda:'Paciente refere tosse desde a semana passada. Nega demais queixas'});assert.equal(r.hda,'Paciente refere tosse há cerca de 7 dias. Sem demais queixas.');assert.equal(ajustar(r).hda,r.hda);assert.equal(ajustar(base).hda,'')});
test('dose, idade e lado que ninguém disse geram aviso',()=>{assert.match(f({medicacoes:'Losartana 50 mg'},'PACIENTE: Tomo losartana.'),/dose não dita/);assert.equal(f({medicacoes:'Losartana 50 mg'},'PACIENTE: Tomo losartana cinquenta de manhã.'),'');assert.match(f({meta_idade_anos:'45'},'PACIENTE: Oi.'),/idade não dita/);assert.match(f({hda:'Dor à direita.'},'PACIENTE: Dor.'),/lado não dito/)});
test('alergia dita não pode sumir',()=>assert.match(f({},'MÉDICO: Tem alergia?\nPACIENTE: Tenho a dipirona.'),/alergia respondida e não escrita/));
test('negativa inventada ou invertida gera aviso; a verdadeira não',()=>{const n=(h,a,t)=>negativas({...base,hda:h,alergias:a},t).join();
 assert.match(n('Nega falta de ar.','','MÉDICO: Falta de ar?\nPACIENTE: Um pouco.'),/ao contrário.*falta de ar/);assert.match(n('','Nega alergias','PACIENTE: Coceira.'),/inventada: alergia/);
 assert.equal(n('Nega febre e falta de ar.','Nega alergias','MÉDICO: Febre?\nPACIENTE: Nem febre nem falta de ar.\nMÉDICO: Alergia?\nPACIENTE: Não.'),'')});
test('casos são inventados, de desenvolvimento e nunca para treino',()=>{for(const a of ['casos','casos-conferencia']){const c=JSON.parse(fs.readFileSync(new URL(`../tools/core-texto-local/${a}.json`,import.meta.url)));assert.equal(c.classe,'desenvolvimento');assert.match(c.origem,/nunca para treino/)}});
