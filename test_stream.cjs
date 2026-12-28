const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
const browser=await chromium.launch()
try{
const page=await browser.newPage()
await page.goto('http://127.0.0.1:8765/')
const metrics=await page.evaluate(async()=>{
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 let maxContext=0, errors=0, drops=0
 window.fetch=async(path,opts)=>{
   if(path==='/diagnostics'){
    const e=JSON.parse(opts.body).event
    if(e.endsWith('_drop'))drops++
    return
   }
   const id=Number(opts.headers['X-Segment'])
   if(path==='/speech')return {ok:true,json:()=>({text:'line '+id})}
   const {context,text}=JSON.parse(opts.body)
   if(context.length>3||context.length && context.at(-1)!=='line '+(id-1))errors++
   maxContext=Math.max(maxContext,context.length)
   if(id%3===1)await wait(1)
   return {ok:true,json:()=>({text:'EN '+text})}
 }
 const s=active={provider:'openai',trace:'0123456789abcdef',begin:performance.now(),seq:0,peak:0,last:0,history:[],jobs:[],audio:[],recognizing:false,translating:0,gaps:0}
 const segment=()=>receive(s,{event:'limit',audio:new Int16Array(128000)})
 for(let i=0;i<1350;i++){
  segment()
  while(pending(s)>=3)await wait(1)
 }
 while(pending(s))await wait(2)
 const articles=[...document.querySelectorAll('article')]
 const ordered=articles.every((a,i)=>a.querySelector('.english').textContent==='EN line '+(1251+i))
 const normalDrops=drops
 for(let i=0;i<50;i++)segment()
 const queued=s.audio.length
 while(pending(s))await wait(2)
 return {ordered,maxContext,errors,normalDrops,drops,queued,rows:articles.length}
})
console.log(metrics)
assert.ok(metrics.ordered && metrics.maxContext===3 && !metrics.errors && !metrics.normalDrops && metrics.drops>0 && metrics.queued===12 && metrics.rows===100)
}finally{await browser.close()}
})()
