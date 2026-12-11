import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdir} from 'node:fs/promises';
const root=fileURLToPath(new URL('../',import.meta.url));
await mkdir(root+'assets',{recursive:true});
await build({entryPoints:[root+'src/code-reader.js'],bundle:true,format:'esm',target:'es2022',legalComments:'eof',minify:true,outfile:root+'assets/code-reader.js'});
console.log('assets/code-reader.js を更新しました。公開用ファイルは準備できています。');
