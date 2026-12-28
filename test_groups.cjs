// Run with Playwright and the translator on 8766. Uses no microphone or paid APIs.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
  const browser=await chromium.launch()
  try {
    const page=await browser.newPage()
    await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:8766/')
    const output=await page.evaluate(async()=>{
      const calls=[]
      const s=active={provider:'openai',contextLimit:5,trace:'0123456789abcdef',
        begin:performance.now(),seq:0,peak:0,last:0,history:[],jobs:[],audio:[],
        recognizing:false,translating:0,gaps:0}
      window.fetch=async(path,opts)=>{
        if(path==='/diagnostics')return
        const id=Number(opts.headers['X-Segment'])
        if(path==='/speech')return {ok:true,json:()=>({text:'part'+id})}
        const body=JSON.parse(opts.body)
        calls.push(body)
        if(id===1 && !body.following) return {ok:false,status:422,json:()=>({detail:'uncertain'})}
        return {ok:true,json:()=>({text:'EN '+body.text})}
      }
      async function add(ms) {
        receive(s,{event:'pause',audio:new Int16Array(ms*16)})
        await new Promise(resolve=>setTimeout(resolve,10))
      }
      await add(1200)
      const first=[calls.length,document.querySelector('.falam').textContent]
      await add(1500)
      await add(1700)
      await add(4500)
      await add(850)
      release(s)
      await new Promise(resolve=>setTimeout(resolve,20))
      return {first,calls,gaps:s.gaps,remaining:pending(s),
        captions:[...document.querySelectorAll('.english')].map(el=>el.textContent)}
    })
    assert.deepEqual(output.first,[0,'part1'])
    assert.deepEqual(output.calls.map(c=>c.text),['part1 part2 part3','part4','part1 part2 part3','part5'])
    assert.equal(output.calls[2].following,'part4')
    assert.deepEqual(output.calls[3].context,['part1 part2 part3','part4'])
    assert.deepEqual(output.captions,['EN part1 part2 part3','EN part4','EN part5'])
    assert.equal(output.gaps+output.remaining,0)
    console.log('Immediate source text, grouping, single recovery, context and final flush passed')
  } finally { await browser.close() }
})()
