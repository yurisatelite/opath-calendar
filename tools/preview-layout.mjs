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
const longWord='Refúgio'.repeat(35),longText='Uma anotação de campanha com um título extenso e vários detalhes importantes. '.repeat(5);
const contexts=[];
for(const state of ['lunar','solar','diary','clock','reader','hidden']){
  f.game.user=f.game.users.get(state==='diary'||state==='hidden'?'alice':'gm');
  await f.game.settings.set(id,'playersSeeTime',state!=='hidden');
  await f.game.settings.set(id,'mode',state==='solar'?'solar':'lunar');
  f.app.tab=['lunar','solar','hidden'].includes(state)?'calendar':state==='diary'?'journal':state;
  f.app.filtersOpen=true;
  if(state==='diary'){
    f.app.newDraft();f.app.draft.title=longText;f.app.draft.description=longText;
    f.app.draft.links=[{uuid:'JournalEntry.example',label:longWord}];
  }
  const context=await f.app._prepareContext();
  Object.assign(context,{branchName:longText,selectedLabel:longText,players:context.players.map(p=>({...p,name:longWord})),authors:context.authors.map(p=>({...p,name:longText})),branches:context.branches.map(b=>({...b,name:longText})),newspaperActive:true});
  if(['lunar','solar'].includes(state))context.events=[{uuid:'JournalEntry.example',title:'Curto',canEdit:true,location:longWord,weather:longText,authorName:longWord,visibilityLabel:'Privado'},{uuid:'JournalEntry.another',title:longWord,canEdit:true}];
  if(state==='reader')context.reader=[{title:longWord,description:longText.repeat(4),location:longWord,links:[{uuid:'JournalEntry.example',label:longWord}]}];
  contexts.push({state,html:template(context)});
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

const browser=await chromium.launch({headless:true});let checks=0;
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const theme of ['dark','light'])for(const {width,viewport}of [{width:320,viewport:1440},{width:480,viewport:1440},{width:720,viewport:1440},{width:1100,viewport:1440},{width:343,viewport:375}])for(const {state,html}of contexts){
   await page.setViewportSize({width:viewport,height:900});
   await page.setContent(`<html lang="pt-BR"><meta charset="utf-8"><style>${core}\n${css}</style><body class="theme-${theme}">${sprite}<div class="application opath-calendar" style="width:${width}px;height:720px"><header class="window-header">QUEDAÇO - Calendário</header><div class="window-content">${html.replaceAll('modules/quedaco-calendario/assets/moons.svg#','#')}</div></div></body></html>`);
   const problems=await page.evaluate(()=>{
     const result=[],root=document.querySelector('.opath-calendar'),body=root.querySelector('.opath-body');
     if(body.scrollWidth>body.clientWidth+1)result.push('body horizontal overflow');
     for(const el of root.querySelectorAll('button,input,select,textarea,fieldset,.opath-cycle,.opath-attached,.opath-moon-pair')){
       if(!el.getClientRects().length)continue;
       const r=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();
       if(r.left<parent.left-2||r.right>parent.right+2)result.push(el.className+' '+el.tagName+' exceeds parent');
       if(el.tagName==='BUTTON'&&(el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1))result.push('button text clipped: '+el.textContent.slice(0,30));
     }
     for(const group of root.querySelectorAll('.opath-toolbar,.opath-header,.opath-workspace-toolbar,.opath-workspace-actions,.opath-season-list,.opath-filters,.opath-field-actions,.opath-sharing-options,.opath-buttons')){
       const children=[...group.children].filter(el=>el.getClientRects().length).map(el=>el.getBoundingClientRect());
       for(let i=0;i<children.length;i++)for(let j=i+1;j<children.length;j++){const a=children[i],b=children[j];if(a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1)result.push('overlap in '+group.className);}
     }
     const yearInput=root.querySelector('[name=viewYear]');if(yearInput&&yearInput.getBoundingClientRect().width>82)result.push('year input unexpectedly stretches');
     const short=[...root.querySelectorAll('.opath-title-link')].find(el=>el.textContent==='Curto');
     if(short&&short.getBoundingClientRect().width>short.parentElement.getBoundingClientRect().width*.9)result.push('short link expands to row width');
     if(root.querySelector('.opath-tabs'))result.push('peer tab navigation was not removed');
     const gear=root.querySelector('.opath-settings-trigger');if(gear&&!gear.closest('.opath-header'))result.push('settings not in top-right header');
     if(root.querySelector('.opath-year')&&root.querySelectorAll('.opath-season.is-current').length!==1)result.push('season highlight missing or ambiguous');
     return [...new Set(result)];
   });
   if(problems.length)throw new Error(`${theme}/${width}/${state}: ${problems.join('; ')}`);
   checks++;
   if(theme==='dark'&&[320,720,1100].includes(width)&&['lunar','diary','clock','hidden'].includes(state))await page.locator('.opath-calendar').screenshot({path:fileURLToPath(new URL(`${state}-${width}.png`,output))});
   if(width===480&&state==='lunar'){
     const columns=await page.locator('.opath-year').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
     if(columns!==1)throw new Error('Narrow window did not reflow on a wide desktop');
   }
 }
 await page.setViewportSize({width:375,height:740});
 if(errors.length)throw new Error(errors.join('\n'));
 console.log(`${checks} visual layouts passed: 320/480/720/1100px windows plus 375px viewport, light/dark, calendar/solar/diary/clock/reader/hidden, long text, containment and non-overlapping actions.`);
}finally{await browser.close();}
