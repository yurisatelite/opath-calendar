import {ID} from './timelines.mjs';
const QUERY=`${ID}.storeImage`,TYPES=/^image\/(png|jpeg|webp|gif)$/,DATA=/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/;
export const IMAGE_FOLDER='quedaco-calendario-imagens';
const MAX_DATA=8e6;

const slug=name=>String(name??'').replace(/\.[a-z0-9]+$/i,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40)||'imagem';

/** O que veio no arrastar: arquivo do computador, imagem de site/Foundry ou documento. */
export function imageFromDrop(transfer){
  const file=Array.from(transfer.files??[]).find(f=>f.type.startsWith('image/'));
  if(file)return {file};
  let data=null;try{data=JSON.parse(transfer.getData('text/plain'));}catch{}
  if(data&&typeof data==='object'){
    if(data.uuid)return {uuid:data.uuid};
    const path=data.texture?.src??data.src??data.img;
    return typeof path==='string'?{path}:{};
  }
  const src=transfer.getData('text/html').match(/<img[^>]*\ssrc=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g,'&');
  const path=src??transfer.getData('text/uri-list').split(/\r?\n/).find(line=>line&&!line.startsWith('#'));
  return path?{path}:{};
}

/** Reduz para no máximo 1600 px: o registro não precisa da foto original e o envio fica leve. */
async function shrinkImage(file){
  const bitmap=await createImageBitmap(file),scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  return canvas.toDataURL('image/webp',.85);
}
async function uploadImage(blob,name){
  const Picker=foundry.applications.apps.FilePicker.implementation;
  try{await Picker.createDirectory('data',IMAGE_FOLDER,{},{notify:false});}catch{/* a pasta já existe */}
  const result=await Picker.upload('data',IMAGE_FOLDER,new File([blob],name,{type:blob.type}),{},{notify:false});
  if(!result?.path)throw new Error('O Foundry recusou o envio da imagem.');
  return result.path;
}

export function createImages(game,{shrink=shrinkImage,upload=uploadImage,toBlob=async data=>(await fetch(data)).blob()}={}){
  const write=async(data,name)=>{
    if(typeof data!=='string'||data.length>MAX_DATA||!DATA.test(data))throw new Error('Imagem inválida ou grande demais.');
    const extension=data.match(/^data:image\/(\w+)/)[1].replace('jpeg','jpg');
    return upload(await toBlob(data),`${slug(name)}-${globalThis.crypto.randomUUID().slice(0,8)}.${extension}`);
  };
  async function receive({data,name}){
    if(!game.user.isGM)throw new Error('O envio é gravado pela Mestra.');
    return {path:await write(data,name)};
  }
  return {
    registerQuery:()=>{CONFIG.queries[QUERY]=receive;},
    receive,
    store:async file=>{
      if(!TYPES.test(file?.type??''))throw new Error('Use uma imagem PNG, JPG, WEBP ou GIF.');
      const data=await shrink(file);
      if(game.user.can('FILES_UPLOAD'))return write(data,file.name);
      const gm=game.users.activeGM;
      if(!gm?.active)throw new Error('A Mestra precisa estar conectada para receber a imagem. Você também pode colar um endereço https.');
      return (await gm.query(QUERY,{data,name:String(file.name??'')},{timeout:60000})).path;
    }
  };
}
