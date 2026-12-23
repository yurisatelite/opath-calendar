import test from 'node:test';
import assert from 'node:assert/strict';
import {mockWorld} from '../tools/mock-world.mjs';
import {createRecords} from '../scripts/records.mjs';
import {MAX_IMAGES,normalizeRecord,recordHTML} from '../scripts/record-model.mjs';

const actor=(id,name,uid,languages,marks={})=>({id,name,type:'character',system:{languages},flags:{quedaco:{languageSkills:marks}},testUserPermission:user=>user.isGM||user.id===uid});
const note={title:'O tesouro',description:'Está sob a ponte velha.',location:'',weather:'',image:'',links:[],visibility:'public',sharedWith:[],repeat:'once',absoluteDay:10,timelineId:'main'};
async function world(){
  const f=mockWorld(),users=f.game.users,settings=f.game.settings;
  for(const [key,value] of Object.entries({diaryBooks:{},timelines:{activeId:'main',branches:[{id:'main',name:'Principal',offsetDays:0,worldTime:0}]}}))settings.register('quedaco-calendario',key,{default:value});
  CONFIG.SKYFALL={languages:{common:{label:'Comum'},anuri:{label:'Anuri'},draconic:{label:'Dracônico'}}};
  users.get('alice').character=actor('iris','Íris','alice',['common','anuri']);
  users.get('bob').character=actor('mirna','Mirna','bob',['common']);
  users.get('carol').character=actor('dorn','Dorn','carol',['common','anuri'],{anuri:{interpretar:true,dialogar:false}});
  const records=createRecords(f.game);records.registerQuery();await records.provision();
  return {...f,users,records,as:id=>{f.game.user=users.get(id);return records.list();}};
}

test('nota pública noutro idioma aparece para todos, mas só quem interpreta consegue ler',async()=>{
  const w=await world();w.as('alice');await w.records.save({...note,lang:'anuri'});
  for(const id of ['alice','gm','carol']){const list=w.as(id);assert.deepEqual(list.map(r=>r.title),['O tesouro'],id);assert.ok(!list[0].scrambled);}
  const [hidden]=w.as('bob');
  assert.equal(w.records.list().length,1);assert.equal(hidden.scrambled,true);assert.equal(hidden.lang,'anuri');
  assert.ok(!JSON.stringify(hidden).includes('tesouro'));assert.ok(!JSON.stringify(hidden).includes('ponte'));
  const visible=w.records.generalJournal().pages.filter(p=>p.testUserPermission(w.users.get('bob'),'OBSERVER'));
  assert.equal(visible.length,1);assert.ok(!visible[0].text.content.includes('ponte'));assert.ok(!visible[0].name.includes('tesouro'));
});

test('aprender o idioma libera a leitura; trocar de personagem retira',async()=>{
  const w=await world();w.as('alice');await w.records.save({...note,lang:'anuri'});
  w.users.get('bob').character=actor('mirna','Mirna','bob',['common','anuri']);
  w.as('gm');await w.records.refreshReaders();assert.deepEqual(w.as('bob').map(r=>r.title),['O tesouro']);
  w.users.get('bob').character=actor('outro','Outro','bob',['common']);
  w.as('gm');await w.records.refreshReaders();assert.equal(w.as('bob')[0].scrambled,true);
});

test('só escreve quem sabe dialogar; quem só lê é recusado',async()=>{
  const w=await world();
  w.as('bob');await assert.rejects(w.records.save({...note,lang:'anuri'}),/não sabe escrever/);
  w.as('carol');await assert.rejects(w.records.save({...note,lang:'anuri'}),/não sabe escrever/);
  await w.records.save({...note,title:'Em Comum'});assert.equal(w.records.list()[0].authorName,'Dorn');
});

test('nota privada noutro idioma não mostra nada além de quem anotou',async()=>{
  const w=await world();w.as('alice');await w.records.save({...note,lang:'anuri',visibility:'private'});
  assert.equal(w.as('carol').length,0);assert.equal(w.as('bob').length,0);assert.equal(w.records.locked().length,1);
});

test('apagar retira a original e a embaralhada, restaurar devolve as duas',async()=>{
  const w=await world();w.as('alice');const uuid=await w.records.save({...note,lang:'anuri'});
  await w.records.archive(uuid,true);assert.equal(w.as('bob').length,0);assert.equal(w.as('gm').filter(r=>!r.archived).length,0);
  w.as('alice');await w.records.archive(uuid,false);assert.equal(w.as('bob').length,1);assert.equal(w.as('carol')[0].title,'O tesouro');
});

test('uma nota aceita várias imagens, sem repetir e com limite',()=>{
  const record=normalizeRecord({...note,image:'a.png',images:['a.png','b.png']});
  assert.deepEqual(record.images,['a.png','b.png']);assert.equal(record.image,'a.png');
  assert.equal((recordHTML(record).match(/<img/g)??[]).length,2);
  assert.throws(()=>normalizeRecord({...note,images:Array.from({length:MAX_IMAGES+1},(_,i)=>i+'.png')}),/até 8 imagens/);
});

test('esqueceu o idioma: a própria nota ainda pode ser corrigida, sem virar Comum',async()=>{
  const w=await world();w.as('alice');const uuid=await w.records.save({...note,lang:'anuri'});
  w.users.get('alice').character=actor('iris','Íris','alice',['common','draconic']);
  await w.records.save({...note,title:'O tesouro real',lang:'anuri'},uuid);
  assert.equal(w.records.list()[0].lang,'anuri');assert.equal(w.as('bob')[0].scrambled,true);
  w.as('alice');await assert.rejects(w.records.save({...note,lang:'anuri'}),/não sabe escrever/);
});

test('sem a Mestra, trocar de personagem ou esquecer o idioma já fecha a leitura',async()=>{
  const w=await world();w.as('alice');await w.records.save({...note,lang:'anuri'});await w.records.save({...note,title:'Diário da Íris',visibility:'private',absoluteDay:11});
  const copy=w.as('carol')[0];assert.equal(copy.title,'O tesouro');
  w.users.get('carol').character=actor('dorn','Dorn','carol',['common']);
  const [seen]=w.as('carol');assert.equal(seen.scrambled,true);assert.ok(!JSON.stringify(seen).includes('tesouro')&&!JSON.stringify(seen).includes('ponte'));
  await assert.rejects(w.records.open(copy.uuid),/não entende/);
  w.users.get('alice').character=actor('nilo','Nilo','alice',['common']);
  const mine=w.as('alice');assert.equal(mine.length,1);assert.equal(mine[0].scrambled,true);
  assert.deepEqual(w.records.locked().map(r=>r.authorName),['Íris']);
});

test('nota com referência apagada não trava as outras e some ao ser apagada',async()=>{
  const w=await world(),linked=await w.create({name:'Carta',ownership:{default:2}});
  w.as('alice');const bad=await w.records.save({...note,title:'Com link',lang:'anuri',links:[{uuid:linked.uuid,label:'Carta'}]});await w.records.save({...note,title:'Depois',lang:'anuri'});
  w.registry.delete(linked.uuid);
  w.users.get('carol').character=actor('dorn','Dorn','carol',['common']);
  w.as('gm');assert.equal(await w.records.refreshReaders(),0);
  const open=w.records.generalJournal().pages.filter(p=>!p.flags['quedaco-calendario'].scrambled&&p.testUserPermission(w.users.get('carol'),'OBSERVER'));
  assert.equal(open.length,0);
  w.as('alice');await w.records.archive(bad,true);
  assert.ok(!w.records.generalJournal().pages.some(p=>p.flags['quedaco-calendario'].sourceUuid===bad));
});
