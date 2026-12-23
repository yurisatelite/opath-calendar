import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import Handlebars from 'handlebars';
import {fixture} from '../tools/ui-fixture.mjs';
import {CAPABILITY_METHODS} from '../scripts/family-api.mjs';

test('Foundry bootstrap and template render both calendars, GM controls and safe player notes', async () => {
  const f = await fixture();
  const api=f.game.modules.get('quedaco-calendario').api;
  assert.equal(api.id,'quedaco-calendario');assert.equal(api.family,'quedaco');assert.equal(api.contractVersion,1);
  assert.equal(api.title,'QUEDAÇO - Calendário');assert.equal(api.version,'0.4.1');
  assert.ok(f.emitted.some(([hook,descriptor])=>hook==='quedaco:register'&&descriptor===api));
  assert.equal(f.game.modules.has('quedaco'),false);
  for(const [cap,value]of Object.entries(api.capabilities))if(value)assert.equal(typeof api[CAPABILITY_METHODS[cap]],'function');
  const stateBefore=JSON.stringify([...f.values]),timeBefore=f.game.time.worldTime,journalCount=f.game.journal.length;
  assert.equal(api.getStatus().ready,true);api.getStatus();api.getCurrentTime();
  assert.equal(JSON.stringify([...f.values]),stateBefore);assert.equal(f.game.time.worldTime,timeBefore);assert.equal(f.game.journal.length,journalCount);
  const state=api.getTimelines();state.branches[0].name='Alteração externa';assert.notEqual(f.values.get('timelines').branches[0].name,'Alteração externa');
  const source = await readFile(new URL('../templates/calendar.hbs', import.meta.url), 'utf8');
  const template = Handlebars.compile(source);
  let html = template(await f.app._prepareContext());
  assert.ok(!html.includes('class="opath-tabs"'));
  assert.ok(html.includes('class="opath-settings-trigger"'));
  assert.ok(html.includes('data-view="year"'));assert.ok(html.includes('data-count="solar"'));
  assert.ok(html.includes('class="opath-diary-launch"'));
  // Um Ciclo tem 15 dias; o Anel lunar, 240 (mais um botão por Ciclo, que abre o primeiro dia).
  const dayButtons=text=>(text.match(/class="opath-(?:day|mini) [^"]*" data-day=/g)??[]).length;
  assert.equal(dayButtons(html),15);
  assert.ok(html.includes('Segredo da Mestra'));
  f.app.view='year';html=template(await f.app._prepareContext());
  assert.equal(dayButtons(html),240);assert.equal((html.match(/class="opath-cycle-name"/g)??[]).length,16);
  f.app.view='cycle';f.app.tab='clock';assert.ok(template(await f.app._prepareContext()).includes('data-date-form'));f.app.tab='calendar';
  f.app.newDraft();
  f.app.draft.description='<script>alert(1)</script>';
  const editor=template(await f.app._prepareContext());
  assert.ok(editor.includes('data-record-form'));
  assert.ok(editor.includes('&lt;script&gt;'));
  f.app.tab='calendar';
  assert.ok(!html.includes('<script>alert'));
  const sourcePage=f.game.journal.get(f.values.get('diaryBooks').gm).pages[0];
  let archiveClick,confirmations=0;
  const archiveButton={dataset:{archive:sourcePage.uuid},addEventListener:(type,fn)=>{archiveClick=fn;}};
  f.app.element={querySelector:()=>null,querySelectorAll:selector=>selector==='[data-archive]'?[archiveButton]:[]};
  foundry.applications.api.DialogV2.confirm=async()=>++confirmations===1;
  f.app._onRender(await f.app._prepareContext(),{});
  await archiveClick();
  assert.equal(confirmations,2);
  assert.equal(sourcePage.flags['quedaco-calendario'].record.archived,false);
  confirmations=0;foundry.applications.api.DialogV2.confirm=async()=>{confirmations++;return true;};
  await archiveClick();
  assert.equal(confirmations,2);
  assert.equal(sourcePage.flags['quedaco-calendario'].record.archived,true);
  // Restore before checking the public/player calendar.
  await sourcePage.update({'flags.quedaco-calendario.record.archived':false});
  await CONFIG.queries['quedaco-calendario.syncRecord']({pageUuid:sourcePage.uuid});
  f.app.element=null;
  const before = f.game.time.worldTime;
  await f.game.settings.set('quedaco-calendario','mode','solar');
  html = template(await f.app._prepareContext());
  assert.ok(html.includes('volta 2 de 2'));
  f.app.view='year';html=template(await f.app._prepareContext());f.app.view='cycle';
  assert.equal(dayButtons(html),480);
  // A escolha desta janela não mexe na configuração do mundo.
  f.app.count='lunar';assert.equal((await f.app._prepareContext()).solar,false);assert.equal(f.values.get('mode'),'solar');f.app.count=null;
  assert.equal(f.game.time.worldTime, before);
  f.game.user=f.game.users.get('alice');
  html = template(await f.app._prepareContext());
  assert.ok(!html.includes('class="opath-settings-trigger"'));
  assert.ok(!html.includes('Segredo da Mestra'));
  assert.ok(html.includes('Viagem da guilda'));
  assert.ok(api.getDayRecords().every(record=>!Object.hasOwn(record,'description')&&!Object.hasOwn(record,'links')));
  assert.ok(api.getTimelines().branches.length===1);
  assert.ok(!html.includes('data-date-form'));
  assert.ok(!html.includes('data-advance='));
  assert.ok(!html.includes('name="branch"'));
  assert.ok(!html.includes('Definir como dia atual'));
  f.app.newDraft();
  html=template(await f.app._prepareContext());
  assert.ok(html.includes('data-record-form'));
  assert.ok(html.includes('Jogadores escolhidos'));
  assert.ok(html.includes('class="opath-grid"'),'escrever não tira o calendário da tela');
  assert.equal(f.listeners.get('preDeleteJournalEntry')(f.game.journal.get(f.values.get('diaryBooks').alice)),false);
  let notices=[];ui.notifications.info=message=>notices.push(message);
  const worldHook=f.listeners.get('updateWorldTime');
  f.game.user=f.game.users.get('gm');
  f.game.time.worldTime+=86400;worldHook();worldHook();
  assert.equal(notices.filter(n=>n.includes('Feriado')).length,1);
  f.game.user=f.game.users.get('alice');f.game.time.worldTime+=240*86400;worldHook();
  assert.equal(notices.filter(n=>n.includes('Feriado')).length,1);
  f.app.newDraft();await f.app._prepareContext();
  const nativeFormData=globalThis.FormData;
  try{
    const values={title:'Rascunho durante o relógio',description:'Texto digitado e ainda não salvo',location:'Alberich',weather:'Chuva',image:'',visibility:'private',repeat:'once'};
    globalThis.FormData=class{get(name){return values[name];}getAll(){return [];}};
    f.app.element={querySelector:selector=>selector==='[data-record-form]'?{}:null};f.app.skipCapture=false;
    f.game.time.worldTime+=3600;const refreshed=await f.app._prepareContext();
    assert.equal(refreshed.draft.description,values.description);
    assert.equal(refreshed.draft.title,values.title);
  }finally{globalThis.FormData=nativeFormData;f.app.element=null;}
  f.game.user=f.game.users.get('gm');
  f.game.modules.delete('smalltime');
  assert.equal(api.getClockStatus().engine,'native');
  assert.equal(api.capabilities.daylightControl,true);
  f.app.tab='clock';html=template(await f.app._prepareContext());
  assert.ok(html.includes('data-light-form'));assert.ok(html.includes('data-time-form'));
  assert.ok(!html.includes('data-clock-mode'));assert.ok(html.includes('Ativar iluminação')||html.includes('Desativar iluminação'));
  assert.ok(html.includes('QUEDAÇO nativo'));
  f.game.user=f.game.users.get('alice');html=template(await f.app._prepareContext());
  assert.ok(!html.includes('data-light-form'));assert.ok(!html.includes('data-time-form'));
  await assert.rejects(api.setPlayerTimeVisibility(false),/Mestra/);
  f.game.user=f.game.users.get('gm');
  const beforeHiding=f.game.time.worldTime;
  await api.setPlayerTimeVisibility(false);
  html=template(await f.app._prepareContext());
  assert.ok(html.includes('Revelar data e hora aos jogadores'));
  assert.equal(api.canSeeCampaignTime(),true);
  f.game.user=f.game.users.get('alice');
  for(const tab of ['calendar','clock','reader','journal']){
    f.app.tab=tab;const hidden=await f.app._prepareContext();html=template(hidden);
    assert.ok(html.includes('Data e hora ocultadas pela Mestra.'));
    assert.ok(!html.includes('data-day='));assert.ok(!html.includes(hidden.currentLabel));assert.ok(!html.includes(hidden.currentTime));
    assert.ok(!html.includes('data-action-local="time-visibility"'));
    assert.ok(html.includes('Meus registros'));
  }
  f.game.user=f.game.users.get('gm');await api.setPlayerTimeVisibility(true);
  f.game.user=f.game.users.get('alice');f.app.tab='calendar';html=template(await f.app._prepareContext());
  assert.ok(html.includes('data-day='));assert.equal(f.game.time.worldTime,beforeHiding);
  f.game.user=f.game.users.get('gm');
  const timeBeforeSeasons=f.game.time.worldTime;
  for(const offset of [0,2]){
    await f.game.settings.set('quedaco-calendario','seasonOffset',offset);
    for(const absoluteDay of [0,119,120,239,240,359,360,479,480,-1,-120,-121]){
      f.game.time.worldTime=absoluteDay*86400;
      for(const mode of ['lunar','solar']){
        await f.game.settings.set('quedaco-calendario','mode',mode);
        const c=await f.app._prepareContext();
        const today=c.weeks.flatMap(w=>w.days).filter(d=>d.state.includes('is-today'));
        assert.equal(today.length,1);assert.equal(today[0].absoluteDay,absoluteDay);
        f.app.view='year';const year=await f.app._prepareContext();f.app.view='cycle';
        const row=year.seasonRows.filter(s=>s.cycles.some(k=>k.days.some(d=>d.absoluteDay===absoluteDay)));
        assert.equal(row.length,1);assert.equal(row[0].name,c.current.season);
      }
    }
  }
  f.game.time.worldTime=timeBeforeSeasons;
  const preservedDraft=f.app.draft;f.app.tab='clock';api.open();
  assert.equal(f.app.tab,'calendar');assert.equal(f.app.draft,preservedDraft);
});

test('manifest ships runtime files without requiring SmallTime', async () => {
  const manifest = JSON.parse(await readFile(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal((manifest.relationships.requires??[]).length,0);
  assert.ok(manifest.relationships.recommends.some(r=>r.id==='smalltime'));
  for (const file of [...manifest.esmodules, ...manifest.styles, 'templates/calendar.hbs','assets/moons.svg']) await readFile(new URL(`../${file}`, import.meta.url));
});
