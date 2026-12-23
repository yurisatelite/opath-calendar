import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecords,GENERAL_NAME} from '../scripts/records.mjs';
import {createImages,imageFromDrop} from '../scripts/images.mjs';
import {mockWorld} from '../tools/mock-world.mjs';
const CAL='quedaco-calendario';
const note=(extra={})=>({title:'A praça',description:'Choveu ao chegar.',location:'Alberich',weather:'Chuva',image:'',links:[],visibility:'private',sharedWith:[],repeat:'once',absoluteDay:240,timelineId:'main',...extra});
async function setup(){const f=mockWorld();f.values.set('diaryBooks',{});f.values.set('timelines',{activeId:'main',branches:[{id:'main'}]});const service=createRecords(f.game);service.registerQuery();await service.provision();const as=id=>{f.game.user=f.game.users.get(id);};const general=()=>f.game.journal.filter(j=>j.flags[CAL]?.generalJournal);return {...f,service,as,general};}

test('existe um único jornal geral, visível a todos, com uma página por registro',async()=>{
  const f=await setup();assert.equal(f.general().length,1);assert.equal(f.general()[0].name,GENERAL_NAME);assert.equal(f.general()[0].ownership.default,2);
  f.as('alice');await f.service.save(note({title:'Um',visibility:'public'}));await f.service.save(note({title:'Dois'}));
  f.as('bob');await f.service.save(note({title:'Três',visibility:'public'}));
  assert.deepEqual(f.general()[0].pages.map(p=>p.name).sort(),['Dois','Três','Um']);
  assert.ok(f.general()[0].pages[0].text.content.includes('Alice'));
  f.as('gm');await f.service.provision();assert.equal(f.general().length,1);assert.equal(f.general()[0].pages.length,3);
  assert.equal(f.game.journal.filter(j=>j.flags[CAL]?.sourceUuid).length,0);
});
test('os outros sabem quem anotou e quando, sem título nem texto, até liberar',async()=>{
  const f=await setup();f.as('alice');const uuid=await f.service.save(note());
  f.as('bob');assert.equal(f.service.list().length,0);
  assert.deepEqual(f.service.locked(),[{authorId:'alice',absoluteDay:240,timelineId:'main',repeat:'once'}]);
  await assert.rejects(f.service.release(uuid,true),/próprios/);
  const page=f.general()[0].pages[0];assert.equal(page.testUserPermission(f.game.user,'OBSERVER'),false);
  f.as('alice');assert.equal(f.service.locked().length,0);await f.service.release(uuid,true);
  f.as('bob');assert.equal(f.service.locked().length,0);assert.equal(f.service.list()[0].title,'A praça');assert.equal(page.testUserPermission(f.game.user,'OBSERVER'),true);
  f.as('alice');await f.service.release(uuid,false);
  f.as('bob');assert.equal(f.service.list().length,0);assert.equal(f.service.locked().length,1);assert.equal(page.testUserPermission(f.game.user,'OBSERVER'),false);
});
test('nota particular da Mestra não aparece para jogadores; lixeira tira a página e restaurar devolve',async()=>{
  const f=await setup();await f.service.save(note({title:'Emboscada'}));
  assert.equal(f.general()[0].pages.length,0);
  f.as('alice');assert.deepEqual(f.service.locked(),[]);
  const uuid=await f.service.save(note({visibility:'public'}));assert.equal(f.general()[0].pages.length,1);
  await f.service.archive(uuid,true);assert.equal(f.general()[0].pages.length,0);
  f.as('bob');assert.deepEqual(f.service.locked(),[]);assert.equal(f.service.list().length,0);
  f.as('alice');await f.service.archive(uuid,false);assert.equal(f.general()[0].pages.length,1);
});
test('cópias soltas da versão antiga deixam de aparecer sem serem apagadas',async()=>{
  const f=await setup();f.as('alice');const uuid=await f.service.save(note({visibility:'public'}));
  const old=await f.create({name:'A praça',ownership:{default:2,bob:2},flags:{[CAL]:{sourceUuid:uuid,record:note({visibility:'public'})}}});
  f.as('gm');await f.service.provision();
  assert.ok(f.game.journal.get(old.id));assert.equal(old.ownership.default,0);assert.equal(old.ownership.bob,0);
  f.as('bob');assert.equal(f.service.list().length,1);f.as('gm');assert.equal(f.service.list().length,1);
});
test('abrir leva à página do jornal geral e, sem ela, ao diário',async()=>{
  const f=await setup();f.as('alice');f.game.users.activeGM.active=false;const uuid=await f.service.save(note());
  assert.equal((await f.service.open(uuid)).pageId,uuid.split('.').at(-1));
  f.game.users.activeGM.active=true;f.as('gm');await f.service.provision();f.as('alice');
  assert.equal((await f.service.open(uuid)).pageId,f.general()[0].pages[0].id);
});

const file=(type='image/png',size=1000)=>({name:'Foto da Praça.png',type,size});
function images(extra={}){
  const calls=[],game={user:{id:'p',isGM:false,can:()=>false,...extra.user},users:{activeGM:extra.gm===undefined?{active:true,query:async(name,data)=>{calls.push(['query',data]);return {path:'pasta/x.webp'};}}:extra.gm}};
  const service=createImages(game,{shrink:async()=>'data:image/webp;base64,AAAA',upload:async(blob,name)=>{calls.push(['upload',name]);return 'pasta/'+name;},toBlob:async()=>({type:'image/webp',size:3})});
  return {service,calls};
}
test('jogador sem permissão de envio manda a imagem pela Mestra; quem pode envia direto',async()=>{
  const player=images();assert.equal(await player.service.store(file()),'pasta/x.webp');assert.equal(player.calls[0][0],'query');
  const gm=images({user:{isGM:true,can:()=>true}});assert.match(await gm.service.store(file()),/^pasta\/foto-da-praca-.+\.webp$/);
  await assert.rejects(images({gm:null}).service.store(file()),/Mestra/);
  await assert.rejects(player.service.store(file('image/svg+xml')),/PNG/);
  await assert.rejects(player.service.store(file('text/html')),/PNG/);
});
test('a Mestra só grava imagem de verdade e de tamanho limitado',async()=>{
  const gm=images({user:{isGM:true,can:()=>true}});
  for(const data of ['data:text/html;base64,AAAA','https://x/y.png','data:image/svg+xml;base64,AAAA','data:image/webp;base64,'+'A'.repeat(9e6)])await assert.rejects(gm.service.receive({data,name:'x'}),/Imagem/);
  assert.match((await gm.service.receive({data:'data:image/webp;base64,AAAA',name:'../../a b'})).path,/^pasta\/a-b-.+\.webp$/);
  await assert.rejects(images().service.receive({data:'data:image/webp;base64,AAAA',name:'x'}),/Mestra/);
});
test('arrastar reconhece arquivo, imagem do navegador, imagem do Foundry e documento',()=>{
  const drop=(data,files=[])=>imageFromDrop({files,getData:type=>data[type]??''});
  const f=file();assert.deepEqual(drop({},[f]),{file:f});
  assert.deepEqual(drop({'text/html':'<img alt="a" src="https://x.com/a.png?b=1&amp;c=2">'}),{path:'https://x.com/a.png?b=1&c=2'});
  assert.deepEqual(drop({'text/uri-list':'https://x.com/a.png'}),{path:'https://x.com/a.png'});
  assert.deepEqual(drop({'text/plain':'{"type":"Tile","texture":{"src":"mapas/a.webp"}}'}),{path:'mapas/a.webp'});
  assert.deepEqual(drop({'text/plain':'{"type":"Item","uuid":"Item.x"}'}),{uuid:'Item.x'});
  assert.deepEqual(drop({'text/plain':'texto qualquer'}),{});
});
test('a Mestra conectada em dois lugares não duplica a anotação, e cópias antigas são recolhidas',async()=>{
  const f=await setup();const second=createRecords(f.game);
  f.as('alice');const uuid=await f.service.save(note({visibility:'public'}));
  const general=f.general()[0],copy=general.pages[0];
  f.as('gm');await general.deleteEmbeddedDocuments('JournalEntryPage',[copy.id]);
  await Promise.all([f.service.sync(uuid),second.sync(uuid)]);
  assert.equal(general.pages.length,1);
  // Cópia repetida deixada pela 0.5.0: recolher precisa fechar tudo.
  await general.createEmbeddedDocuments('JournalEntryPage',[{name:'A praça',type:'text',ownership:{default:2},text:{content:'repetida',format:1},flags:structuredClone(general.pages[0].flags)}]);
  assert.equal(general.pages.length,2);
  f.as('alice');await f.service.release(uuid,false);
  assert.equal(general.pages.length,1);
  f.as('bob');assert.equal(f.service.list().length,0);
});
