// Regras de escrita da HDA decididas pelo proprietário em 27/12/2026. Confere a instrução enviada à IA; a resposta da IA só se confere em consulta real de teste.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path')
const s=fs.readFileSync(path.join(__dirname,'../supabase/functions/process-consultation/index.ts'),'utf8')
test('HDA sempre termina com "Sem demais queixas."',()=>{assert.match(s,/A ÚLTIMA FRASE DA HDA deve ser obrigatoriamente:\s+No modo normal:\s+"Sem demais queixas\."/);assert.doesNotMatch(s,/somente\s+quando houver confirmação explícita/)})
test('semana, mês e ano passados viram tempo decorrido; horas ficam em horas',()=>{for(const r of [/"semana passada": "há cerca de 7 dias"/,/"mês passado": "há cerca de 30 dias"/,/"ano passado": "há cerca de 1 ano"/,/"há 6 horas" permanece/])assert.match(s,r)})
test('medicação que o paciente não toma não é escrita',()=>assert.match(s,/disse não tomar, ou que é de outra pessoa, simplesmente não é escrito neste campo/))
test('cirurgia antiga é antecedente e não entra na HDA',()=>assert.match(s,/Cirurgia, procedimento, internação ou trauma antigo é sempre ANTECEDENTE/))
test('caixa alta ou normal segue a preferência, sem regra fixa',()=>assert.doesNotMatch(s,/Use caixa alta em HDA|Redija a HDA em letras maiúsculas/))
