// node cdp.mjs job.json : [{html,out,w,h,scale,pdf?}]  một Chrome, nhiều tab song song
import { spawn } from 'node:child_process'; import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const jobs=JSON.parse(readFileSync(process.argv[2])); const port=9400+Math.floor(Math.random()*400);
const ch=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new',`--remote-debugging-port=${port}`,`--user-data-dir=${mkdtempSync(join(tmpdir(),'rao-'))}`,'--no-first-run','--disable-gpu','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--hide-scrollbars','--allow-file-access-from-files','about:blank'],{stdio:'ignore'});
const sleep=m=>new Promise(r=>setTimeout(r,m)); let v; for(let i=0;i<60&&!v;i++){await sleep(200);try{v=await(await fetch(`http://127.0.0.1:${port}/json/version`)).json()}catch{}}
async function run(j){ const t=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json(); const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r));
 let id=0;const p=new Map(),ev=new Map(); ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id){p.get(m.id)(m);p.delete(m.id)} else if(ev.has(m.method)){ev.get(m.method)();ev.delete(m.method)}});
 const s=(method,params={})=>new Promise(r=>{const i=++id;p.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
 await s('Page.enable'); await s('Page.bringToFront'); await s('Emulation.setDeviceMetricsOverride',{width:j.w,height:j.h,deviceScaleFactor:j.scale||1,mobile:false});
 const L=new Promise(r=>ev.set('Page.loadEventFired',r)); await s('Page.navigate',{url:'file://'+process.cwd()+'/'+j.html}); await L;
 const f=await s('Runtime.evaluate',{expression:'document.fonts.ready.then(()=>[...document.fonts].filter(f=>f.status=="error").length)',awaitPromise:true,returnByValue:true}); await sleep(150);
 if(j.pdf){const r=await s('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,marginTop:0,marginBottom:0,marginLeft:0,marginRight:0}); writeFileSync(j.pdf,Buffer.from(r.result.data,'base64'))}
 if(j.out){const r=await s('Page.captureScreenshot',{format:j.jpg?'jpeg':'png',...(j.jpg?{quality:j.jpg}:{}),captureBeyondViewport:false,...(j.clip?{clip:{...j.clip,scale:1}}:{})}); writeFileSync(j.out,Buffer.from(r.result.data,'base64'))}
 console.log(j.out||j.pdf,'font lỗi:',f.result?.result?.value); ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`) }
const lim=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(new Error('quá giờ')),ms))]); let bad=0;
for(const j of jobs){ let ok=false; for(let k=0;k<2&&!ok;k++) try{await lim(run(j),25000);ok=true}catch(e){console.log('thử lại',j.html,e.message)} if(!ok){bad++;console.log('HỎNG',j.html)} }
ch.kill(); process.exit(bad?1:0);
