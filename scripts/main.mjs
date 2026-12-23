import {DAY,CYCLES,WEEKDAYS,ABBREVIATIONS,SEASONS,moons,holidaysFor,formatDate,lunarAge,worldTimeToDate,dateToWorldTime} from './calendar.mjs';
import {createClock} from './integration.mjs';
import {ID,activeBranch,createTimelines} from './timelines.mjs';
import {createRecords} from './records.mjs';
import {createImages,imageFromDrop} from './images.mjs';
import {matchesDay,safeImage,imagesOf,scrambledNotice,MAX_IMAGES} from './record-model.mjs';
import {COMMON,activeActor,languageLabel,languageSkills,languageRegistry,writableLanguagesFor} from './languages.mjs';
import {HISTORY} from './history.mjs';
import {newspaperJournals,openNewspaper,NEWSPAPER_ID} from './newspaper.mjs';
import {createDescriptor,findFamilyAPI} from './family-api.mjs';
import {migrateLegacy} from './migration.mjs';
import {createDaylight,DEFAULT_DAYLIGHT} from './daylight.mjs';
import {createClockPanel} from './clock-panel.mjs';
import {canSeeCampaignTime,setPlayerTimeVisibility} from './time-visibility.mjs';

let clock,app,timelines,records,images,lastNotice,daylight,clockPanel;
const getConfig=()=>({mode:game.settings.get(ID,'mode'),offsetDays:activeBranch(game.settings.get(ID,'timelines'),game.settings.get(ID,'offsetDays')).offsetDays,seasonOffset:game.settings.get(ID,'seasonOffset')});
const activeId=()=>timelines?.getActive().id??'main';
function guard(action){return Promise.resolve().then(action).catch(error=>ui.notifications.error(error.message));}
function refresh(){if(app?.rendered) app.render({force:true});updateCompanion();}
function notifyHoliday(){
  if(!clock||!game.user.isGM||timelines.isSwitching())return;
  const date=clock.getCurrentDate(),key=activeId()+':'+date.absoluteDay;
  if(key===lastNotice)return;lastNotice=key;
  const days=holidaysFor(date);if(days.length)ui.notifications.info('Feriado hoje: '+days.map(d=>d.name).join(' · '),{permanent:true});
}
function updateCompanion(){clockPanel?.update();}
function openCalendar(){if(!app)return;app.captureDraft();app.tab='calendar';return app.render({force:true});}
Hooks.once('init',()=>{
  const register=(key,data)=>game.settings.register(ID,key,{scope:'world',config:false,...data,onChange:()=>{
    if(app&&['mode','timelines'].includes(key)){app.count=null;app.selectedDay=null;}
    refresh();
    if(['clockMode','daylight'].includes(key)&&daylight)guard(()=>daylight.sync());
  }});
  register('mode',{name:'Contagem exibida',hint:'Trocar lunar/solar preserva o instante.',type:String,config:true,choices:{lunar:'Lunar — 240 dias',solar:'Solar — 480 dias'},default:'lunar'});
  register('offsetDays',{name:'Marco legado',type:Number,default:0});
  register('seasonOffset',{name:'Primeira estação do período solar',hint:'As estações duram 120 dias e continuam entre Anéis lunares.',type:Number,config:true,choices:Object.fromEntries(SEASONS.map((s,i)=>[i,s])),default:0});
  register('timelines',{type:Object,default:{activeId:'main',branches:[]}});
  register('diaryBooks',{type:Object,default:{}});
  register('legacyMigrated',{type:Boolean,default:false});
  register('clockMode',{type:String,choices:{auto:'Automático',native:'Nativo',off:'Desativado'},default:'auto'});
  register('daylight',{type:Object,default:DEFAULT_DAYLIGHT});
  register('lastVisibility',{type:String,scope:'client',choices:{private:'Só eu e a Mestra',public:'Todos'},default:'private'});
  register('showClockPanel',{name:'Mostrar painel compacto',type:Boolean,scope:'client',config:true,default:true});
  register('panelPosition',{type:Object,scope:'client',default:{}});
  register('playersSeeTime',{name:'Mostrar data e hora aos jogadores',hint:'Oculta o relógio e as datas na interface do Calendário. A Mestra continua vendo tudo. Não altera o tempo, Journals salvos ou relógios de outros módulos.',type:Boolean,config:true,default:true});
});
Hooks.once('ready',async()=>{
  timelines=createTimelines(game,getConfig);
  clock=createClock(game,getConfig,timelines.calibrateOffset);
  daylight=createDaylight(game,clock,()=>game.scenes?.active??globalThis.canvas?.scene);
  records=createRecords(game);records.registerQuery();images=createImages(game);images.registerQuery();
  const {ApplicationV2,HandlebarsApplicationMixin,DialogV2}=foundry.applications.api;
  class Calendar extends HandlebarsApplicationMixin(ApplicationV2){
    static DEFAULT_OPTIONS={id:'opath-calendar-window',classes:['opath-calendar'],window:{title:'QUEDAÇO - Calendário',resizable:true},position:{width:Math.min(1280,(globalThis.innerWidth??1320)-32),height:Math.min(820,(globalThis.innerHeight??850)-40)}};
    static PARTS={body:{template:'modules/quedaco-calendario/templates/calendar.hbs',scrollable:['.opath-panel-body','.opath-diary-list','.opath-year','.opath-layout','.opath-clock-settings']}};
    /** Um único dia guia tudo: a visão de Anel e a de Ciclo mostram o período em que ele está. */
    selectedDay=null;view='cycle';count=null;tab='calendar';panel='day';draft=null;readingUuid=null;page=0;quick={title:'',visibility:null,lang:COMMON};trash=false;filtersOpen=false;moreDetails=false;
    filters={location:'',weather:'',author:''};
    captureDraft(){
      const quick=this.element?.querySelector?.('[data-quick-form]');
      if(quick&&this.panel!=='editor'){const data=new FormData(quick);this.quick={title:String(data.get('title')??''),visibility:String(data.get('visibility')??'private'),lang:String(data.get('lang')??COMMON)};}
      const form=this.element?.querySelector?.('[data-record-form]');
      if(!form||!this.draft)return;
      const data=new FormData(form);
      Object.assign(this.draft,{title:String(data.get('title')??''),description:String(data.get('description')??''),location:String(data.get('location')??''),weather:String(data.get('weather')??''),lang:String(data.get('lang')??this.draft.lang??COMMON),visibility:String(data.get('visibility')??'private'),repeat:String(data.get('repeat')??'once'),sharedWith:data.getAll('sharedWith')});
    }
    /** Lunar ou Solar nesta janela; a escolha de cada pessoa não muda a configuração do mundo. */
    dateConfig(){const config=getConfig();return {...config,mode:this.count??config.mode};}
    dateOf(day){const config=this.dateConfig();return worldTimeToDate((day-config.offsetDays)*DAY,config);}
    today(){return worldTimeToDate(Math.floor(game.time.worldTime),this.dateConfig());}
    /** Fechar a janela no meio da escrita guarda o rascunho. */
    async _preClose(options){this.captureDraft();this.pageObserver?.disconnect();return super._preClose?.(options);}
    /** Onde a pessoa está digitando: o relógio redesenha a janela e o cursor precisa voltar ao lugar. */
    rememberCaret(){
      const field=globalThis.document?.activeElement,form=field?.closest?.('[data-record-form],[data-quick-form]');
      this.caret=form&&this.element?.contains?.(field)&&field.name&&typeof field.selectionStart==='number'?{form:form.hasAttribute('data-quick-form')?'[data-quick-form]':'[data-record-form]',name:field.name,start:field.selectionStart,end:field.selectionEnd,scroll:field.scrollTop}:null;
    }
    restoreCaret(root){
      const caret=this.caret,field=caret&&root.querySelector(`${caret.form} [name="${caret.name}"]`);this.caret=null;
      if(!field)return;
      field.focus({preventScroll:true});field.setSelectionRange(caret.start,caret.end);field.scrollTop=caret.scroll;
    }
    async _prepareContext(){
      this.rememberCaret();
      if(this.skipCapture)this.skipCapture=false;else this.captureDraft();
      const current=this.today(),selectedDay=this.selectedDay??current.absoluteDay,selected=this.dateOf(selectedDay),solar=current.mode==='solar',yearView=this.view==='year';
      const isGM=game.user.isGM,timeVisible=canSeeCampaignTime(game),actor=activeActor(game.user),entries=records.list();
      const has=(value,filter)=>!filter||(value??'').toLowerCase().includes(filter.toLowerCase());
      const filtered=entries.filter(e=>has(e.location,this.filters.location)&&has(e.weather,this.filters.weather)&&(!this.filters.author||e.authorId===this.filters.author));
      // Não liberados: a pessoa vê quem anotou e em que dia, nada do conteúdo.
      const locked=this.filters.location||this.filters.weather?[]:records.locked().filter(e=>!this.filters.author||e.authorId===this.filters.author);
      const nameOf=e=>e.authorName||game.users.get(e.authorId)?.name||'Mestra';
      const visibilityLabel=e=>e.visibility==='public'?'Todos':e.visibility==='shared'?'Jogadores escolhidos':'Só autor e Mestra';
      const languageName=e=>e.lang&&e.lang!==COMMON?languageLabel(e.lang):'';
      const branch=activeId(),notesOn=day=>filtered.filter(e=>matchesDay(e,day,branch)),lockedOn=day=>locked.filter(e=>matchesDay(e,day,branch));
      const isMine=e=>e.source&&e.authorId===game.user.id;
      const describe=day=>{
        const date=this.dateOf(day),holidays=holidaysFor(date),notes=notesOn(day),closed=lockedOn(day);
        const closedNames=[...new Set(closed.map(nameOf))],isToday=day===current.absoluteDay;
        const state=[isToday&&'is-today',day===selectedDay&&'is-selected',holidays.length&&'is-festival',notes.length?'has-note':closed.length&&'is-locked'].filter(Boolean).join(' ');
        return {date,holidays,notes,closed,day:date.day,absoluteDay:day,cycleName:date.cycleName,state,selected:day===selectedDay,total:notes.length+closed.length,
          title:[...(isToday?['hoje']:[]),...holidays.map(h=>h.name),...notes.map(n=>n.title),...closedNames.map(name=>name+' anotou (não liberado)')].join(' · ')};
      };
      const cycleStart=Math.floor(selectedDay/15)*15,yearStart=selected.year*selected.yearDays;
      const seasonRows=!yearView?[]:Array.from({length:selected.yearDays/120},(_,row)=>({
        name:this.dateOf(yearStart+row*120).season,turn:solar?Math.floor(row/2)+1+' de 2':'',
        cycles:Array.from({length:8},(_,c)=>{
          const first=yearStart+row*120+c*15,days=Array.from({length:15},(_,d)=>{const {day,absoluteDay,state,title,total}=describe(first+d);return {day,absoluteDay,state,title,total};});
          return {first,name:CYCLES[(row*8+c)%16],days,count:days.reduce((sum,d)=>sum+d.total,0)};
        })
      }));
      const weeks=yearView?[]:Array.from({length:3},(_,row)=>({
        // A fase de Varmah acompanha a linha; só o dia 15, sem lua, foge à regra.
        moon:moons(cycleStart+row*5)[1],
        days:Array.from({length:5},(_,column)=>{
          const info=describe(cycleStart+row*5+column),varmah=moons(info.absoluteDay)[1];
          const chips=[...info.notes.map(e=>({text:e.title,kind:isMine(e)?'is-mine':e.scrambled?'is-scrambled':''})),...info.closed.map(e=>({text:nameOf(e)+' anotou',kind:'is-locked',locked:true}))];
          const shown=chips.length>3?2:3;
          return {...info,noVarmah:varmah.icon==='absent',varmah,festival:info.holidays.map(h=>h.name).join(' · '),chips:chips.slice(0,shown),more:Math.max(0,chips.length-shown)};
        })
      }));
      const row=e=>({...e,authorName:nameOf(e),dateLabel:formatDate(this.dateOf(e.absoluteDay)),languageName:languageName(e),visibilityLabel:visibilityLabel(e)});
      const draft=this.draft,editorOpen=!!draft&&this.panel==='editor';
      const reading=this.panel==='reader'?entries.find(e=>e.uuid===this.readingUuid):null;
      const reader=reading?{...row(reading),...(await this.readRecord(reading)),imageList:imagesOf(reading),notice:reading.scrambled?scrambledNotice(reading,actor?.name):'',canRelease:isMine(reading)&&!reading.historicalKey,canEdit:reading.canEdit&&!reading.legacy&&!reading.archived,released:reading.visibility!=='private'}:null;
      const events=notesOn(selectedDay).map(e=>({...row(e),canEdit:e.canEdit&&!e.legacy})),lockedEvents=lockedOn(selectedDay).map(e=>({authorName:nameOf(e)})),holidays=holidaysFor(selected);
      const lang=(editorOpen?draft.lang:this.quick.lang)??COMMON;
      const options=isGM?languageRegistry().map(l=>({...l,enabled:true})):writableLanguagesFor(actor);
      // O idioma em que a nota já está nunca some da lista: sem isso o navegador escolheria Comum sozinho.
      const kept=editorOpen&&draft.uuid?draft.savedLang??COMMON:null;
      if(kept){const own=options.find(l=>l.id===kept);if(own)own.enabled=true;else options.push({id:kept,label:languageLabel(kept),enabled:true});}
      const languages=options.map(l=>({...l,selected:l.id===lang?'selected':''}));
      const characters=isGM?[]:Array.from(game.actors??[]).filter(a=>a.type==='character'&&a.testUserPermission(game.user,'OWNER')).map(a=>({id:a.id,name:a.name,selected:a.id===actor?.id?'selected':''}));
      const visibility=this.quick.visibility??game.settings.get(ID,'lastVisibility'),phases=moons(selectedDay);
      return {
        isGM,timeVisible,playersSeeTime:game.settings.get(ID,'playersSeeTime')!==false,current,currentLabel:formatDate(current),currentTime:[current.hour,current.minute].map(n=>String(n).padStart(2,'0')).join(':'),
        yearView,cycleView:!yearView,lunar:!solar,solar,seasonRows,weeks,
        columns:WEEKDAYS.map((name,i)=>({name,abbreviation:ABBREVIATIONS[i],moon:moons(cycleStart+i)[0]})),
        heading:yearView?`Anel ${solar?'solar':'lunar'} ${Math.abs(selected.year)}`:selected.cycleName,
        subheading:yearView?`${selected.year<0?'A.F.':'D.F.'} · ${selected.yearDays} dias`:`${selected.season} · Anel ${Math.abs(selected.year)} ${selected.year<0?'A.F.':'D.F.'}${solar?` · volta ${selected.repetition} de 2`:''}`,
        selected,selectedLabel:formatDate(selected),lapis:phases[0].phase.toLowerCase(),varmah:phases[1].phase.toLowerCase(),holidays,events,lockedEvents,emptyDay:!events.length&&!lockedEvents.length,
        canSetDay:isGM&&selectedDay!==current.absoluteDay,panelOpen:editorOpen||!!reader,editorOpen,reader,
        history:isGM?entries.filter(e=>e.historicalKey&&!e.archived&&e.timelineId===branch):[],
        smalltime:clock.getSmallTimeStatus(),lighting:daylight.getClockStatus(),nativeClock:daylight.getClockStatus().engine==='native',clockOff:daylight.getClockStatus().engine==='off',darkLinked:daylight.getClockStatus().linked,
        branches:(timelines.getState()?.branches??[]).map(b=>({...b,selected:b.id===branch?'selected':''})),
        cycleOptions:Array.from({length:current.yearDays/15},(_,i)=>({value:i+1,label:(i+1)+' · '+CYCLES[i%16]+(i>=16?' · II':''),selected:selected.cycle===i+1?'selected':''})),
        calendarTab:timeVisible&&this.tab==='calendar',journalTab:!timeVisible||this.tab==='journal',clockTab:timeVisible&&this.tab==='clock',filtersOpen:this.filtersOpen,hasFilters:Object.values(this.filters).some(Boolean),trash:this.trash,
        draft,draftImages:imagesOf(draft??{}).map((src,i)=>({src,number:i+1})),moreDetails:this.moreDetails,writerName:draft?.uuid?draft.authorName:actor?.name,
        ownRecords:filtered.filter(e=>e.canEdit&&!!e.archived===this.trash&&(e.timelineId??'main')===branch).sort((a,b)=>b.absoluteDay-a.absoluteDay).map(row),
        draftDate:!timeVisible?'Data da campanha oculta':draft?formatDate(this.dateOf(draft.absoluteDay)):'',
        privateSelected:draft?.visibility==='private'?'selected':'',sharedSelected:draft?.visibility==='shared'?'selected':'',publicSelected:draft?.visibility==='public'?'selected':'',
        repeatOnce:draft?.repeat==='once'?'selected':'',repeatLunar:draft?.repeat==='lunar'?'selected':'',repeatSolar:draft?.repeat==='solar'?'selected':'',
        quick:this.quick,quickPrivate:visibility==='public'?'':'selected',quickPublic:visibility==='public'?'selected':'',
        languages,languageChoice:languages.length>1,characters,characterChoice:characters.length>1||characters.length===1&&!actor,noCharacter:!actor,
        players:Array.from(game.users).filter(u=>!u.isGM&&u.role>0).map(u=>({id:u.id,name:u.name,checked:draft?.sharedWith?.includes(u.id)})),
        authors:Array.from(game.users).map(u=>({id:u.id,name:u.name,selected:this.filters.author===u.id?'selected':''})),filters:this.filters,
        locations:[...new Set(entries.map(e=>e.location).filter(Boolean))].sort(),weathers:['Ensolarado','Nublado','Chuva','Tempestade','Neve','Neblina',...new Set(entries.map(e=>e.weather).filter(Boolean))],
        newspapers:newspaperJournals(game),newspaperActive:typeof findFamilyAPI(game,NEWSPAPER_ID,'newspaper')?.open==='function'
      };
    }
    /** Texto como está no Journal (pode ter sido editado por lá), sem o cabeçalho que o módulo escreve. */
    async readRecord(record){
      const split=text=>({paragraphs:String(text??'').split(/\n+/).map(line=>line.trim()).filter(Boolean)});
      const doc=record.scrambled||typeof DOMParser==='undefined'?null:await fromUuid(record.uuid);
      const content=doc?.documentName==='JournalEntryPage'?doc.text?.content:doc?.pages?.contents?.[0]?.text?.content;
      if(!content)return split(record.description);
      const page=new DOMParser().parseFromString(content,'text/html');
      for(const line of page.querySelectorAll('p'))if(/^(Data|Localidade):/.test(line.querySelector(':scope > strong')?.textContent??'')||/^Anotado por /.test(line.querySelector(':scope > em')?.textContent??'')||/^\s*@UUID\[[^\]]+\]\{[^}]*\}\s*$/.test(line.textContent))line.remove();
      page.querySelector('article > h1')?.remove();
      for(const br of page.querySelectorAll('br'))br.replaceWith('\n');
      for(const block of page.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,blockquote,div,tr'))block.append('\n');
      return split(page.body.textContent);
    }
    newDraft(){
      this.captureDraft();
      const quick=this.quick;
      this.draft={uuid:null,title:quick.title,description:'',location:'',weather:'',image:'',images:[],links:[],lang:quick.lang,visibility:quick.visibility??game.settings.get(ID,'lastVisibility'),sharedWith:[],repeat:'once',absoluteDay:this.selectedDay??clock.getCurrentDate().absoluteDay,timelineId:activeId(),calendarMode:this.dateConfig().mode};
      this.quick={...quick,title:''};this.moreDetails=false;this.openEditor();
    }
    openEditor(){
      this.panel='editor';this.skipCapture=true;
      if(this.tab!=='journal')this.tab='calendar';
      if(this.tab==='calendar')this.view='cycle';
      this.render({force:true});
    }
    async edit(uuid){
      const record=records.list().find(r=>r.uuid===uuid&&r.canEdit&&!r.legacy);
      if(!record)throw new Error('Você só pode editar seus próprios registros.');
      this.captureDraft();
      // Já está sendo editada: volta ao que a pessoa escreveu, não à versão salva.
      if(this.draft?.uuid===uuid)return this.openEditor();
      if(this.draft&&!await this.confirmDiscard())return;
      this.draft={...structuredClone(record),images:[...imagesOf(record)],lang:record.lang??COMMON,savedLang:record.lang??COMMON};
      this.moreDetails=!!(record.location||record.weather||record.links?.length||(record.repeat??'once')!=='once');
      this.openEditor();
    }
    async confirmDiscard(){
      const draft=this.draft;
      if(!draft||!draft.title.trim()&&!draft.description.trim()&&!imagesOf(draft).length)return true;
      return !!await DialogV2.confirm({window:{title:'Descartar o que você escreveu?'},content:'<p>O texto que ainda não foi salvo será perdido.</p>'});
    }
    read(uuid){this.captureDraft();this.panel='reader';this.readingUuid=uuid;this.page=0;if(this.tab==='clock')this.tab='calendar';if(this.tab==='calendar')this.view='cycle';this.render({force:true});}
    addImage(path){
      const images=imagesOf(this.draft);path=safeImage(path);
      if(!path||images.includes(path))return;
      if(images.length>=MAX_IMAGES)throw new Error(`Cada anotação aceita até ${MAX_IMAGES} imagens.`);
      this.setImages([...images,path]);
    }
    setImages(images){this.draft.images=images;this.draft.image=images[0]??'';}
    /** Arquivo vira envio; endereço ou imagem do Foundry entra direto. */
    async attachImages(items){
      this.captureDraft();const draft=this.draft;
      if(!draft)return;
      if(items.some(item=>item.file))ui.notifications.info('Enviando imagem…');
      for(const {file,path} of items){
        const stored=file?await images.store(file):path;
        if(this.draft!==draft)return;
        this.captureDraft();this.addImage(stored);
      }
      this.skipCapture=true;this.render({force:true});
    }
    async addLink(uuid){
      this.captureDraft();
      if(!this.draft)return;
      const doc=await fromUuid(uuid);
      if(!doc?.testUserPermission(game.user,'OBSERVER'))throw new Error('Referência sem acesso.');
      if(!['JournalEntry','JournalEntryPage','Item'].includes(doc.documentName))throw new Error('Anexe um Journal, página ou Item.');
      if(!this.draft.links.some(l=>l.uuid===uuid))this.draft.links.push({uuid,label:doc.name});
      this.moreDetails=true;this.skipCapture=true;this.render({force:true});
    }
    async store(input,uuid=null){
      if(this.saving)return false;
      this.saving=true;let pending=null;
      try{uuid=await records.save(input,uuid);}
      // O texto já está no diário: avisar em vez de deixar salvar de novo e duplicar.
      catch(error){if(!error.uuid)throw error;uuid=error.uuid;pending=error.message;}
      finally{this.saving=false;}
      if(input.visibility!=='shared')await game.settings.set(ID,'lastVisibility',input.visibility);
      if(pending)ui.notifications.warn(pending);else ui.notifications.info('Anotação salva.');
      return uuid;
    }
    /** Vira as páginas do leitor medindo o texto de verdade, em qualquer tamanho de janela. */
    paginate(root){
      this.pageObserver?.disconnect();
      const box=root.querySelector('[data-pages]'),flow=box?.firstElementChild;
      if(!flow)return;
      const label=root.querySelector('[data-page-count]'),pager=root.querySelector('[data-pager]'),steps=root.querySelectorAll('[data-page-step]');
      const show=()=>{
        const gap=parseFloat(getComputedStyle(flow).columnGap)||0,width=flow.clientWidth+gap;
        if(width<=gap)return;
        const total=Math.max(1,Math.round((flow.scrollWidth+gap)/width));
        this.page=Math.min(Math.max(0,this.page),total-1);
        flow.style.transform=`translateX(${-this.page*width}px)`;
        label.textContent=`${this.page+1} de ${total}`;pager.hidden=total<2;
        steps.forEach(b=>{b.disabled=Number(b.dataset.pageStep)<0?this.page===0:this.page>=total-1;});
      };
      const turn=step=>{this.page+=step;show();};
      steps.forEach(b=>b.addEventListener('click',()=>turn(Number(b.dataset.pageStep))));
      box.addEventListener('keydown',e=>{const step={ArrowLeft:-1,ArrowRight:1}[e.key];if(step){e.preventDefault();e.stopPropagation();turn(step);}});
      box.addEventListener('scroll',()=>{box.scrollLeft=0;});
      flow.querySelectorAll('img').forEach(img=>img.addEventListener('load',show));
      this.pageObserver=new ResizeObserver(show);this.pageObserver.observe(box);show();
    }
    _onRender(context,options){
      super._onRender(context,options);const root=this.element;
      const bind=(selector,fn)=>root.querySelectorAll(selector).forEach(el=>el.addEventListener('click',event=>guard(()=>fn(el,event))));
      root.querySelector('[data-filter-details]')?.addEventListener('toggle',e=>{this.filtersOpen=e.target.open;});
      root.querySelector('[data-more-details]')?.addEventListener('toggle',e=>{this.moreDetails=e.target.open;});
      this.paginate(root);
      // Em janela estreita o painel fica embaixo da grade: ao abrir uma nota, vai até ele.
      const shown=this.panel+(this.panel==='reader'?this.readingUuid:'');
      if(shown!==this.shownPanel&&this.panel!=='day'){
        const area=root.querySelector('.opath-layout'),target=root.querySelector('[data-panel]');
        if(area&&target&&area.scrollHeight>area.clientHeight)area.scrollTop+=target.getBoundingClientRect().top-area.getBoundingClientRect().top;
      }
      this.shownPanel=shown;
      this.restoreCaret(root);
      if(this.focusQuick){this.focusQuick=false;root.querySelector('[data-quick-form] [name=title]')?.focus({preventScroll:true});}
      bind('[data-day]',(el,event)=>{
        this.captureDraft();this.selectedDay=Number(el.dataset.day);this.view='cycle';this.panel='day';this.quick.title='';this.skipCapture=true;
        // Com o mouse, já dá para digitar; no teclado o foco continua na grade.
        this.focusQuick=event?.detail>0;this.render({force:true});
      });
      bind('[data-view]',el=>{this.captureDraft();this.view=el.dataset.view;this.render({force:true});});
      bind('[data-count]',el=>{this.captureDraft();this.count=el.dataset.count;this.render({force:true});});
      bind('[data-advance]',el=>clock.advanceTime(Number(el.dataset.advance)));
      bind('[data-open]',el=>records.open(el.dataset.open));
      bind('[data-read]',el=>this.read(el.dataset.read));
      bind('[data-edit]',el=>this.edit(el.dataset.edit));
      bind('[data-image]',el=>new foundry.applications.apps.ImagePopout({src:el.dataset.image,window:{title:'Imagem da anotação'}}).render({force:true}));
      bind('[data-release]',async el=>{const released=el.dataset.released!=='true';await records.release(el.dataset.release,released);ui.notifications.info(released?'Anotação liberada para todos.':'Anotação recolhida. Os outros só veem que você anotou.');refresh();});
      bind('[data-remove-link]',el=>{this.captureDraft();this.draft.links=this.draft.links.filter(l=>l.uuid!==el.dataset.removeLink);this.skipCapture=true;this.render({force:true});});
      bind('[data-remove-image]',el=>{this.captureDraft();this.setImages(imagesOf(this.draft).filter(src=>src!==el.dataset.removeImage));this.skipCapture=true;this.render({force:true});});
      bind('[data-archive]',async el=>{
        const uuid=el.dataset.archive;
        if(!await DialogV2.confirm({window:{title:'1 de 2 — Apagar anotação'},content:'<p>Apagar esta anotação do calendário? Ela também some para quem podia ler.</p>'}))return;
        if(!await DialogV2.confirm({window:{title:'2 de 2 — Confirmar'},content:'<p>A anotação vai para a lixeira, em Meu diário, e pode ser restaurada.</p>'}))return;
        await records.archive(uuid,true);if(this.draft?.uuid===uuid)this.draft=null;this.panel='day';refresh();
      });
      bind('[data-restore]',async el=>{await records.archive(el.dataset.restore,false);refresh();});
      bind('[data-action-local]',async el=>{
        const action=el.dataset.actionLocal,step=this.view==='year'?this.today().yearDays:15,day=this.selectedDay??clock.getCurrentDate().absoluteDay;this.captureDraft();
        if(action==='previous'||action==='next'){this.selectedDay=day+(action==='next'?step:-step);this.panel='day';}
        if(action==='today'){this.selectedDay=null;this.panel='day';}
        if(['calendar','journal','clock'].includes(action)){this.tab=action;this.filtersOpen=false;if(this.panel==='reader')this.panel='day';}
        if(action==='day')this.panel='day';
        if(action==='resume')return this.openEditor();
        if(action==='discard'){if(!await this.confirmDiscard())return;this.draft=null;this.panel='day';}
        if(action==='time-visibility')await setPlayerTimeVisibility(game,game.settings.get(ID,'playersSeeTime')===false);
        if(action==='clear-filters')this.filters={location:'',weather:'',author:''};
        if(action==='new'){if(!await this.confirmDiscard())return;return this.newDraft();}
        if(action==='trash'){this.trash=!this.trash;this.tab='journal';this.panel='day';}
        if(action==='current'){const now=clock.getCurrentDate();await clock.setDate({...clock.worldTimeToDate((day-getConfig().offsetDays)*DAY),hour:now.hour,minute:now.minute,second:now.second});this.selectedDay=null;notifyHoliday();}
        if(action==='darkness'){const enabled=!daylight.getClockStatus().linked;if(daylight.getClockStatus().engine==='off')await daylight.setClockMode('auto');await daylight.setSceneDaylight(game.scenes?.active??canvas?.scene,enabled);}
        if(action==='newspaper')return openNewspaper(game);
        if(action==='general'){const journal=records.generalJournal();if(!journal)throw new Error('A Mestra precisa entrar no mundo para criar o jornal do calendário.');return journal.sheet.render(true);}
        if(action==='image'){
          const picker=new foundry.applications.apps.FilePicker.implementation({type:'image',callback:path=>guard(()=>this.attachImages([{path}]))});
          picker.browse();return;
        }
        if(action==='history'){
          if(!game.user.isGM)throw new Error('Somente a Mestra importa históricos.');
          const known=new Set(records.list().filter(r=>r.timelineId===activeId()).map(r=>r.historicalKey));
          for(const h of HISTORY)if(!known.has(h.key))await records.save({title:h.title,description:h.description,location:'Opath',weather:'Não informado',image:'',links:[],sharedWith:[],visibility:'private',repeat:'once',absoluteDay:h.year*240,timelineId:activeId(),historicalKey:h.key});
          ui.notifications.info('Históricos do livro importados só para a Mestra. Dias desconhecidos permanecem sem data exata.');
        }
        this.render({force:true});
      });
      root.querySelector('[name="character"]')?.addEventListener('change',e=>guard(async()=>{if(!e.target.value)return;await game.user.update({character:e.target.value});this.panel='day';refresh();}));
      root.querySelector('[data-record-form] [name="visibility"]')?.addEventListener('change',e=>{root.querySelector('[data-sharing]').hidden=e.target.value!=='shared';});
      root.querySelector('[name="branch"]')?.addEventListener('change',e=>guard(async()=>{await timelines.switchTo(e.target.value);this.selectedDay=null;notifyHoliday();refresh();}));
      root.querySelector('[data-time-form]')?.addEventListener('submit',e=>{e.preventDefault();const [hour,minute]=String(new FormData(e.target).get('time')).split(':').map(Number);guard(()=>daylight.setTimeOfDay(hour*3600+minute*60));});
      root.querySelector('[data-light-form]')?.addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.target);guard(async()=>{await daylight.setDaylightConfig(Object.fromEntries(Object.keys(DEFAULT_DAYLIGHT).map(key=>[key,Number(data.get(key))])));ui.notifications.info('Iluminação configurada.');refresh();});});
      for(const name of ['location','weather','author'])root.querySelector('[data-filter="'+name+'"]')?.addEventListener('change',e=>{this.filters[name]=e.target.value;this.render({force:true});});
      root.querySelector('[data-date-form]')?.addEventListener('submit',e=>{
        e.preventDefault();const data=new FormData(e.target),[hour,minute,second=0]=String(data.get('time')).split(':').map(Number);
        const entered={year:Number(data.get('year')),cycle:Number(data.get('cycle')),day:Number(data.get('day')),hour,minute,second};
        guard(async()=>{
          // O formulário segue a contagem desta janela; o relógio, a do mundo.
          const config=this.dateConfig(),date=clock.worldTimeToDate(dateToWorldTime(entered,config));
          if(e.submitter?.value==='branch'){const id=await timelines.create(String(data.get('branchName')),date);await timelines.switchTo(id);}
          else if(e.submitter?.value==='calibrate')await clock.calibrate(date);
          else await clock.setDate(date);
          this.selectedDay=null;notifyHoliday();refresh();
        });
      });
      root.querySelector('[data-quick-form]')?.addEventListener('submit',e=>{e.preventDefault();this.captureDraft();const {title,visibility,lang}=this.quick;guard(async()=>{
        const saved=await this.store({title,description:'',location:'',weather:'',image:'',images:[],links:[],lang,visibility,sharedWith:[],repeat:'once',absoluteDay:this.selectedDay??clock.getCurrentDate().absoluteDay,timelineId:activeId(),calendarMode:this.dateConfig().mode});
        if(saved){this.quick.title='';this.skipCapture=true;this.focusQuick=true;refresh();}
      });});
      root.querySelector('[data-record-form]')?.addEventListener('submit',e=>{e.preventDefault();if(this.saving)return;this.captureDraft();const draft=this.draft,sent=structuredClone(draft);guard(async()=>{
        const uuid=await this.store(sent,draft.uuid);
        if(!uuid)return;
        if(this.draft!==draft)return refresh();
        this.captureDraft();
        // Continuou escrevendo enquanto salvava: a nota segue aberta com o texto novo.
        if(draft.title!==sent.title||draft.description!==sent.description){Object.assign(draft,{uuid,savedLang:sent.lang});return refresh();}
        this.draft=null;this.panel='day';this.selectedDay=draft.absoluteDay;refresh();
      });});
      const panel=root.querySelector('[data-panel]');
      // Soltar uma imagem no dia já abre uma anotação com ela.
      const attach=async items=>{if(!this.draft)this.newDraft();else if(this.panel!=='editor')this.openEditor();await this.attachImages(items);};
      panel?.addEventListener('dragover',e=>{e.preventDefault();panel.classList.add('is-dropping');});
      panel?.addEventListener('dragleave',e=>{if(!panel.contains(e.relatedTarget))panel.classList.remove('is-dropping');});
      // Vale soltar no painel ou direto num dia da grade.
      const body=root.querySelector('.opath-body');
      body?.addEventListener('dragover',e=>e.preventDefault());
      body?.addEventListener('drop',e=>{
        e.preventDefault();e.stopPropagation();panel?.classList.remove('is-dropping');
        if(!panel)return;
        const day=e.target.closest?.('[data-day]')?.dataset.day;
        if(day&&!this.draft){this.captureDraft();this.selectedDay=Number(day);}
        const files=Array.from(e.dataTransfer.files??[]).filter(f=>f.type.startsWith('image/')),dropped=imageFromDrop(e.dataTransfer);
        guard(async()=>{
          if(files.length)await attach(files.map(file=>({file})));
          else if(dropped.uuid){if(!this.draft)this.newDraft();else if(this.panel!=='editor')this.openEditor();await this.addLink(dropped.uuid);}
          else if(dropped.path)await attach([dropped]);
          else throw new Error('Arraste uma imagem, um Journal, uma página ou um Item.');
        });
      });
      panel?.addEventListener('paste',e=>{
        const files=Array.from(e.clipboardData?.files??[]).filter(f=>f.type.startsWith('image/'));
        if(!files.length)return;
        e.preventDefault();guard(()=>attach(files.map(file=>({file}))));
      });
      root.querySelector('[data-newspaper-select]')?.addEventListener('change',e=>{if(e.target.value)guard(()=>this.addLink(e.target.value));});
    }
  }
  app=new Calendar();
  clockPanel=createClockPanel({game,clock,daylight,open:tab=>{app.tab=tab;app.render({force:true});},onError:error=>ui.notifications.error(error.message)});
  const {sync,...daylightMethods}=daylight;
  const methods={...clock,...daylightMethods,canSeeCampaignTime:()=>canSeeCampaignTime(game),setPlayerTimeVisibility:visible=>setPlayerTimeVisibility(game,visible),open:openCalendar,getMoonPhases:()=>moons(clock.getCurrentDate().absoluteDay),getHolidays:()=>holidaysFor(clock.getCurrentDate()),lunarAge,
    getTimelines:()=>{
      const state=structuredClone(timelines.getState());
      return game.user.isGM?state:{activeId:activeId(),branches:[{id:activeId(),name:timelines.getActive().name}]};
    },switchTimeline:timelines.switchTo,getDayRecords:day=>records.list().filter(r=>matchesDay(r,day??clock.getCurrentDate().absoluteDay,activeId())).map(r=>({uuid:r.uuid,title:r.title,absoluteDay:r.absoluteDay,timelineId:r.timelineId,location:r.location,weather:r.weather,visibility:r.visibility})),
    linkJournalToDay:async(uuid,details={})=>{
      const doc=await fromUuid(uuid);if(!doc?.testUserPermission(game.user,'OBSERVER'))throw new Error('Journal sem acesso.');
      return records.save({title:doc.name,description:'Edição / referência do dia',location:'',weather:'',image:'',visibility:'private',sharedWith:[],repeat:'once',absoluteDay:clock.getCurrentDate().absoluteDay,timelineId:activeId(),...details,links:[{uuid,label:doc.name}]});
    },
    saveLocationRecord:input=>records.save({location:'',weather:'',image:'',links:[],visibility:'public',sharedWith:[],repeat:'once',...input}),
    listPlaceNotes:ref=>records.list().filter(r=>!r.archived&&r.place?.ref===String(ref)&&r.timelineId===activeId()).map(r=>({uuid:r.uuid,title:r.title,authorId:r.authorId??null,absoluteDay:r.absoluteDay,dateLabel:formatDate(clock.worldTimeToDate((r.absoluteDay-getConfig().offsetDays)*DAY)),timelineId:r.timelineId,visibility:r.visibility,place:r.place})),
    openRecord:uuid=>records.open(uuid)};
  const module=game.modules.get(ID);
  let ready=true;
  const descriptor=createDescriptor(module,methods,()=>({ready,clock:daylight.getClockStatus(),integrations:{smalltime:!!game.modules.get('smalltime')?.active,quedaco:!!findFamilyAPI(game,'quedaco'),newspaper:typeof findFamilyAPI(game,NEWSPAPER_ID,'newspaper')?.open==='function',explorer:!!findFamilyAPI(game,'quedaco-explorador')},diaryPrepared:!!game.journal.get(game.settings.get(ID,'diaryBooks')?.[game.user.id])}));
  module.api=descriptor;
  if(game.user.isGM&&(!game.users.activeGM||game.users.activeGM.id===game.user.id)){
    try{await migrateLegacy(game);await timelines.initialize();await records.provision();}catch(error){ready=false;ui.notifications.error('Calendário: '+error.message);}
  }
  readers=readersNow();
  lastNotice=activeId()+':'+clock.getCurrentDate().absoluteDay;
  updateCompanion();guard(()=>daylight.sync());Hooks.callAll(ID+':ready',descriptor);Hooks.callAll('quedaco:register',descriptor);
});
Hooks.on('getSceneControlButtons',controls=>{if(controls.notes)controls.notes.tools[ID]={name:ID,title:'QUEDAÇO - Calendário',icon:'fas fa-calendar-days',button:true,onChange:openCalendar};});
Hooks.on('updateWorldTime',()=>{refresh();notifyHoliday();if(daylight)guard(()=>daylight.sync());if(clock)Hooks.callAll(ID+':dateChanged',clock.getCurrentDate());});
Hooks.on('renderSmallTimeApp',updateCompanion);
Hooks.on('quedaco:register',refresh);
Hooks.on('canvasReady',()=>{refresh();if(daylight)guard(()=>daylight.sync());});
Hooks.on('updateScene',()=>{refresh();if(daylight)guard(()=>daylight.sync());});
for(const hook of ['createJournalEntry','updateJournalEntry','deleteJournalEntry','createJournalEntryPage','updateJournalEntryPage','deleteJournalEntryPage'])Hooks.on(hook,refresh);
Hooks.on('updateJournalEntryPage',page=>{
  if(records?.isSource(page)&&game.user.isGM&&game.users.activeGM?.id===game.user.id)guard(()=>records.sync(page.uuid));
});
Hooks.on('preDeleteJournalEntryPage',page=>{
  if(records?.isSource(page)){ui.notifications.warn('Use a lixeira do QUEDAÇO - Calendário. A exclusão direta foi bloqueada para preservar o registro.');return false;}
});
Hooks.on('preDeleteJournalEntry',journal=>{
  if(records?.bookOwner(journal.id)){ui.notifications.warn('Diário protegido. Use a lixeira do calendário para retirar anotações.');return false;}
});
const isActiveGM=()=>game.user.isGM&&game.users.activeGM?.id===game.user.id;
// Trocar de personagem ou de idiomas muda quem consegue ler cada anotação.
let readers;
const readersNow=()=>JSON.stringify(Array.from(game.users).map(user=>{const actor=activeActor(user);return [user.id,actor?.id,languageSkills(actor)];}));
function checkReaders(){
  if(!records)return;
  const now=readersNow();if(now===readers)return;readers=now;
  if(isActiveGM())guard(()=>records.refreshReaders());
  refresh();
}
for(const hook of ['updateUser','updateActor','createItem','updateItem','deleteItem','createActiveEffect','updateActiveEffect','deleteActiveEffect'])Hooks.on(hook,checkReaders);
Hooks.on('createUser',()=>{if(game.user.isGM&&game.users.activeGM?.id===game.user.id)guard(()=>records.provision());});
