import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('public/wasm',{recursive:true});
for (const f of ['tfjs-backend-wasm.wasm','tfjs-backend-wasm-simd.wasm','tfjs-backend-wasm-threaded-simd.wasm']) await copyFile(`node_modules/@tensorflow/tfjs-backend-wasm/dist/${f}`,`public/wasm/${f}`);
