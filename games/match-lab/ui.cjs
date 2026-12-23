// Dependency-free DOM harness. Exercises bundled HTML event handlers, not CSS layout.
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
class Element {
  constructor(){this.children=[];this.textContent='';this.html=''}
  set innerHTML(value){
    this.children=[];this.html=value;
    if(value.includes('class="cover"')) this.append(new Element());
  }
  get firstChild(){return this.children[0]}
  append(node){this.children.push(node)}
  insertAdjacentHTML(_,value){this.html+=value}
  all(){return [this,...this.children.flatMap(n=>n.all())]}
}
const game=new Element(),reset=new Element();
const context={document:{createElement:()=>new Element(),getElementById:id=>({game,reset})[id]},structuredClone,confirm:()=>true};
const html=fs.readFileSync(process.argv[2],'utf8');
vm.runInNewContext(html.split('<script>')[1].split('</script>')[0],context);
(async()=>{
 let handoffs=0;
 for(let i=0;i<500;i++){
   const buttons=game.all().filter(e=>e.onclick);
   if(game.html.includes('class="cover"')){
     handoffs++;assert(!game.html.includes('Your hand'));assert.equal(buttons.length,1);assert.equal(buttons[0].textContent,'Show my hand');
   }
   if(game.html.includes(' wins')){
     assert(handoffs>1);await buttons[0].onclick();assert(game.html.includes('class="cover"'));
     console.log('Browser bundle passed simulated DOM match, '+handoffs+' handoffs and rematch');return;
   }
   await (buttons.find(x=>x.textContent.startsWith('Attack with'))||buttons[0]).onclick();
 }
 throw Error('Match failed to terminate');
})().catch(e=>{console.error(e);process.exitCode=1});
