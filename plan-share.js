'use strict';
// UMA1 is stable across both servers and builds. A code contains only one plan.
const PlanShare=(()=>{
 // GameTora Korean race banners, grouped for on-demand same-origin PNG export.
 const scriptUrl=document.currentScript?.src;
 const packs=new Map();
 async function bannerData(id){
  const group=Math.floor(Number(id)/25);
  if(!packs.has(group)){
   const url=new URL('assets/race-banners/'+group+'.json',scriptUrl);
   packs.set(group,fetch(url,{signal:AbortSignal.timeout(10000)}).then(r=>{
    if(!r.ok)throw Error('Race banners '+r.status);
    return r.json();
   }).catch(()=>{packs.delete(group);return {}}));
  }
  const png=(await packs.get(group))[id];
  return png?'data:image/png;base64,'+png:null;
 }
 // If the external image cannot load, restore the local copy on the calendar too.
 document.addEventListener('error',async event=>{
  const img=event.target;
  if(!img.matches?.('img.schedule-race-banner[data-race-id]')||img.src.startsWith('data:'))return;
  const data=await bannerData(img.dataset.raceId);
  if(!data||!img.isConnected)return;
  img.src=data;
  img.hidden=false;
  img.nextElementSibling.hidden=true;
 },true);
 const actions=[null,'speed','stamina','power','guts','wisdom','rest','outing','race','pr','island_train','friend_outing','camp_rest','train','clinic','other'];
 const alphabet='0123456789abcdef';
 const years=SCHEDULE_YEAR_ORDER;
 function pack({name,schedule:s}){
  const turns=scheduleYears(s).flatMap(y=>s.turns[y]).map(a=>alphabet[actions.indexOf(a)]).join('');
  if(turns.length!==scheduleLength(s))throw Error('지원하지 않는 행동이 있습니다.');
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
     typeof line!=='string'||!/^(?:[0-9a-f]{72}|[0-9a-f]{78})$/.test(line))throw Error();
  for(const dict of [selectedRaces,events]){
   if(!dict||typeof dict!=='object'||Array.isArray(dict)||Object.keys(dict).length>78)throw Error();
  }
  // Older UMA1 codes end at senior December. Extend them with empty finals slots.
  if(line.length===72&&scenario!=='no_ura')raw[4]+='000000';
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
  $('plan-share-help').textContent=image?'미리보기의 전체 일정을 한 장의 이미지로 저장합니다.':importing?'코드를 붙여넣고 일정을 확인한 뒤 계획 저장을 누르세요. 기존 계획과 육성 기록은 유지됩니다.':'아래 코드를 복사해 공유하세요. 받는 사람은 육성 계획에서 코드 불러오기를 선택하면 됩니다.';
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
 // Export the same DOM used by the preview. Expand collapsed periods in a
 // temporary copy so the active tab, scroll position and saved plan stay intact.
 async function screenshot(){
  const preview=$('plan-preview');
  const copy=preview.cloneNode(true);
  copy.removeAttribute('id');
  copy.querySelectorAll('.plan-share-actions,.plan-preview-year-tabs').forEach(el=>el.remove());
  copy.querySelectorAll('.plan-preview-year').forEach(el=>el.style.display='block');
  copy.style.cssText='position:fixed;left:-20000px;top:0;pointer-events:none;box-sizing:border-box;width:'+preview.getBoundingClientRect().width+'px';
  const urls=new Map();
  function inline(url){
   if(!urls.has(url))urls.set(url,(async()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try{
     const r=await fetch(url,{credentials:'omit',signal:controller.signal});
     if(!r.ok)throw Error('Image '+r.status);
     const blob=await r.blob();
     return await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=reject;
      reader.readAsDataURL(blob);
     });
    }catch{return null}finally{clearTimeout(timer)}
   })());
   return urls.get(url);
  }
  await Promise.all([...copy.querySelectorAll('img')].map(async img=>{
   img.removeAttribute('onerror');img.removeAttribute('loading');
   const id=img.dataset.raceId;
   const data=(id&&await bannerData(id))||await inline(img.src);
   if(data){
    img.hidden=false;
    if(id&&img.nextElementSibling)img.nextElementSibling.hidden=true;
    img.src=data;
    return;
   }
   if(id)throw Error('Race banner '+id);
   img.remove();
  }));
  let width,height,xml;
  $('plan-panel').append(copy);
  try{
   await document.fonts.ready;
   const nodes=[copy,...copy.querySelectorAll('*')];
   const properties=('box-sizing display position top right bottom left z-index isolation width height min-width min-height max-width max-height '+
    'grid-template-columns grid-template-rows grid-column grid-row gap flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self justify-content justify-items '+
    'margin padding border border-radius box-shadow overflow opacity transform transform-origin object-fit object-position '+
    'background-color background-image background-size background-position background-repeat color font-family font-weight font-size line-height letter-spacing text-shadow text-align white-space word-break overflow-wrap text-overflow').split(' ');
   width=Math.ceil(copy.getBoundingClientRect().width);
   height=Math.ceil(copy.getBoundingClientRect().height);
   const styles=nodes.map(el=>{
    const css=getComputedStyle(el);
    return properties.map(key=>key+':'+css.getPropertyValue(key)).join(';');
   });
   const frozen=copy.cloneNode(true);
   const elements=[frozen,...frozen.querySelectorAll('*')];
   await Promise.all(elements.map(async(el,i)=>{
    el.style.cssText=styles[i];
    const bg=el.style.backgroundImage;
    const match=bg.match(/^url\(["']?(.+?)["']?\)$/);
    if(match){
     const data=await inline(match[1]);
     el.style.backgroundImage=data?'url("'+data+'")':'none';
    }
   }));
   Object.assign(frozen.style,{position:'static',inset:'auto',margin:'0'});
   xml=new XMLSerializer().serializeToString(frozen);
  }finally{copy.remove()}
  const scale=Math.min(2,8000/width,8000/height,Math.sqrt(15000000/(width*height)));
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+canvas.width+'" height="'+canvas.height+'" viewBox="0 0 '+width+' '+height+'"><foreignObject width="100%" height="100%">'+xml+'</foreignObject></svg>';
  const img=new Image();
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  await img.decode();
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#142337';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG')),'image/png'));
 }
 return {encode,decode,screenshot};
})();
