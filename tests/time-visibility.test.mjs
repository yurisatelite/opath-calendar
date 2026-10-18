import test from 'node:test';
import assert from 'node:assert/strict';
import {canSeeCampaignTime,setPlayerTimeVisibility} from '../scripts/time-visibility.mjs';
import {mockWorld} from '../tools/mock-world.mjs';

test('only GM toggles player time visibility without touching clock or journals',async()=>{
  const {game}=mockWorld(),beforeTime=game.time.worldTime,beforeBooks=game.journal.length;
  assert.equal(canSeeCampaignTime(game),true);
  await setPlayerTimeVisibility(game,false);
  assert.equal(canSeeCampaignTime(game),true);
  game.user=game.users.get('alice');
  assert.equal(canSeeCampaignTime(game),false);
  await assert.rejects(setPlayerTimeVisibility(game,true),/Mestra/);
  game.user=game.users.get('gm');
  await assert.rejects(setPlayerTimeVisibility(game,'true'),/inválida/);
  await setPlayerTimeVisibility(game,true);
  game.user=game.users.get('alice');assert.equal(canSeeCampaignTime(game),true);
  assert.equal(game.time.worldTime,beforeTime);assert.equal(game.journal.length,beforeBooks);
});
