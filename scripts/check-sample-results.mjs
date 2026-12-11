import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lessons} from '../src/learning-notes.js';
import {findSampleResults} from '../src/sample-results.js';
import {explainCode} from '../src/code-analysis.js';
import {renderReader} from '../src/code-reader.js';

const entries = JSON.parse(readFileSync(new URL('../data/entries.json',import.meta.url),'utf8'));
for (const entry of entries) {
  for (const code of [entry.code,entry.code.replaceAll('\n','\r\n')+'\r\n']) {
    assert.ok(findSampleResults(code,entries).some(reference=>reference.output===entry.output&&reference.input===entry.input),entry.name);
  }
}
for (const [name,lesson] of Object.entries(lessons)) {
  assert.ok(findSampleResults(lesson[1],entries).some(reference=>reference.output===lesson[2]),name);
}
assert.deepEqual(findSampleResults('',entries),[]);
assert.deepEqual(findSampleResults('print(978623)',entries),[]);
const fixture=[{id:'custom',name:'文字列',code:'print("a  b")',output:'a  b',input:''}];
assert.deepEqual(findSampleResults('print("a b")',fixture),[]);
assert.deepEqual(findSampleResults('if True:\nprint("a  b")',fixture),[]);
assert.deepEqual(findSampleResults('print("a  b") # changed',fixture),[]);
assert.equal(findSampleResults('print("a  b")',fixture)[0].output,'a  b');
const controls=new Map();
const control=selector=>{
  if(!controls.has(selector))controls.set(selector,{value:'',textContent:'',disabled:false,focus(){},select(){}});
  return controls.get(selector);
};
const form={isConnected:true,querySelector:control};
const result={innerHTML:'',replaceChildren(){this.innerHTML='';},querySelector(){return {focus(){}};}};
const root={innerHTML:'',querySelector:selector=>selector==='form'?form:selector==='#reader-result'?result:null};
async function submit(code) {
  renderReader(root,entries,()=>{});
  control('textarea').value=code;
  control('textarea').oninput();
  await form.onsubmit({preventDefault(){}});
  assert.equal(control('[role=alert]').textContent,'');
  return result.innerHTML;
}
for (const name of ['any()','all()','str.split()','random.randint()','input()']) {
  const entry=entries.find(entry=>entry.name===name);
  const html=await submit(entry.code);
  assert.match(html,/辞書の例題で確認した実行結果/);
  assert.ok(!html.includes('ここでは断定できません'),name);
  if(entry.input)assert.ok(html.includes(entry.input));
}
assert.match(await submit(lessons['input()'][1]),/入力した文字も含めた実行例/);
const modified=entries.find(entry=>entry.name==='any()').code.replace('12','15');
assert.equal(findSampleResults(modified,entries).length,0);
assert.match(await submit(modified),/ここでは断定できません/);
assert.match(await submit('print(1/0)'),/ZeroDivisionError/);
assert.match(await submit('print(978623)'),/表示される答え/);
assert.equal(explainCode('print(978623)').prediction.output,'978623\n');
console.log(entries.length+' dictionary examples and '+Object.keys(lessons).length+' beginner examples match. Rendering, input conditions and edited-code fallback verified.');
