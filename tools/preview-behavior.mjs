/** Usa a janela de verdade no navegador (cliques, digitação, arrastar imagem) sobre um Foundry simulado. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('..',import.meta.url)),require=createRequire(import.meta.url);
const {chromium}=process.env.QUEDACO_PLAYWRIGHT_DIR?await import(pathToFileURL(path.join(process.env.QUEDACO_PLAYWRIGHT_DIR,'index.mjs'))):await import('playwright');
const handlebars=path.join(path.dirname(require.resolve('handlebars/package.json')),'dist/handlebars.min.js');
const TYPES={'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.hbs':'text/plain'};
const server=createServer(async(req,res)=>{
  const url=decodeURIComponent(new URL(req.url,'http://x').pathname).replace('/modules/quedaco-calendario/','/');
  try{
    if(url==='/'){res.setHeader('content-type','text/html');return res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/styles/quedaco-palette.css"><link rel="stylesheet" href="/styles/calendar.css"><style>.opath-calendar{width:1280px;height:820px;display:flex;flex-direction:column;background:#11151c;font:14px Arial}.window-content{flex:1}</style><script src="/handlebars.js"></script><body></body>');}
    const file=url==='/handlebars.js'?handlebars:path.join(root,url);
    if(url!=='/handlebars.js'&&!file.startsWith(root))throw new Error('fora');
    res.setHeader('content-type',TYPES[path.extname(file)]??'application/octet-stream');res.end(await readFile(file));
  }catch{res.statusCode=404;res.end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const browser=await chromium.launch({headless:true,executablePath:process.env.QUEDACO_CHROME||undefined});
const steps=[],ok=name=>steps.push(name);
try{
  const page=await browser.newPage({viewport:{width:1320,height:860}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(async()=>{
    const source=await (await fetch('/templates/calendar.hbs')).text(),template=Handlebars.compile(source);
    class Application{
      constructor(){this.queue=Promise.resolve();}
      render(){this.queue=this.queue.then(async()=>{
        const context=await this._prepareContext();
        if(!this.element){this.element=document.createElement('div');this.element.className='opath-calendar application';this.element.innerHTML='<div class="window-content"></div>';document.body.append(this.element);}
        this.element.firstChild.innerHTML=template(context);this.rendered=true;this._onRender(context,{});
      }).catch(error=>{setTimeout(()=>{throw error;});});return this;}
      _onRender(){}
    }
    const {fixture}=await import('/tools/ui-fixture.mjs');
    window.confirms=[];
    const f=window.f=await fixture({Application,DialogV2:{confirm:async options=>{window.confirms.push(options.window.title);return true;}}});
    window.toasts=[];for(const kind of ['info','warn','error'])ui.notifications[kind]=message=>window.toasts.push(kind+': '+message);
    CONFIG.SKYFALL={languages:{common:{label:'Comum'},anuri:{label:'Anuri'},draconic:{label:'Dracônico'}}};
    const actor=(id,name,uid,languages,marks={})=>({id,name,type:'character',system:{languages},flags:{quedaco:{languageSkills:marks}},testUserPermission:u=>u.isGM||u.id===uid});
    game.actors=[actor('iris','Íris','alice',['common','anuri','draconic'],{draconic:{interpretar:true,dialogar:false}}),actor('nilo','Nilo','alice',['common']),actor('mirna','Mirna','bob',['common'])];
    const users=game.users;users.get('alice').character=game.actors[0];users.get('bob').character=game.actors[2];
    for(const user of users){user.can=()=>true;user.update=async data=>{user.character=game.actors.find(a=>a.id===data.character);
      // Na mesa, quem refaz as permissões é a conexão da Mestra.
      const me=game.user;game.user=users.get('gm');f.listeners.get('updateUser')(user,data);await new Promise(done=>setTimeout(done,30));game.user=me;
    };}
    foundry.applications.apps={FilePicker:{implementation:{createDirectory:async()=>{},upload:async(source,folder,file)=>({path:URL.createObjectURL(file).replace(/^blob:.*\//,'/assets/moons.svg?')})}}};
    window.as=async id=>{game.user=users.get(id);Object.assign(f.app,{panel:'day',tab:'calendar',view:'cycle',draft:null});f.app.render();await f.app.queue;};
  });
  const settle=async()=>{await page.waitForTimeout(60);await page.evaluate(()=>f.app.queue);};
  const click=async selector=>{await page.locator(selector).first().click();await settle();};
  const text=selector=>page.locator(selector).first().innerText();
  const start=349*240;

  await page.evaluate(()=>as('alice'));
  await click(`.opath-day[data-day="${start+4}"]`);
  assert.equal(await page.evaluate(()=>document.activeElement?.name),'title');
  await page.keyboard.type('Encontro no cais');await page.keyboard.press('Enter');await settle();
  assert.match(await text(`.opath-day[data-day="${start+4}"] .opath-chip`),/Encontro no cais/);
  assert.equal(await page.inputValue('[data-quick-form] [name=title]'),'');ok('clicar no dia, digitar o título e Enter salva');

  // Um feriado e a descrição dele, só de clicar na data.
  const festival=await page.locator('.opath-day.is-festival').first().getAttribute('data-day');
  await click(`.opath-day[data-day="${festival}"] .opath-festival`);
  assert.ok((await text('.opath-holiday p')).length>3);ok('clicar no feriado mostra o que ele é');

  // Texto longo em Anuri, público, com imagem arrastada.
  await click(`.opath-day[data-day="${start+7}"]`);
  await click('[data-quick-form] [data-action-local="new"]');
  await page.fill('.opath-editor [name=title]','O mapa rasgado');
  await page.fill('.opath-editor [name=description]',Array.from({length:60},(_,i)=>`Linha ${i+1} do segredo guardado sob a ponte velha.`).join('\n'));
  await page.selectOption('.opath-editor [name=lang]','anuri');await page.selectOption('.opath-editor [name=visibility]','public');
  assert.equal(await page.locator('.opath-editor [name=lang] option[value=draconic]').isDisabled(),true);ok('idioma que só lê aparece bloqueado para escrever');
  const drop=selector=>page.evaluate(async selector=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=40;canvas.getContext('2d').fillRect(0,0,20,20);
    const blob=await new Promise(done=>canvas.toBlob(done,'image/png')),transfer=new DataTransfer();transfer.items.add(new File([blob],'Mapa.png',{type:'image/png'}));
    document.querySelector(selector).dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
  },selector);
  const thumbs=n=>page.waitForFunction(n=>document.querySelectorAll('.opath-thumbs img').length===n,n,{timeout:5000}).catch(async()=>{throw new Error('imagens: '+await page.evaluate(()=>JSON.stringify(toasts)));});
  await drop('.opath-dropzone');await thumbs(1);await drop('.opath-editor textarea');await thumbs(2);
  assert.equal(await page.inputValue('.opath-editor [name=title]'),'O mapa rasgado');
  assert.equal(await page.inputValue('.opath-editor [name=lang]'),'anuri');ok('arrastar imagens não perde o texto');
  // O relógio andando no meio da escrita também não.
  await page.locator('.opath-editor [name=description]').evaluate(el=>{el.focus();el.setSelectionRange(10,10);});
  await page.evaluate(()=>f.listeners.get('updateWorldTime')());await settle();
  assert.deepEqual(await page.evaluate(()=>[document.activeElement.name,document.activeElement.selectionStart]),['description',10]);
  assert.match(await page.inputValue('.opath-editor [name=description]'),/Linha 60/);ok('relógio andando não perde o rascunho');
  await click('[data-remove-image]');await thumbs(1);
  await click('.opath-editor [type=submit]');
  await click('.opath-note-open:has-text("O mapa rasgado")');
  const pages=Number(/ de (\d+)/.exec(await text('[data-page-count]'))[1]);assert.ok(pages>1);
  const flowX=()=>page.evaluate(()=>document.querySelector('.opath-pages-flow').style.transform);
  const before=await flowX();await page.locator('[data-page-step="1"]').click();assert.notEqual(await flowX(),before);
  assert.match(await text('[data-page-count]'),/^2 de/);
  for(let i=2;i<pages;i++)await page.locator('[data-page-step="1"]').click();
  assert.equal(await page.locator('[data-page-step="1"]').isDisabled(),true);
  const last=await page.evaluate(()=>{const box=document.querySelector('[data-pages]').getBoundingClientRect(),img=document.querySelector('.opath-pages-flow img').getBoundingClientRect();return img.left>=box.left-1&&img.right<=box.right+1;});
  assert.equal(last,true);ok(`texto longo vira ${pages} páginas, com a imagem no fim`);

  await page.evaluate(()=>as('bob'));await click(`.opath-day[data-day="${start+7}"]`);
  const shown=await page.locator('.opath-calendar').innerHTML();
  assert.ok(!shown.includes('mapa rasgado')&&!shown.includes('ponte velha'));
  await click('.opath-note-open');assert.match(await text('.opath-notice'),/Anuri — Mirna não entende/);
  assert.equal(await page.locator('[data-edit],[data-archive]').count(),0);ok('quem não sabe o idioma vê a nota, mas não lê nem edita');

  await page.evaluate(()=>as('gm'));await click(`.opath-day[data-day="${start+7}"]`);
  assert.equal(await page.locator('.opath-note-open:has-text("O mapa rasgado")').count(),1);ok('a Mestra lê o original, sem repetição');

  await page.evaluate(()=>as('alice'));await click(`.opath-day[data-day="${start+7}"]`);
  await click('[data-edit]');await page.fill('.opath-editor [name=title]','O mapa inteiro');await click('.opath-editor [type=submit]');
  assert.ok(await page.locator('.opath-note-open:has-text("O mapa inteiro")').count());ok('editar e salvar a própria nota');
  // Esqueceu Anuri: a lista mantém o idioma da nota, e reabrir a mesma nota traz o texto não salvo.
  await page.evaluate(()=>{game.actors[0].system.languages=['common','draconic'];f.listeners.get('updateActor')();});await settle();
  await click('.opath-note [data-edit]');assert.equal(await page.inputValue('.opath-editor [name=lang]'),'anuri');
  await page.fill('.opath-editor [name=description]','Texto ainda não salvo');await click(`.opath-day[data-day="${start+7}"]`);await click('.opath-note [data-edit]');
  assert.equal(await page.inputValue('.opath-editor [name=description]'),'Texto ainda não salvo');ok('reabrir a nota não perde o texto não salvo');
  // Fechar a janela no meio da escrita guarda o rascunho.
  await page.fill('.opath-editor [name=description]','Escrito antes de fechar');assert.equal(await page.evaluate(async()=>{await f.app._preClose({});return f.app.draft.description;}),'Escrito antes de fechar');ok('fechar a janela guarda o rascunho');
  // Publicação pendente: salvou no diário, avisa e não duplica.
  const total=await page.evaluate(()=>{const gm=game.users.activeGM;gm.originalQuery=gm.query;gm.query=async()=>{throw new Error('sem resposta');};return game.journal.get(f.values.get('diaryBooks').alice).pages.length;});
  await click('[data-action-local=discard]');await click(`.opath-day[data-day="${start+8}"]`);await page.selectOption('[data-quick-form] [name=visibility]','public');await page.fill('[data-quick-form] [name=title]','Pendente');await click('[data-quick-form] [type=submit]');
  assert.equal(await page.inputValue('[data-quick-form] [name=title]'),'');
  assert.equal(await page.evaluate(()=>{const gm=game.users.activeGM;gm.query=gm.originalQuery;return game.journal.get(f.values.get('diaryBooks').alice).pages.length;}),total+1);
  assert.ok((await page.evaluate(()=>toasts)).some(t=>/^warn: Texto salvo/.test(t)));ok('publicação pendente avisa e não duplica');
  await page.evaluate(()=>{game.actors[0].system.languages=['common','anuri','draconic'];f.listeners.get('updateActor')();});await click(`.opath-day[data-day="${start+7}"]`);
  await page.evaluate(()=>{window.confirms=[];});await click('.opath-note [data-archive]');
  assert.equal(await page.locator('.opath-note').count(),0);assert.equal(await page.evaluate(()=>confirms.length),2);
  await page.evaluate(()=>as('bob'));await click(`.opath-day[data-day="${start+7}"]`);assert.equal(await page.locator('.opath-note').count(),0);ok('apagar tira a nota de todo mundo');
  await page.evaluate(()=>as('alice'));await click('.opath-more summary');await click('[data-action-local=journal]');await click('[data-action-local=trash]');await click('[data-restore]');
  await click('[data-action-local=trash]');assert.ok(await page.locator('.opath-note-open:has-text("O mapa inteiro")').count());ok('a lixeira devolve a nota');

  await click('[data-action-local=calendar]');await click('[data-action-local=today]');
  await page.selectOption('[name=character]','nilo');await settle();
  assert.equal(await page.locator('[data-quick-form] [name=lang]').count(),0);
  assert.match(await text(`.opath-day[data-day="${start+4}"] .opath-chip.is-locked`),/Íris anotou/);ok('trocar de personagem troca os idiomas');
  await page.selectOption('[name=character]','iris');await settle();

  await click('[data-view=year]');await click('[data-count=solar]');
  assert.equal(await page.locator('.opath-mini').count(),480);
  const marked=await page.locator('.opath-mini.has-note').count();assert.ok(marked>=2);
  await click(`.opath-mini[data-day="${start+4}"]`);assert.match(await text('.opath-notes'),/Encontro no cais/);ok('no Anel, clicar num dia marcado abre as notas dele');

  // Sem personagem ativo, a lista pede para escolher em vez de fingir que já escolheu.
  await page.evaluate(()=>{game.user.character=null;f.listeners.get('updateUser')();});await settle();assert.equal(await page.inputValue('[name=character]'),'');
  await page.selectOption('[name=character]','iris');await settle();assert.equal(await page.inputValue('[name=character]'),'iris');ok('sem personagem ativo, pede para escolher');

  // Soltar uma imagem num dia da grade começa uma nota naquele dia.
  await drop(`.opath-day[data-day="${start+9}"]`);await thumbs(1);
  assert.equal(await page.evaluate(()=>f.app.draft.absoluteDay),start+9);ok('soltar imagem num dia abre uma nota nele');

  // Data pelo formulário, com a janela em solar e o mundo em lunar.
  await page.evaluate(()=>as('gm'));await click('[data-count=solar]');await click(`.opath-day[data-day="${start+9}"]`);await click('.opath-settings-trigger');
  await page.locator('[data-date-form]').evaluate(form=>{for(let el=form;el;el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;form.requestSubmit(form.querySelector('button:not([value=branch]):not([value=calibrate])'));});await settle();
  assert.equal(await page.evaluate(()=>Math.floor(game.time.worldTime/86400)),start+9);ok('mudar a data na contagem solar cai no dia certo');

  assert.deepEqual(errors,[]);assert.deepEqual((await page.evaluate(()=>toasts)).filter(t=>t.startsWith('error')),[]);
  console.log(steps.map(step=>'✔ '+step).join('\n'));
}finally{await browser.close();server.close();}
