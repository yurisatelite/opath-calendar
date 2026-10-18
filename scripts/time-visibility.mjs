import {MODULE_ID as ID} from './identity.mjs';

/** Presentation preference, not a security boundary around Foundry worldTime. */
export function canSeeCampaignTime(game) {
  return game.user.isGM || game.settings.get(ID,'playersSeeTime') !== false;
}

export async function setPlayerTimeVisibility(game,visible) {
  if(!game.user.isGM)throw new Error('Somente a Mestra pode revelar ou ocultar o tempo.');
  if(typeof visible!=='boolean')throw new Error('Visibilidade do tempo inválida.');
  return game.settings.set(ID,'playersSeeTime',visible);
}
