// A small LevelDB reader: tables (.ldb) and the write-ahead log (.log). Runs in a browser as well.
import fs from "node:fs"; import { inflateSync, inflateRawSync } from "node:zlib";
const varint=(b,p)=>{let r=0,s=0,c;do{c=b[p.i++];r+=(c&127)*2**s;s+=7}while(c&128);return r};
const td=new TextDecoder("latin1");
const block=(b,off,size)=>{const raw=b.subarray(off,off+size),t=b[off+size];return t===0?raw:t===2?inflateSync(raw):t===4?inflateRawSync(raw):(()=>{throw Error("compression "+t)})()};
const entries=d=>{const v=new DataView(d.buffer,d.byteOffset,d.length),n=v.getUint32(d.length-4,true),end=d.length-4-4*n,p={i:0},out=[];let key=Buffer.alloc(0);
 while(p.i<end){const s=varint(d,p),u=varint(d,p),l=varint(d,p);key=Buffer.concat([key.subarray(0,s),d.subarray(p.i,p.i+u)]);p.i+=u;out.push([key,d.subarray(p.i,p.i+l)]);p.i+=l}return out};
const found=new Map();
const put=(key,seq,type,value)=>{const k=td.decode(key),o=found.get(k);if(!o||o.seq<seq)found.set(k,{seq,value:type?value:undefined})};
const dir=process.argv[2];
for(const f of fs.readdirSync(dir)){const b=fs.readFileSync(dir+"/"+f);
 if(/\.(ldb|sst)$/.test(f)){const foot={i:b.length-48};varint(b,foot);varint(b,foot);const io=varint(b,foot),is=varint(b,foot);
  for(const[,h]of entries(block(b,io,is))){const p={i:0},o=varint(h,p),s=varint(h,p);for(const[k,v]of entries(block(b,o,s))){const tag=k.readBigUInt64LE(k.length-8);put(k.subarray(0,-8),tag>>8n,Number(tag&255n),v)}}
 }else if(/\.log$/.test(f)){let pos=0,parts=[];const recs=[];while(pos+7<=b.length){const left=32768-pos%32768;if(left<7){pos+=left;continue}const len=b.readUInt16LE(pos+4),t=b[pos+6];if(!t&&!len){pos+=left;continue}const d=b.subarray(pos+7,pos+7+len);pos+=7+len;if(t===1)recs.push(d);else{if(t===2)parts=[];parts.push(d);if(t===4)recs.push(Buffer.concat(parts))}}
  for(const r of recs){let seq=r.readBigUInt64LE(0);const p={i:12};while(p.i<r.length){const t=r[p.i++],kl=varint(r,p),k=r.subarray(p.i,p.i+kl);p.i+=kl;let v;if(t){const vl=varint(r,p);v=r.subarray(p.i,p.i+vl);p.i+=vl}put(k,seq++,t,v)}}}}
console.log("keys",found.size,[...found.keys()].filter(k=>/^[\x20-\x7e]{4,}$/.test(k)).slice(0,40));
const dp=found.get("DynamicProperties");if(dp){const s=Buffer.from(dp.value).toString("utf8");console.log(dp.value.length);for(const m of s.matchAll(/tzgq:e1:[\w:]+/g))console.log(m[0],s.slice(m.index,m.index+260).replace(/[\x00-\x1f]/g,"·"))}
