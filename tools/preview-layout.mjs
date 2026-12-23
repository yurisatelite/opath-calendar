/** Browser regression checks for the shipped template, at independently sized windows. */
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import Handlebars from 'handlebars';
import {fixture} from './ui-fixture.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.QUEDACO_PLAYWRIGHT_DIR??'playwright');
const f=await fixture(),id='quedaco-calendario';
const template=Handlebars.compile(await readFile(new URL('../templates/calendar.hbs',import.meta.url),'utf8'));
const css=await readFile(new URL('../styles/calendar.css',import.meta.url),'utf8');
const sprite=(await readFile(new URL('../assets/moons.svg',import.meta.url),'utf8')).replace('<svg xmlns=','<svg style="position:absolute;width:0;height:0;overflow:hidden" xmlns=');
const output=new URL('../../output/calendar-layout/',import.meta.url);await mkdir(output,{recursive:true});
const palette=await readFile(new URL('../styles/quedaco-palette.css',import.meta.url),'utf8');
const longWord='Refúgio'.repeat(20),longText='Uma anotação de campanha com vários detalhes importantes e nomes difíceis de lembrar. '.repeat(60).trim();
const pixel='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="640" height="420" fill="#3b5d73"/><circle cx="320" cy="210" r="120" fill="#cd806f"/></svg>');
globalThis.CONFIG.SKYFALL={languages:{common:{label:'Comum'},draconic:{label:'Dracônico'},anuri:{label:'Anuri'}}};
const actor=(cid,name,uid,languages,marks={})=>({id:cid,name,type:'character',system:{languages},flags:{quedaco:{languageSkills:marks}},testUserPermission:u=>u.isGM||u.id===uid});
const users=f.game.users,T=349*240;f.game.time.worldTime=(T+52)*86400+14*3600;
f.game.actors=[actor('iris','Íris','alice',['common','draconic'],{draconic:{interpretar:true,dialogar:false}}),actor('nilo','Nilo','alice',['common']),actor('mirna','Mirna','bob',['common','anuri']),actor('dorn','Dorn','carol',['common'])];
users.get('alice').character=f.game.actors[0];users.get('bob').character=f.game.actors[2];users.get('carol').character=f.game.actors[3];
const {createRecords}=await import('../scripts/records.mjs');const service=createRecords(f.game);
const save=async(user,day,title,extra={})=>{f.game.user=users.get(user);return service.save({title,description:'Anotação curta do dia.',location:'',weather:'',image:'',links:[],visibility:'public',sharedWith:[],repeat:'once',absoluteDay:T+day,timelineId:'main',...extra});};
const longNote=await save('alice',52,'O porto de Alberich',{description:longText.replaceAll('lembrar. ','lembrar.\n'),location:'Alberich',weather:'Chuva',images:[pixel.replace('data:','https://x/')]}).catch(()=>save('alice',52,'O porto de Alberich',{description:longText.replaceAll('lembrar. ','lembrar.\n'),location:'Alberich',weather:'Chuva'}));
await save('bob',52,'O que ouvi na taverna',{lang:'anuri',description:longText});await save('gm',52,'Sessão 12');await save('carol',52,'Suspeito do taverneiro',{visibility:'private'});
await save('alice',47,'Compramos o barco');await save('carol',56,'Fitas: '+longWord);await save('carol',50,'Dívida',{visibility:'private'});await save('gm',55,'Prazo do resgate',{visibility:'private'});await save('gm',57,longWord);await save('alice',5,'Festa');await save('bob',130,'Tempestade');await save('bob',-60,'Antes da virada');
const contexts=[];
for(const state of ['cycle','cycle-solar','year','year-solar','reader','scrambled','editor','holiday','diary','clock','hidden']){
  f.game.user=users.get(['clock','cycle','holiday'].includes(state)?'gm':'alice');
  await f.game.settings.set(id,'playersSeeTime',state!=='hidden');
  Object.assign(f.app,{view:state.startsWith('year')?'year':'cycle',count:state.endsWith('solar')?'solar':'lunar',tab:state==='diary'?'journal':state==='clock'?'clock':'calendar',panel:'day',draft:null,selectedDay:state==='holiday'?T+57:null,moreDetails:false});
  f.app.filtersOpen=false;
  if(state==='reader'){f.app.panel='reader';f.app.readingUuid=longNote;}
  if(state==='scrambled'){f.app.panel='reader';f.app.readingUuid=service.list().find(r=>r.scrambled).uuid;}
  if(state==='editor'){f.app.newDraft();Object.assign(f.app.draft,{title:longText.slice(0,150),description:longText,visibility:'shared',images:[pixel,pixel+'#2'],links:[{uuid:'JournalEntry.example',label:longWord}]});f.app.moreDetails=true;}
  const context=await f.app._prepareContext();
  if(state==='reader')context.reader.imageList=[pixel];
  contexts.push({state,html:template({...context,newspaperActive:true})});
}

const core=`
@layer simulated-foundry {
 *{box-sizing:border-box}body{margin:0;font:14px/1.45 Arial,sans-serif}
 button,input,select,textarea{font:inherit}button{display:inline-flex;align-items:center;justify-content:center;width:100%;height:36px;white-space:nowrap;border:1px solid #777;border-radius:4px;color:inherit;background:transparent;padding:6px}
 input,select,textarea{min-width:120px;max-width:100%;color:inherit;background:transparent;border:1px solid #777;border-radius:4px;padding:5px}input[type=checkbox]{min-width:0;width:14px;height:14px}
 select option{color:#222}h2,h3,h4{margin:12px 0}fieldset{min-inline-size:min-content}.application{display:flex;flex-direction:column;border:1px solid #777;border-radius:6px;margin:8px;overflow:hidden}
 .window-content{flex:1}summary{cursor:pointer}.theme-dark{background:#111019;color:#eee6d9;--color-text-primary:#eee6d9}.theme-light{background:#f5f0e8;color:#282632;--color-text-primary:#282632}
 .window-header{display:flex;flex:none;align-items:center;padding:8px 12px;border-bottom:1px solid #777}
}`;

const paginate=f.app.paginate.toString().replace(/^paginate/,'function paginate');
const browser=await chromium.launch({headless:true,executablePath:process.env.QUEDACO_CHROME||undefined});let checks=0;const failures=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const theme of ['dark','light'])for(const {width,viewport}of [{width:320,viewport:1440},{width:480,viewport:1440},{width:720,viewport:1440},{width:900,viewport:1440},{width:1100,viewport:1440},{width:1280,viewport:1440},{width:343,viewport:375}])for(const {state,html}of contexts){
   await page.setViewportSize({width:viewport,height:900});
   await page.setContent(`<html lang="pt-BR"><meta charset="utf-8"><style>${core}\n${css}\n${theme==='dark'?palette:''}</style><body class="theme-${theme}">${sprite}<div class="application opath-calendar" style="width:${width}px;height:${width===1280?820:720}px"><header class="window-header">QUEDAÇO - Calendário</header><div class="window-content">${html.replaceAll('modules/quedaco-calendario/assets/moons.svg#','#')}</div></div></body></html>`);
   await page.evaluate(source=>{const view={page:0};window.view=view;(0,eval)('('+source+')').call(view,document.querySelector('.opath-calendar'));},paginate);
   const problems=await page.evaluate(state=>{
     const result=[],root=document.querySelector('.opath-calendar'),body=root.querySelector('.opath-body');
     if(body.scrollWidth>body.clientWidth+1)result.push('body horizontal overflow');
     const shown=el=>el.getClientRects().length>0,box=el=>el.getBoundingClientRect(),name=el=>`${el.className||el.tagName} "${el.textContent.trim().slice(0,24)}"`;
     for(const el of root.querySelectorAll('button,input,select,textarea,fieldset,.opath-cycle,.opath-attached,.opath-day,.opath-day-top>*,.opath-chip')){
       if(!shown(el)||el.closest('.opath-pages'))continue;
       const r=box(el),parent=box(el.parentElement);
       if(r.left<parent.left-2||r.right>parent.right+2)result.push(name(el)+' exceeds parent');
       if(el.tagName==='BUTTON'&&!el.matches('.opath-day')&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))result.push('button text clipped: '+name(el));
     }
     // Nenhum irmão pode ficar por cima do outro, em lugar nenhum da janela.
     for(const group of root.querySelectorAll('.opath-body, .opath-body *')){
       if(group.closest('svg,select,.opath-pages-flow')||group.matches('.opath-more,.opath-thumbs figure'))continue;
       const children=[...group.children].filter(el=>shown(el)&&!['OPTION','LEGEND','DATALIST'].includes(el.tagName)).map(el=>[el,box(el)]).filter(([,r])=>r.width&&r.height);
       for(let i=0;i<children.length;i++)for(let j=i+1;j<children.length;j++){const [x,a]=children[i],[y,b]=children[j];if(a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1)result.push(`overlap: ${name(x)} / ${name(y)}`);}
     }
     for(const day of root.querySelectorAll('.opath-day'))if(day.scrollHeight>day.clientHeight+1)result.push('day content clipped: '+name(day));
     const content=root.querySelector('.window-content'),wide=root.clientWidth>=1080;
     if(wide&&/^(cycle|year|holiday)/.test(state)){
       if(content.scrollHeight>content.clientHeight+1)result.push('window scrolls');
       for(const area of root.querySelectorAll('.opath-year,.opath-grid'))if(root.clientHeight>=800&&area.scrollHeight>area.clientHeight+1)result.push(`${area.className} does not fit: ${area.scrollHeight}/${area.clientHeight}`);
     }
     if(state==='reader'||state==='scrambled'){
       const pages=/ de (\d+)$/.exec(root.querySelector('[data-page-count]').textContent)?.[1];
       if(!(Number(pages)>1))result.push('long record is not paginated: '+pages);
     }
     return [...new Set(result)].slice(0,8);
   },state);
   if(problems.length)failures.push(`${theme}/${width}/${state}: ${problems.join('; ')}`);
   checks++;
   if(theme==='dark'&&[320,720,1280].includes(width))await page.locator('.opath-calendar').screenshot({path:fileURLToPath(new URL(`${state}-${width}.png`,output))});
 }
 await page.setViewportSize({width:375,height:740});
 if(failures.length)throw new Error(failures.join('\n'));
 if(errors.length)throw new Error(errors.join('\n'));
 console.log(`${checks} visual layouts passed: 320 to 1280px windows plus 375px viewport, light/dark, every screen, long text, containment, pagination and no overlapping elements.`);
}finally{await browser.close();}
