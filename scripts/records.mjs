import {ID} from './timelines.mjs';
import {normalizeRecord, recordOwnership, recordHTML, escapeHTML, scrambledRecord, scrambledNotice} from './record-model.mjs';
import {COMMON, activeActor, canInterpret, canDialogue} from './languages.mjs';
/** Id fixo da versão embaralhada: todas as conexões da Mestra chegam ao mesmo. */
const scrambledId=id=>Array.from(id).reverse().join('');
const QUERY=`${ID}.syncRecord`;
export const GENERAL_NAME='Registros do Calendário';
export function createRecords(game) {
  let queue=Promise.resolve();
  const users=() => Array.from(game.users);
  const books=() => game.settings.get(ID,'diaryBooks')??{};
  const bookOwner=journalId => Object.entries(books()).find(([,id])=>id===journalId)?.[0];
  const isSource=page => !!bookOwner(page?.parent?.id) && !!page?.flags?.[ID]?.record;
  const isReadable=doc => doc?.testUserPermission?.(game.user,'OBSERVER');
  const generalJournal=() => Array.from(game.journal).find(j=>j.flags[ID]?.generalJournal);
  const allCopies=sourceUuid => Array.from(generalJournal()?.pages??[]).filter(p=>p.flags[ID]?.sourceUuid===sourceUuid);
  const copiesOf=(sourceUuid,scrambled) => allCopies(sourceUuid).filter(p=>!!p.flags[ID].scrambled===scrambled);
  /** Notas antigas não têm personagem; sem personagem ativo, a pessoa vê todas as suas. */
  const writesAsNow=(record,user=game.user) => {const active=activeActor(user);return user.isGM||!record?.actorId||!active||active.id===record.actorId;};
  /**
   * O que esta pessoa vê de uma cópia do jornal geral agora. Confere o personagem ativo aqui também:
   * as permissões gravadas só mudam quando a Mestra está conectada.
   */
  function viewOf(page) {
    const {record,scrambled}=page.flags[ID]??{};
    if(!record||!isReadable(page)) return null;
    if(scrambled||game.user.isGM) return record;
    const mine=record.authorId===game.user.id,asAuthor=mine&&writesAsNow(record);
    if(mine&&!asAuthor&&record.visibility!=='public') return null;
    return asAuthor||canInterpret(activeActor(game.user),record.lang??COMMON)?record:scrambledRecord(record);
  }
  const readableCopy=sourceUuid => [...copiesOf(sourceUuid,false),...copiesOf(sourceUuid,true)].find(viewOf);
  /** A cópia tem id fixo; todas as conexões da Mestra escolhem a mesma e retiram as repetidas. */
  async function singleCopy(pageUuid,id,scrambled) {
    const [keep,...extra]=copiesOf(pageUuid,scrambled).sort((a,b)=>(b.id===id)-(a.id===id)||(a.id<b.id?-1:1));
    if(extra.length) try {await keep.parent.deleteEmbeddedDocuments('JournalEntryPage',extra.map(p=>p.id));}
    catch(error) {if(copiesOf(pageUuid,scrambled).length>1) throw error;}
    return keep;
  }
  /** Cria, atualiza ou (sem `data`) retira uma das duas versões da anotação no jornal geral. */
  async function writeCopy(pageUuid,id,scrambled,data) {
    const copy=await singleCopy(pageUuid,id,scrambled);
    if(!data) {if(copy) await copy.parent.deleteEmbeddedDocuments('JournalEntryPage',[copy.id]);return;}
    const {record,ownership,content}=data;
    const refresh=doc=>doc.update({name:record.title,ownership,sort:record.absoluteDay,'text.content':content,[`flags.${ID}.record`]:record});
    if(copy) return refresh(copy);
    try {await (await ensureGeneral()).createEmbeddedDocuments('JournalEntryPage',[{_id:id,name:record.title,type:'text',sort:record.absoluteDay,ownership,text:{content,format:1},flags:{[ID]:{sourceUuid:pageUuid,record,...(scrambled?{scrambled:true}:{})}}}],{keepId:true});}
    catch(error) {
      // Outra conexão da Mestra criou a mesma cópia primeiro.
      const created=copiesOf(pageUuid,scrambled)[0];
      if(!created) throw error;
      await refresh(created);
    }
  }
  /** Um só jornal para todos; cada página abre apenas para quem o autor liberou. */
  async function ensureGeneral() {
    return generalJournal()??JournalEntry.create({name:GENERAL_NAME,ownership:{default:2},flags:{[ID]:{generalJournal:true}}});
  }
  function canEdit(page,user=game.user) {return isSource(page)&&(user.isGM||bookOwner(page.parent.id)===user.id);}
  function gmOnline() {return game.user.isGM || !!game.users.activeGM?.active;}
  async function sync(pageUuid) {
    if (!game.user.isGM) throw new Error('A sincronização é executada pela Mestra.');
    const page=await fromUuid(pageUuid);
    if (!isSource(page)) throw new Error('Registro de origem inválido.');
    const author=game.users.get(bookOwner(page.parent.id));
    const input=page.flags[ID].record;
    // Na lixeira nada é validado: apagar sempre retira as cópias, mesmo com referência ou jogador que não existe mais.
    if(input.archived) {await writeCopy(pageUuid,page.id,false,null);await writeCopy(pageUuid,scrambledId(page.id),true,null);return {ok:true,revision:input.revision};}
    if(!author) throw new Error('O autor não existe mais neste mundo.');
    const record=normalizeRecord({...input,title:page.name,sharedWith:(input.sharedWith??[]).filter(id=>game.users.get(id)&&!game.users.get(id).isGM)},users());
    if (record.historicalKey&&!author.isGM) throw new Error('Somente a Mestra cadastra históricos.');
    if (!game.settings.get(ID,'timelines')?.branches.some(b=>b.id===record.timelineId)) throw new Error('Linha do tempo não encontrada.');
    // Uma referência apagada ou fechada para o autor sai da cópia, sem travar a anotação.
    const links=[];
    for (const link of record.links) if((await fromUuid(link.uuid))?.testUserPermission?.(author,'OBSERVER')) links.push(link);
    record.links=links;
    // Até a 0.4.4 cada registro compartilhado virava um Journal solto: recolhe a cópia, sem apagar.
    for(const old of Array.from(game.journal).filter(j=>j.flags[ID]?.sourceUuid===pageUuid&&!j.flags[ID].retired))
      await old.update({ownership:Object.fromEntries([['default',0],...users().map(u=>[u.id,u.isGM?3:0])]),[`flags.${ID}.retired`]:true});
    // Nota só da Mestra fica fora do jornal geral.
    if(author.isGM&&record.visibility==='private') {
      await writeCopy(pageUuid,page.id,false,null);await writeCopy(pageUuid,scrambledId(page.id),true,null);
      return {ok:true,revision:record.revision};
    }
    const base=recordOwnership(record,users()),common=record.lang===COMMON;
    const ownNow=user=>user.id===author.id&&writesAsNow(record,user);
    const reads=user=>user.isGM||common||ownNow(user)||canInterpret(activeActor(user),record.lang);
    const by=`<p><em>Anotado por ${escapeHTML(record.authorName||author.name)}</em></p>`,shared={...record,authorId:author.id};
    const original={default:common?base.default:0},hidden={default:base.default};
    for(const user of users()) {
      const allowed=ownNow(user)&&!user.isGM?2:base[user.id];
      original[user.id]=reads(user)?allowed:0;
      hidden[user.id]=user.isGM?3:reads(user)?0:allowed;
    }
    await writeCopy(pageUuid,page.id,false,{record:shared,ownership:original,content:by+page.text.content});
    const illegible=scrambledRecord(shared);
    await writeCopy(pageUuid,scrambledId(page.id),true,common||record.visibility==='private'?null:{record:illegible,ownership:hidden,content:`<p><em>${escapeHTML(scrambledNotice(record))}</em></p>${by}${recordHTML(illegible)}`});
    return {ok:true,revision:record.revision};
  }
  function schedule(pageUuid) {
    const action=queue.then(()=>sync(pageUuid)); queue=action.catch(()=>{}); return action;
  }
  /** Uma anotação com problema não impede as outras de atualizar. */
  async function syncAll(pages) {
    let failed=0;
    for(const page of pages) try {await schedule(page.uuid);}catch(error) {failed++;console.warn(`${ID} | ${page.name}: ${error.message}`);}
    return failed;
  }
  const sourcePages=() => Object.values(books()).flatMap(id=>Array.from(game.journal.get(id)?.pages??[])).filter(isSource);
  async function synchronize(page) {
    const gm=game.users.activeGM;
    if(game.user.isGM&&(!gm||gm.id===game.user.id)) return schedule(page.uuid);
    if(!gm?.active && page.flags[ID].record.visibility==='private') return {ok:true};
    if(!gm?.active) throw new Error('Registro salvo. Conecte a Mestra para atualizar o compartilhamento.');
    return gm.query(QUERY,{pageUuid:page.uuid},{timeout:20000});
  }
  /** Muda só quem pode ler; o texto do diário fica como está. */
  async function setVisibility(uuid,changes) {
    const page=await fromUuid(uuid),old=page?.flags?.[ID]?.record;
    await page.update({[`flags.${ID}.record`]:{...old,...changes,revision:globalThis.crypto.randomUUID()}});
    await synchronize(page);
  }
  return {
    canEdit,isSource,bookOwner,generalJournal,
    /** Personagem ativo ou idiomas mudaram: refaz quem lê a original e quem vê a embaralhada. */
    refreshReaders:() => syncAll(sourcePages().filter(page=>{const record=page.flags[ID].record;return !record.archived&&(record.actorId||(record.lang??COMMON)!==COMMON);})),
    registerQuery:() => {CONFIG.queries[QUERY]=({pageUuid}) => schedule(pageUuid);},
    provision:async () => {
      if(!game.user.isGM) return;
      const mapping={...books()};
      for(const user of users().filter(u=>u.role>0)) {
        if(game.journal.get(mapping[user.id])) continue;
        const book=await JournalEntry.create({name:`QUEDAÇO — Diário de ${user.name}`,ownership:{default:0,[user.id]:3},flags:{[ID]:{diaryBook:true}}});
        mapping[user.id]=book.id;
      }
      await game.settings.set(ID,'diaryBooks',mapping);
      await ensureGeneral();
      const gmBook=game.journal.get(mapping[game.user.id]);
      for(const journal of Array.from(game.journal)) {
        const old=journal.flags[ID]?.event;
        if(!old||journal.flags[ID]?.migratedTo) continue;
        const record=normalizeRecord({...old,title:journal.name,location:'',weather:'',image:'',links:[],sharedWith:[],timelineId:'main',visibility:old.private?'private':'public',revision:globalThis.crypto.randomUUID()},users());
        let page=gmBook.pages.find(p=>p.flags[ID]?.legacyUuid===journal.uuid);
        if(!page)[page]=await gmBook.createEmbeddedDocuments('JournalEntryPage',[{name:record.title,type:'text',text:{content:recordHTML(record),format:1},flags:{[ID]:{record,legacyUuid:journal.uuid}}}]);
        await schedule(page.uuid);
        await journal.update({[`flags.${ID}.migratedTo`]:page.uuid,ownership:Object.fromEntries([['default',0],...users().map(u=>[u.id,u.isGM?3:0])])});
      }
      await syncAll(sourcePages());
    },
    list:() => {
      const result=[], sourceSeen=new Set();
      for(const journal of game.journal) {
        if(!isReadable(journal)) continue;
        if(bookOwner(journal.id)) for(const page of journal.pages) {
          const record=page.flags[ID]?.record;
          if(record&&isReadable(page)&&writesAsNow(record)) {sourceSeen.add(page.uuid);result.push({...record,title:page.name,uuid:page.uuid,authorId:bookOwner(journal.id),source:true,canEdit:canEdit(page)});}
        }
      }
      for(const page of generalJournal()?.pages??[]) {
        const {sourceUuid}=page.flags[ID]??{},record=sourceSeen.has(sourceUuid)?null:viewOf(page);
        if(record) {sourceSeen.add(sourceUuid);result.push({...record,title:record.scrambled?record.title:page.name,uuid:page.uuid,source:false,canEdit:false});}
      }
      for(const journal of game.journal) {
        if(!isReadable(journal)||journal.flags[ID]?.retired) continue;
        const sourceUuid=journal.flags[ID]?.sourceUuid;
        if(sourceUuid) {if(!sourceSeen.has(sourceUuid)&&journal.flags[ID].record) result.push({...journal.flags[ID].record,title:journal.name,uuid:journal.uuid,source:false,canEdit:false});}
        else if(journal.flags[ID]?.event&&!journal.flags[ID]?.migratedTo) {
          const legacy=journal.flags[ID].event;
          result.push({...legacy,title:journal.name,uuid:journal.uuid,timelineId:'main',visibility:legacy.private?'private':'public',source:false,canEdit:game.user.isGM,legacy:true});
        }
      }
      return result;
    },
    /** Registros de outras pessoas que existem, mas não foram liberados: só autor e data. */
    locked:() => {
      const result=[];
      for(const [authorId,journalId] of Object.entries(books())) {
        if(game.users.get(authorId)?.isGM) continue;
        for(const page of game.journal.get(journalId)?.pages??[]) {
          const record=page.flags[ID]?.record;
          if(!record||record.archived||isReadable(page)&&writesAsNow(record)||readableCopy(page.uuid)) continue;
          result.push({authorId,...(record.authorName?{authorName:record.authorName}:{}),absoluteDay:record.absoluteDay,timelineId:record.timelineId,repeat:record.repeat??'once'});
        }
      }
      return result;
    },
    release:async (uuid, released) => {
      const page=await fromUuid(uuid);
      if(!canEdit(page)) throw new Error('Você só pode liberar seus próprios registros.');
      if(page.flags[ID].record.historicalKey) throw new Error('Históricos são exclusivos da Mestra.');
      if(!gmOnline()) throw new Error('Conecte a Mestra para liberar ou recolher um registro.');
      await setVisibility(uuid,{visibility:released?'public':'private'});
    },
    save:async (input, uuid=null) => {
      let existing=uuid?await fromUuid(uuid):null;
      if(existing&&!canEdit(existing)) throw new Error('Você só pode editar seus próprios registros.');
      const old=existing?.flags[ID]?.record;
      if(old?.historicalKey) input={...input,historicalKey:old.historicalKey,absoluteDay:old.absoluteDay};
      const actor=game.user.isGM?null:activeActor(game.user);
      // Corrigir a própria nota no idioma em que ela já está é sempre possível.
      if(!game.user.isGM&&!canDialogue(actor,input.lang||COMMON)&&!(old&&(old.lang??COMMON)===input.lang)) throw new Error('Seu personagem não sabe escrever neste idioma.');
      // Quem assina é o personagem ativo; ao editar, a assinatura original fica.
      input={...input,actorId:old?old.actorId??null:actor?.id??null,authorName:old?old.authorName??'':actor?.name??''};
      const record=normalizeRecord({...input,revision:globalThis.crypto.randomUUID()},users());
      if(record.historicalKey&&!game.user.isGM) throw new Error('Históricos são exclusivos da Mestra.');
      if((record.visibility!=='private'||old&&old.visibility!=='private')&&!gmOnline()) throw new Error('Conecte a Mestra para publicar, despublicar ou editar um registro compartilhado.');
      for(const link of record.links) {const doc=await fromUuid(link.uuid);if(!isReadable(doc)) throw new Error('Você não tem acesso a uma referência anexada.');}
      const book=game.journal.get(books()[game.user.id]);
      if(!book) throw new Error('A Mestra precisa entrar no mundo para preparar seu diário.');
      const source={name:record.title,type:'text',text:{content:recordHTML(record),format:1},flags:{[ID]:{record}}};
      if(existing) await existing.update({name:source.name,'text.content':source.text.content,[`flags.${ID}.record`]:record});
      else [existing]=await book.createEmbeddedDocuments('JournalEntryPage',[source]);
      try {await synchronize(existing);}catch(error){throw Object.assign(new Error(`Texto salvo no diário; publicação pendente: ${error.message}`),{uuid:existing.uuid});}
      return existing.uuid;
    },
    archive:async (uuid, archived) => {
      const page=await fromUuid(uuid);
      if(!canEdit(page)) throw new Error('Você só pode arquivar seus próprios registros.');
      const old=page.flags[ID].record;
      if(old.visibility!=='private'&&!gmOnline()) throw new Error('Conecte a Mestra para retirar o registro compartilhado.');
      await setVisibility(uuid,{archived});
    },
    sync:schedule,
    open:async uuid => {
      const doc=readableCopy(uuid)??await fromUuid(uuid); if(!isReadable(doc)||isSource(doc)&&!writesAsNow(doc.flags[ID].record)) throw new Error('Anotação indisponível para você.');
      const copy=doc.parent&&doc.flags?.[ID]?.sourceUuid&&!doc.flags[ID].scrambled,view=copy&&viewOf(doc);
      if(copy&&(!view||view.scrambled)) throw new Error('Seu personagem não entende o idioma desta anotação.');
      if(doc.documentName==='JournalEntryPage') return doc.parent.sheet.render(true,{pageId:doc.id});
      return doc.sheet.render(true);
    }
  };
}
