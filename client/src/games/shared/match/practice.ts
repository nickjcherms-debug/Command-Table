import { LocalSession, type Seat, type MatchPort } from "./session";

// Original training rules. Exercises shared memory, evolution stacks, inherited
// bonuses, effect selection and security checks without a card database.
const cards = {
  seed: { name:"Relay seed", cost:1, text:"Deploy a 2-power unit. It can attack next turn." },
  grow: { name:"Prism shell", cost:2, text:"Upgrade a seed to 5 power, including +1 inherited. Draw one." },
  spark: { name:"Arc pulse", cost:2, text:"Choose a unit. Give it +3 power this turn." },
  surge: { name:"Echo coil", cost:2, text:"Ready a spent unit for another attack." },
};
type Card = keyof typeof cards;
type Unit = { id:number; level:number; spent:boolean; born:number; bonus:number };
type Player = { hand:Card[]; deck:Card[]; guards:number[]; units:Unit[] };
type Move = {id:string; label:string; detail:string};
const power = (u:Unit) => (u.level === 1 ? 2 : 5) + u.bonus;

export function practice(seed = 27) {
  let rng = seed >>> 0;
  function shuffle<T>(items:T[]) {
    for(let i=items.length-1;i>0;i--) {
      rng = (Math.imul(1664525,rng)+1013904223) >>> 0;
      const j = rng % (i+1);
      [items[i],items[j]] = [items[j]!,items[i]!];
    }
    return items;
  }
  function player():Player {
    return { hand:["seed","seed","grow","spark"], deck:shuffle<Card>(Array(4).fill(["seed","seed","grow","spark","surge"]).flat()),
      guards:shuffle([1,2,4]), units:[] };
  }
  const players:[Player,Player] = [player(),player()];
  let active:Seat=0, turn=1, memory=3, revision=0, serial=0;
  let winner:Seat|null=null;
  let pending:Card|null=null;
  const events:string[]=[];
  function draw(p:Player) {
    const card=p.deck.pop();
    if (card) p.hand.push(card);
    else {winner=active===0?1:0; events.push("No cards left to draw.");}
  }
  function next() {
    if (winner!==null || pending) return;
    for (const u of players[active].units) u.bonus=0;
    active=active===0?1:0;
    turn++;
    memory=memory<0?-memory:3;
    for(const u of players[active].units) u.spent=false;
    draw(players[active]);
    events.push("Turn "+turn+" · Player "+(active+1));
  }
  const targets=(p:Player,c:Card)=>p.units.filter(u=>c==="grow"?u.level===1:c==="surge"?u.spent:true);
  function legal():Move[] {
    if (winner!==null) return [];
    const p=players[active];
    if (pending) return targets(p,pending).map(u=>({id:"target:"+u.id,label:"Select #"+u.id,detail:cards[pending!].text}));
    const moves:Move[]=[];
    for(const [i,c] of p.hand.entries()) {
      if (c==="seed"?p.units.length>=4:!targets(p,c).length) continue;
      moves.push({id:"play:"+i,label:cards[c].name+" · "+cards[c].cost,detail:cards[c].text});
    }
    for(const u of p.units) if (!u.spent && u.born<turn)
      moves.push({id:"attack:"+u.id,label:"Attack with #"+u.id,detail:"Check security at "+power(u)+" power."});
    moves.push({id:"pass",label:"Pass turn",detail:"Give your opponent 3 memory."});
    return moves;
  }
  function frame(seat:Seat) {
    const p=players[seat];
    return {revision, actor:winner===null?active:null, finished:winner!==null,
      view:{turn,active,memory,winner,pending,events:events.slice(-8),
        hand:p.hand.map(c=>cards[c]), moves:seat===active?legal():[],
        board:players.map(q=>({hand:q.hand.length,deck:q.deck.length,guards:q.guards.length,
          units:q.units.map(u=>({...u,power:power(u)}))}))}};
  }
  const port:MatchPort<ReturnType<typeof frame>["view"],string>={
    game:"digimon",frame,
    async submit(seat,id) {
      const move=legal().find(m=>m.id===id);
      if (seat!==active || !move) return {ok:false,reason:"illegal"};
      const p=players[active], enemy=players[active===0?1:0];
      const n=Number(id.split(":")[1]);
      events.push("P"+(active+1)+" · "+move.label);
      if(id==="pass") next();
      else if(id.startsWith("play:")) {
        const card=p.hand.splice(n,1)[0]!;
        memory-=cards[card].cost;
        if(card==="seed") p.units.push({id:++serial,level:1,spent:false,born:turn,bonus:0});
        else pending=card;
      } else {
        const unit=p.units.find(u=>u.id===n)!;
        if(pending) {
          if(pending==="grow"){unit.level=2;draw(p);}
          if(pending==="spark") unit.bonus+=3;
          if(pending==="surge") unit.spent=false;
          pending=null;
        } else {
          unit.spent=true;
          const defense=enemy.guards.pop();
          if (defense===undefined) winner=active;
          else {
            const lost=power(unit)<=defense;
            events.push("Security "+defense+(lost?" · unit lost":" · unit survived"));
            if(lost) p.units=p.units.filter(u=>u!==unit);
          }
        }
      }
      if(memory<0 && !pending) next();
      revision++;
      return {ok:true};
    }
  };
  return new LocalSession(port);
}
