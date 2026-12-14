import {mkdir,readFile,writeFile,cp,readdir} from 'node:fs/promises';
const files={'/practice.pdf':['practice.pdf','application/pdf'],'/':['home.html','text/html; charset=utf-8'],
'/home-motion.js':['home-motion.js','text/javascript'],
'/language.js':['language.js','text/javascript'],'/home.js':['home.js','text/javascript'],'/home.css':['home.css','text/css'],
'/campus.webp':['campus.webp','image/webp'],'/brand.svg':['brand.svg','image/svg+xml'],
'/lato.woff':['lato.woff','font/woff'],'/lato-bold.woff':['lato-bold.woff','font/woff'],
'/lora.woff':['lora.woff','font/woff'],'/lora-i.woff':['lora-i.woff','font/woff'],
'/school.js':['school.js','text/javascript'],'/demo':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript'],'/app.css':['app.css','text/css'],'/schoolbooks.webp':['schoolbooks.webp','image/webp'],'/sans.woff':['sans.woff','font/woff'],'/bold.woff':['bold.woff','font/woff'],'/favicon.svg':['favicon.svg','image/svg+xml']};
const {sourceZip}=await import('./source-zip.mjs');
const assets={'/ClassUpdate-v0.4.1.zip':{type:'application/zip',base64:true,body:(await sourceZip()).toString('base64')}};
for(const [path,[file,type]] of Object.entries(files)){const bytes=await readFile('web/'+file);const binary=type.startsWith('font')||type==='image/webp'||type==='application/pdf';assets[path]={type,body:bytes.toString(binary?'base64':'utf8'),base64:binary};}
assets['/motion-runtime.js']={type:'text/javascript',body:await readFile('vendor/animation/runtime.mjs','utf8')};
assets['/home.css'].body=await readFile('vendor/animation/scroll.css','utf8')+'\n'+assets['/home.css'].body;
const qr={};for(const filename of await readdir('vendor/qr')){if(filename.endsWith('.js'))qr[filename.slice(0,-3)]=await readFile('vendor/qr/'+filename,'utf8');}
assets['/qr.js']={type:'text/javascript',body:'(()=>{const f={'+Object.entries(qr).map(([k,v])=>JSON.stringify(k)+':(module,require)=>{'+v+'\n}').join(',')+'};const cache={};function load(k){k=k.replace(/^.\\//,"");if(cache[k])return cache[k].exports;const m=cache[k]={exports:{}};f[k](m,load);return m.exports;}window.ClassQR=load("index");})();'};
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js','const assets='+JSON.stringify(assets)+';\n'+await readFile('src/model.js','utf8')+'\n'+(await Promise.all(['identity','purchases','schools','schedule','worker'].map(file=>readFile('src/'+file+'.js','utf8')))).join('\n'));
await cp('.openai/hosting.json','dist/.openai/hosting.json');await cp('drizzle','dist/drizzle',{recursive:true});
