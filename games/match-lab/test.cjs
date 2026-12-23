const assert=require('node:assert/strict');
const test=require('node:test');
const dir=process.argv[2];
const {LocalSession,games}=require(dir+'/shared/match/session.js');
const {practice}=require(dir+'/shared/match/practice.js');
const {digimonPort}=require(dir+'/digimon/engine/localPort.js');
function mock(){
 let send, calls=[],stopped=false;
 const port=digimonPort({onSnapshot(fn){send=fn;return ()=>{stopped=true}},
 async submit(seat,i){calls.push(i);return {ok:i.type!=='playCard'}}});
 const state={turnSeat:0,inputSeat:0,phase:'Main',gameOver:false,players:[
 {seat:0,hand:[{instanceId:'a',playableFromHand:true,digivolveRoutes:[{permanentId:'b',alternateRequirementIndex:-1,projectedCost:2}]}],battleArea:[{permanentId:'b',topCard:{},controllerSeat:0,canAttackPlayer:true,attackablePermanentIds:[],activatableEffectsJson:'[{"instanceId":"a","effectKey":"test"}]'}]},
 {seat:1,battleArea:[]}]};
 function update(extra={},decisions={}){send({views:{0:{...state,...extra}},decisions,events:[],cards:{},rejections:[]})}
 update();return {s:new LocalSession(port),calls,update,close:()=>{port.close();assert(stopped)}};
}
test('Digimon hand, evolution, attack and effect projection from CommandTable',()=>{
 const {s}=mock();assert.deepEqual(s.read(0).view.suggestions.map(x=>x.type),['playCard','digivolve','attack','activateEffect','endPhase']);
 assert.throws(()=>s.read(1));assert.throws(()=>s.read(9));
});
test('Digimon rejection and interrupt routing',async()=>{
 const {s,update,calls,close}=mock();
 assert.equal((await s.play(0,1,{type:'playCard'})).ok,false);
 assert.equal(s.history().length,0);
 update({combatWindow:{seat:1,kind:'block'}});assert.equal(s.read(0).actor,1);
 assert.equal((await s.play(0,2,{type:'attack'})).reason,'waiting');
 update({}, {0:{kind:'optional',seat:0,decisionId:'q'}});
 assert.equal((await s.play(0,3,{type:'endPhase'})).reason,'decision-required');
 assert.equal((await s.play(0,3,{type:'respondDecision',decisionId:'q',response:{kind:'optional',accept:true}})).ok,true);
 assert.equal(calls.length,2);close();assert.throws(()=>s.read(0));
});
test('six session identities, lock during submit, unlock on exceptions',async()=>{
 assert.equal(new Set(games).size,6);
 for(const game of games){
 const s=new LocalSession({game,frame:()=>({actor:0,revision:1,finished:false,view:{}}),async submit(_,x){if(!x)throw Error('worker');return {ok:true}}});
 await assert.rejects(s.play(0,1,false));const p=s.play(0,1,true);assert.equal((await s.play(0,1,true)).reason,'busy');await p;
 }
});
test('negative memory waits for the effect and illegal commands are atomic',async()=>{
 const s=practice();const run=id=>s.play(0,s.read(0).revision,id);
 assert.equal((await s.play(1,0,'pass')).reason,'waiting');
 await run('play:0');assert.equal((await s.play(0,0,'pass')).reason,'stale');
 await run('play:0');await run('play:0');
 const before=s.read(0);assert.equal(before.view.memory,-1);assert.equal(before.actor,0);
 for(const id of ['target:99','pass','attack:1'])assert.equal((await run(id)).reason,'illegal');
 assert.deepEqual(s.read(0),before);await run('target:1');assert.equal(s.read(1).actor,1);assert.equal(s.read(1).view.memory,1);
 assert.equal(s.read(1).view.board[0].units[0].power,5);
});
test('deck exhaustion is terminal',async()=>{const s=practice();for(let i=0;i<41;i++)assert((await s.play(i%2,i,'pass')).ok);assert.equal(s.read(0).view.winner,0)});
test('100 seeded two-seat matches resolve and replay identically',async()=>{
 for(let seed=1;seed<=100;seed++){
 const s=practice(seed);let seat=0;
 for(let i=0;i<400;i++){
 const f=s.read(seat);if(f.finished)break;
 seat=f.actor;const m=s.read(seat).view.moves;
 const choice=m.find(x=>x.id.startsWith('attack'))||m[0];
 assert((await s.play(seat,i,choice.id)).ok);
 }
 assert(s.read(0).finished);assert.equal((await s.play(0,0,'pass')).reason,'finished');
 const other=practice(seed);for(const [i,x] of s.history().entries())assert((await other.play(x.seat,i,x.intent)).ok);
 assert.deepEqual(s.read(0),other.read(0));assert.deepEqual(s.read(1),other.read(1));
 }
});
test('Lorcana action selection forwards native seat and state ID',async()=>{
 const {lorcanaPort}=require(dir+'/lorcana/engine/localPort.js');
 const calls=[];const p=lorcanaPort({onSnapshot(fn){fn({views:{player_two:{seat:'player_two',stateId:42,actor:'player_two',actions:[{index:4}],canPassTurn:false}}});return ()=>{}},
 async act(...args){calls.push(args);return true}});
 const s=new LocalSession(p);assert.equal((await s.play(1,1,'pass')).ok,false);assert.equal((await s.play(1,1,5)).ok,false);
 assert((await s.play(1,1,4)).ok);assert.deepEqual(calls,[['player_two',4,42]]);p.close();
});
