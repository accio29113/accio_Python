import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const entries=JSON.parse(read('data/entries.json'));
assert.equal(entries.length,302);
assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
for(const entry of entries){
 assert.ok(entry.name&&entry.code,entry.id);
 assert.ok(Array.isArray(entry.related));
 for(const id of entry.related)assert.ok(entries.some(e=>e.id===id),id);
 assert.ok(!('revision' in entry)&&!('status' in entry));
}
const html=read('index.html'),app=read('app.js');
assert.ok(!/\/api\/|signin-with-chatgpt|#admin|adminRows|function editor/.test(html+app));
assert.ok(!/https?:\/\//.test(html.match(/<img[^>]+>/)[0]));
assert.ok(html.includes('target="_blank" rel="noopener noreferrer"'));
assert.ok(app.includes('credentials: \'omit\''));
assert.ok(app.includes("new URL('.', import.meta.url).pathname"));
assert.ok(app.includes('data-clear-favorites'));
assert.ok(!/localStorage\.(setItem|getItem)\([^)]*(code|query|history)/i.test(app));
for (const path of ['assets/accio-favicon.png','assets/python-logo.svg','assets/code-reader.js','src/learning-notes.js','.nojekyll'])assert.ok(existsSync(new URL('../'+path,import.meta.url)),path);
for(const path of ['src/code-reader.js','src/code-analysis.js','src/output-analysis.js','src/sample-results.js']){
 assert.ok(!/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|eval|Function)\s*\(/.test(read(path)),path);
 assert.ok(!/localStorage|sessionStorage/.test(read(path)),path);
}
for(const ref of [...html.matchAll(/(?:src|href)="(\.\/[^"#]+)"/g)].map(m=>m[1]))assert.ok(existsSync(new URL('../'+ref,import.meta.url)),ref);
console.log('302 public entries, static paths, no server/admin dependency, and browser-local code privacy verified.');
