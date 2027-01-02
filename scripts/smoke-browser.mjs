import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
const root=resolve(process.argv[2]||'.'),port=4173;
const server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1','--directory',root],{stdio:'ignore'});
let browser;
try{
 let ready=false;
 for(let i=0;i<40;i++){
  try{if((await fetch('http://127.0.0.1:'+port+'/')).ok){ready=true;break}}catch(e){}
  await delay(150);
 }
 if(!ready)throw new Error('Local server failed');
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
 await page.locator('#slots > *').first().waitFor({timeout:20000});
 if((await page.locator('#slots > *').count())!==6)throw new Error('Expected 6 support slots');
 await page.locator('#tool-menu-toggle').click();
 await page.locator('#tool-menu-list [data-tool="schedule"]').click();
 await page.locator('#schedule-grid .schedule-cell').first().waitFor({timeout:20000});
 if((await page.locator('#schedule-grid .schedule-cell').count())!==78)throw new Error('Expected 72 regular turns and 6 URA turns');
 const banners=await page.locator('#schedule-grid [data-period="ura"] img.schedule-race-banner').evaluateAll(images=>images.map(i=>i.dataset.raceId));
 if(banners.join(',')!=='9020,9010,9001')throw new Error('Unexpected URA banners: '+banners);
 if(!(await page.locator('#reset[data-targets="counter,schedule"]').isVisible()))throw new Error('Combined reset is hidden in split mode');
 await page.locator('#tool-menu-toggle').click();
 await page.locator('#tool-menu-list [data-tool="plan"]').click();
 await page.locator('#plan-create-new').click();
 if(!(await page.locator('#schedule-plan-edit-cancel').isVisible()))throw new Error('Plan editing did not open');
 await page.locator('#schedule-edit-settings-open').click();
 await page.locator('#plan-edit-scenario').selectOption('no_ura');
 if((await page.locator('#schedule-grid .schedule-cell').count())!==72)throw new Error('Expected 72 turns without URA');
 await page.locator('#schedule-plan-edit-cancel').click();
 if(errors.length)throw new Error('Browser JavaScript errors: '+errors.join('; '));
 console.log('PASS: browser startup, counters, schedule and plans');
}finally{if(browser)await browser.close();server.kill()}
