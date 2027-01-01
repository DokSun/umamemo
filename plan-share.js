'use strict';
// UMA1 is stable across both servers and builds. A code contains only one plan.
const PlanShare=(()=>{
 const actions=[null,'speed','stamina','power','guts','wisdom','rest','outing','race','pr','island_train','friend_outing','camp_rest','train','clinic','other'];
 const alphabet='0123456789abcdef';
 const years=SCHEDULE_YEAR_ORDER;
 function pack({name,schedule:s}){
  const turns=years.flatMap(y=>s.turns[y]).map(a=>alphabet[actions.indexOf(a)]).join('');
  if(turns.length!==72)throw Error('지원하지 않는 행동이 있습니다.');
  return [name,s.character,s.scenario,s.year,turns,s.selectedRaces,scheduleOnsenData(s).events];
 }
 function encode(plan){
  const bytes=new TextEncoder().encode(JSON.stringify(pack(plan)));
  return 'UMA1.'+btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 }
 function decode(input){
  const code=input.replace(/\s/g,'');
  if(code.length>60000||!/^UMA1\.[a-zA-Z0-9_-]+$/.test(code))throw Error();
  const payload=atob(code.slice(5).replaceAll('-','+').replaceAll('_','/'));
  const raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(payload,c=>c.charCodeAt(0))));
  if(!Array.isArray(raw)||raw.length!==7)throw Error();
  const [name,character,scenario,year,line,selectedRaces,events]=raw;
  if(typeof name!=='string'||!name.trim()||name.length>80||typeof character!=='string'||character.length>60||
     typeof scenario!=='string'||!Object.hasOwn(SCHEDULE_SCENARIO_ACTIONS,scenario)||!years.includes(year)||
     typeof line!=='string'||!/^[0-9a-f]{72}$/.test(line))throw Error();
  for(const dict of [selectedRaces,events]){
   if(!dict||typeof dict!=='object'||Array.isArray(dict)||Object.keys(dict).length>72)throw Error();
  }
  const turns=Object.fromEntries(years.map((y,n)=>[y,[...line.slice(n*24,n*24+24)].map(c=>actions[alphabet.indexOf(c)])]));
  const schedule=normalizeSchedule({character,scenario,year,turns,selectedRaces,scenarioEvents:events});
  const plan={name,schedule};
  // Reject any payload whose values the normalizer had to drop or repair.
  if(JSON.stringify(pack(plan))!==JSON.stringify(raw))throw Error();
  return plan;
 }
 const modal=$('plan-share'),field=$('plan-code'),shot=$('plan-shot'),download=$('plan-download');
 function open(mode,value=''){
  const importing=mode==='import',image=mode==='image';
  $('plan-share-title').textContent=image?'육성 계획 스크린샷':importing?'계획 코드 불러오기':'육성 계획 코드';
  $('plan-share-help').textContent=image?'세 연도의 전체 일정을 한 장의 이미지로 저장합니다.':importing?'코드를 붙여넣고 일정을 확인한 뒤 계획 저장을 누르세요. 기존 계획과 육성 기록은 유지됩니다.':'아래 코드를 복사해 공유하세요. 받는 사람은 육성 계획에서 코드 불러오기를 선택하면 됩니다.';
  $('plan-share-error').textContent='';
  field.hidden=image;field.value=value;field.readOnly=!importing;
  $('plan-read').hidden=!importing;
  shot.hidden=download.hidden=!image;
  modal.showModal();
  if(!image){field.focus();field.select()}
 }
 $('plan-import').addEventListener('click',()=>open('import'));
 $('plan-share-close').addEventListener('click',()=>modal.close());
 modal.addEventListener('close',()=>{
  if(shot.src)URL.revokeObjectURL(shot.src);
  shot.removeAttribute('src');download.removeAttribute('href');field.value='';
 });
 $('plan-read').addEventListener('click',()=>{
  const error=$('plan-share-error');
  if(schedulePlans.length>=50){error.textContent='계획은 최대 50개까지 저장할 수 있습니다.';return}
  let plan;
  try{plan=decode(field.value)}
  catch{error.textContent='계획 코드를 읽을 수 없습니다. 전체 코드를 다시 붙여넣어 주세요.';field.focus();return}
  modal.close();
  scheduleBeginPlanEdit(null,plan.schedule);
  scheduleCurrent.year=plan.schedule.year;
  $('schedule-plan-name').value=plan.name;
  $('schedule-plan-name').dispatchEvent(new Event('input',{bubbles:true}));
  renderSchedule();
 });
 $('plan-preview').addEventListener('click',async e=>{
  const button=e.target.closest('#plan-copy,#plan-capture');
  if(!button)return;
  const plan=schedulePlans.find(p=>p.id===planPreviewId);
  if(!plan)return;
  if(button.id==='plan-copy'){
   const code=encode(plan);
   try{await navigator.clipboard.writeText(code);toast('육성 계획 코드를 복사했습니다.')}
   catch{open('copy',code)}
   return;
  }
  button.disabled=true;button.textContent='이미지 생성 중…';
  try{
   const blob=await screenshot(plan);
   if(!button.isConnected||$('plan-panel').hidden||modal.open)return;
   shot.src=download.href=URL.createObjectURL(blob);
   download.download=(plan.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_')||'육성 계획')+'.png';
   open('image');
  }catch(err){console.error(err);toast('이미지를 만들지 못했습니다. 다시 시도해 주세요.')}
  finally{button.disabled=false;button.textContent='스크린샷'}
 });
 // Render every year independently of the preview's responsive tabs. Use local
 // artwork and Korean race labels so a cross-origin banner cannot block export.
 async function screenshot(plan){
  const s=plan.schedule,available=scheduleAvailableActions(s.scenario);
  const sprite='./assets/type-icons.webp',digSprite='./assets/ui/onsen-excavations.webp';
  const files=new Set([sprite]);
  if(s.scenario==='onsen')files.add(digSprite);
  for(const a of years.flatMap(y=>s.turns[y]))if(available[a]?.image)files.add(available[a].image);
  const images=new Map();
  await Promise.all([...files].map(async file=>{
   const img=new Image();img.src=file;
   try{await img.decode();images.set(file,img)}catch{/* Labels remain readable without artwork. */}
  }));
  const canvas=document.createElement('canvas');
  canvas.width=2400;canvas.height=1700;
  const ctx=canvas.getContext('2d');ctx.scale(2,2);ctx.textBaseline='middle';
  function box(x,y,w,h,r,color){
   ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function text(value,x,y,size,color,width,align='center',weight=600){
   ctx.fillStyle=color;ctx.textAlign=align;
   ctx.font=weight+' '+size+'px "Noto Sans CJK KR","Malgun Gothic","Apple Color Emoji","Segoe UI Emoji",sans-serif';
   ctx.fillText(value,x,y,width);
  }
  function tile(file,index,count,x,y,size){
   const img=images.get(file);if(!img)return;
   const w=img.naturalWidth/count;
   ctx.drawImage(img,w*index,0,w,img.naturalHeight,x-size/2,y-size/2,size,size);
  }
  box(0,0,1200,850,0,'#101d30');
  text(plan.name,27,37,26,'#f5f9ff',1020,'left',800);
  text('우마 메모',1172,37,17,'#80e6c4',120,'right');
  text(scheduleCharacterLabel(s.character)+'  ·  '+scheduleScenarioLabel(s.scenario),28,72,16,'#b6cee4',1130,'left');
  years.forEach((year,n)=>{
   const left=20+n*390;
   box(left,100,380,728,14,'#1a2c43');
   text(SCHEDULE_YEAR_KO[year],left+16,124,17,'#8ce2ca',220,'left',800);
   text((n*24+1)+' – '+(n+1)*24+'턴',left+364,124,13,'#b2c8de',120,'right');
   s.turns[year].forEach((a,i)=>{
    const x=left+10+i%4*91,y=147+Math.floor(i/4)*112,cx=x+43;
    const goal=scheduleGoalAt(year,i,s),locked=scheduleGoalRequiresRace(goal);
    const action=available[a]||LEGACY_SCHEDULE_ACTIONS[a];
    const race=goal?.o.find(o=>o.rid)||goal?.o[0];
    const selected=s.selectedRaces[scheduleTurnEventKey(year,i)];
    const label=locked?scheduleGoalName(race):a==='race'&&selected?(scheduleRaceKoNames[selected]||selected):action?.label||'';
    box(x,y,87,106,8,locked?'#56422c':action?'#2b425d':'#20344c');
    text((1+(i>>1))+'월 '+(i%2?'후반':'전반'),cx,y+14,12,'#d2dfee',78);
    if(locked)text('목표 레이스',cx,y+46,13,'#ffdb82',77);
    else if(action?.typeIcon)tile(sprite,actions.indexOf(a)-1,7,cx,y+46,34);
    else if(action?.image){
     const img=images.get(action.image);
     if(img){
      const scale=Math.min(70/img.naturalWidth,34/img.naturalHeight);
      const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
      ctx.drawImage(img,cx-w/2,y+46-h/2,w,h);
     }
    }else if(!action)text('—',cx,y+47,15,'#6f8ba7',70);
    text(label,cx,y+76,13,locked?'#ffe8b9':'#fff',80);
    if(goal&&!locked)text('기한',x+72,y+30,10,'#ffda86',23);
    if(s.scenario==='onsen'){
     const dig=scheduleOnsenEvents(year,i,s).find(id=>SCHEDULE_ONSEN_DIGS[id]);
     const ticket=scheduleOnsenTicketStatus(year,i,s);
     if(dig)tile(digSprite,SCHEDULE_ONSEN_DIGS[dig].spriteIndex,9,x+14,y+94,19);
     if(ticket.turn)text((ticket.superRecovery?'초회복 ':'회복 ')+ticket.turn,x+80,y+94,11,ticket.superRecovery?'#ffda69':'#9ae5fa',55,'right');
    }
   });
  });
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG')),'image/png'));
 }
 return {encode,decode,screenshot};
})();
