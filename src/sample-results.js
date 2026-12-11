import { lessons } from './learning-notes.js';

// Preserve indentation, literals and comments. Only line endings and final
// newlines differ naturally between copying and pasting the same example.
const normalizedCode = code => code.replace(/\r\n?/g,'\n').replace(/\n+$/,'');

export function findSampleResults(code, entries) {
  const target = normalizedCode(code);
  if (!target.trim()) return [];
  const matches = entries
    .filter(entry=>typeof entry.code==='string' && normalizedCode(entry.code)===target)
    .map(entry=>({name:entry.name,id:entry.id,output:entry.output,input:entry.input||'',includesInput:false}));
  for (const [name,lesson] of Object.entries(lessons)) {
    if (normalizedCode(lesson[1])===target) {
      matches.push({name:'はじめての人へ · '+name,output:lesson[2],input:lesson[4]||'',includesInput:!!lesson[4]});
    }
  }
  const displayed = new Set();
  return matches.filter(reference=>{
    const key = JSON.stringify([reference.output,reference.input,reference.includesInput]);
    if (displayed.has(key)) return false;
    displayed.add(key);
    return true;
  });
}
