// node render.mjs tag shot w h spp frames [f0 f1]
import http from 'node:http';import fs from 'node:fs';import{spawn}from'node:child_process';import path from'node:path';
const[tag,shot,w,h,spp,n,f0=0,f1=n]=process.argv.slice(2);const dir=import.meta.dirname;let ch;fs.mkdirSync(path.join(dir,'out'),{recursive:true});
const s=http.createServer((q,r)=>{const b=[];q.on('data',d=>b.push(d));q.on('end',()=>{const d=Buffer.concat(b);
if(q.url=='/log')console.log(d.toString().slice(0,3000));if(q.url.startsWith('/f?n='))fs.writeFileSync(path.join(dir,'out',path.basename(q.url.slice(5))+'.png'),d);
r.setHeader('content-type','text/html');r.end(q.url.startsWith('/?')?fs.readFileSync(path.join(dir,'index.html')):'');if(q.url=='/done'){ch.kill();s.close();setTimeout(()=>process.exit(0),300)}})});
s.listen(0,'127.0.0.1',()=>{const u=`http://127.0.0.1:${s.address().port}/?shot=${shot}&w=${w}&h=${h}&spp=${spp}&n=${n}&f0=${f0}&f1=${f1}&tag=${tag}`;
ch=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--use-angle='+(process.env.ANGLE||'gl'),'--ignore-gpu-blocklist','--no-first-run','--disable-background-timer-throttling','--user-data-dir='+path.join(dir,'prof'+tag),u],{stdio:'ignore'})});
