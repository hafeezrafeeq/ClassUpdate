// Portable source download. Include only explicit source trees and metadata.
import {readdir,readFile} from 'node:fs/promises';
import {deflateRawSync,crc32} from 'node:zlib';
const rootFiles=['README.md','package.json','.env.example','.gitignore','.openai/hosting.json'];
async function walk(path){const files=[];for(const e of await readdir(path,{withFileTypes:true})){if(e.name.startsWith('.')||e.name==='__pycache__')continue;const p=path+'/'+e.name;if(e.isDirectory())files.push(...await walk(p));else if(e.isFile())files.push(p);}return files;}
export async function sourceZip(){
 const names=[...rootFiles];for(const dir of ['src','web','scripts','vendor','tests','drizzle','reference'])names.push(...await walk(dir));
 const local=[],central=[];let off=0;
 for(const n of names.sort()){const buf=await readFile(n),name=Buffer.from('classupdate/'+n),enc=deflateRawSync(buf),sum=crc32(buf);
  const head=Buffer.alloc(30);head.writeUInt32LE(0x04034b50);head.writeUInt16LE(20,4);head.writeUInt16LE(8,8);head.writeUInt16LE(33,12);head.writeUInt32LE(sum,14);head.writeUInt32LE(enc.length,18);head.writeUInt32LE(buf.length,22);head.writeUInt16LE(name.length,26);
  local.push(head,name,enc);const rec=Buffer.alloc(46);rec.writeUInt32LE(0x02014b50);rec.writeUInt16LE(20,4);head.copy(rec,6,4,28);rec.writeUInt32LE(off,42);central.push(rec,name);off+=head.length+name.length+enc.length;
 }
 const index=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(names.length,8);end.writeUInt16LE(names.length,10);end.writeUInt32LE(index.length,12);end.writeUInt32LE(off,16);return Buffer.concat([...local,index,end]);
}
