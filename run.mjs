import {chromium} from '@playwright/test'
const b=await chromium.launch()
const c=await b.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'})
await c.route('**/*',r=>r.request().url().includes('/__prototype/')?r.fulfill({json:{}}):r.request().url().startsWith('http://127.0.0.1:5284/')?r.continue():r.abort())
const p=await c.newPage(), go=async path=>p.goto('http://127.0.0.1:5284'+path,{waitUntil:'networkidle'}), info=async()=>console.log((await p.locator('body').innerText()).slice(0,850)),btn=n=>p.getByRole('button',{name:n,exact:true}),shot=async(n,page=p)=>{await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:n+'.png',animations:'disabled'})}
p.setDefaultTimeout(3000)
try {await eval('(async()=>{'+process.argv[2]+'})()')} finally{await b.close()}
