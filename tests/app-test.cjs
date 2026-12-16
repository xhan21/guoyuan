'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const scripts=['engine.js','sound.js','game.js'].map(f=>new vm.Script(fs.readFileSync(path.resolve(__dirname,'..',f),'utf8')));
const E=require('../engine.js');
const track=new Map();
function mock(){
 const ids={},doc={},queue=new Map(),timers=new Map(),triggers=[],active=new Set(),voices=new Set(),loops=new Set();
 let ms=1e4,ID=0,maxVoices=0,elCount=0;
 class El {
  constructor(tag){
   this.tag=tag;this.listeners={};this.dataset={};this.hidden=false;this.kids=[];this.attrs={};this.style={setProperty(k,v){this[k]=v}};this.classes=new Set();
   this.classList={add:(k)=>this.classes.add(k),remove:k=>this.classes.delete(k),contains:k=>this.classes.has(k),toggle:(k,on)=>on?this.classes.add(k):this.classes.delete(k)};
   this.clientWidth=340;this.isConnected=true;elCount++;
  }
  get firstChild(){return this.kids.at(0)} get lastChild(){return this.kids.at(-1)}
  set textContent(t){this._text=String(t);this.kids=[]}get textContent(){return this._text}
  set innerHTML(t){
   this.kids=[];
   if(t.startsWith('<span class="fruit">')){let s=new El('span');s.kids=[new El('img'),new El('i')];this.kids=[s];}
   else if(t.startsWith('<img alt=')){this.kids=[new El('img'),new El('span')]}
   else if(t.includes('<textarea')){ids.code=new El('textarea');ids.savetip=new El('div')}
  }
  appendChild(el){this.kids.push(el)}
  focus(){doc.activeElement=this}
  closest(selector){return this}
  setAttribute(k,v){this.attrs[k]=v}
  removeAttribute(k){delete this.attrs[k]}
  getContext(){return new Proxy({},{get:()=>()=>{}})}
  addEventListener(k,fn){(this.listeners[k]??=[]).push(fn)}
  fire(k,e={}){for(const fn of this.listeners[k]||[])fn(e)}
  querySelectorAll(s){return s==='img'?this.kids:[]}
  animate(a,{duration}){active.add({end:ms+duration})}
  setPointerCapture(){}
 }
 for(const m of src.matchAll(/ id="(\w+)"/g))ids[m[1]]=new El(m[1]);
 ids.cover.hidden=true;
 const meter=ids.meter=new El('div');meter.kids=[1,2,3].map(()=>new El('img'));ids.cat=new El('img');
 const docEl=new El('doc');Object.setPrototypeOf(doc,docEl);doc.hidden=false;doc.documentElement=new El('html');doc.createElement=t=>new El(t);doc.getElementById=k=>ids[k];doc.querySelector=s=>ids[s.slice(1)];
 class Audio{
  constructor(){this.state='running';this.sampleRate=8000}
  get currentTime(){return ms/1000}
  resume(){this.state='running'}suspend(){this.state='suspended'}
  createBuffer(a,len){return {getChannelData:()=>new Float32Array(len)}}
 }
 const ctl={setValueAtTime(){},cancelScheduledValues(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},setTargetAtTime(){}};
 for(const m of ['Oscillator','BufferSource','BiquadFilter','Gain','StereoPanner','Delay','DynamicsCompressor'])Audio.prototype['create'+m]=()=>({
    gain:ctl,knee:ctl,threshold:ctl,ratio:ctl,release:ctl,attack:ctl,delayTime:ctl,frequency:ctl,Q:ctl,pan:ctl,
    start(t=0){voices.add(this);this.t=t*1000+1;maxVoices=Math.max(maxVoices,voices.size)},stop(t){this.t=t*1000},connect(){},disconnect(){}});
 const win=new El('win');Object.assign(win,{window:win,document:doc,location:{protocol:'file:'},performance:{now:()=>ms},innerWidth:390,navigator:{},AudioContext:Audio,matchMedia:()=>({matches:false}),localStorage:{setItem:(k,v)=>track.set(k,v),getItem:k=>track.get(k)},
  setTimeout(fn,t){timers.set(++ID,{fn,end:ms+t});return ID},clearTimeout(id){timers.delete(id)},
  setInterval(fn,t){loops.add(fn);return fn},clearInterval(fn){loops.delete(fn)},
  requestAnimationFrame(fn){queue.set(++ID,fn);return ID},cancelAnimationFrame(id){queue.delete(id)}
 });
 const context=vm.createContext(win);
 for(const script of scripts)script.runInContext(context);
 function step(t){
   ms+=t;
   for(const fn of loops)fn();
   for(const e of active)if(e.end<=ms)active.delete(e);
   for(const e of voices)if(e.t<=ms){e.onended?.();voices.delete(e)}
   for(const [k,e] of [...timers])if(e.end<=ms){timers.delete(k);e.fn()}
   for(const [k,fn] of [...queue]){queue.delete(k);fn(ms)}
 }
 const read=()=>JSON.parse([...track.values()][0]);
 function click(i){doc.fire('click');ids.grid.fire('click',{target:ids.grid.kids[i],detail:0})}
 const action=act=>ids.detail.fire('click',{target:{closest(){return{dataset:{act}}}}});
 const setting=pref=>ids.detail.fire('click',{target:{closest(){const b=new El();b.kids=[new El()];b.dataset.pref=pref;return b}}});
 async function advance(){
   for(let i=0;i<95;i++){
     const w=[...timers.values()].filter(e=>e.end-ms<=390);
     if(!w.length)break;
     step(400);await Promise.resolve();await Promise.resolve();
   }
 }
 function metrics(){return {cells:ids.grid.kids.length,handlers:[...Object.values(ids),win,doc].reduce((n,e)=>n+Object.values(e.listeners).flat().length,0),loops:loops.size,voices:voices.size,maxVoices,active:active.size,timers:timers.size,raf:queue.size,saveBytes:[...track.values()][0].length}}
 return {ids,read,action,step,advance,metrics,setting,doc,click};
}
(async()=>{
 let w=mock();
 assert.equal(w.read().state.level,1);
 // Round-trip all five 3x3 fruit and recover a code generated by the previous game.
 const oldCode='GY1-012304203412430021121434312102041243-1-0-0-0-0-0-0-0-0-0-0-mvrp';
 const initial=w.read(), saved=w.read();
 saved.state.cells=saved.state.cells.map((v,i)=>i<6?20+v:v);
 track.set('orchard.day.v1',JSON.stringify(saved));
 w=mock();assert.deepEqual(w.read(),saved);
 assert(w.ids.grid.kids[5].attrs['aria-label'].includes('九宫格炸弹'));
 w.ids.record.onclick();w.action('backup');const bonusCode=w.ids.code.value;w.action('close');
 assert(bonusCode.startsWith('GY1-klmnko'));
 function restore(code){
   w.ids.record.onclick();w.action('load');w.ids.code.value=code;w.action('preview');w.action('apply');
 }
 restore(oldCode);assert.deepEqual(w.read(),initial);
 restore(bonusCode);assert.deepEqual(w.read(),saved);
 w.click(0);w.click(6);await w.advance();assert.equal(w.read().stats.steps,1);
 w=mock();restore(oldCode);assert.deepEqual(w.read(),initial);
 w.ids.hint.onclick();assert.equal(w.ids.grid.kids.filter(k=>k.classes.has('hinted')).length,2);
 w.click(0);w.click(1);await w.advance();assert.equal(w.read().stats.steps,0);
 w.click(7);w.click(13);
 const copy=w.read();assert.equal(copy.stats.steps,1);assert(copy.state.score>0);
 w=mock();assert.deepEqual(w.read(),copy);assert.equal(w.ids.score.textContent,String(copy.state.score));
 const {ids,read,action,step,advance,metrics,setting,doc,click}=w;
 ids.record.onclick();action('backup');const code=ids.code.value;action('close');
 ids.mix.onclick();await advance();assert.notDeepEqual(read().state.cells,copy.state.cells);
 ids.record.onclick();action('load');ids.code.value=code+'Q';action('preview');assert(ids.savetip.textContent.includes('有误'));
 ids.code.value=code;action('preview');action('apply');assert.deepEqual(read(),copy);
 ids.prefs.onclick();setting('music');setting('big');action('close');doc.fire('pointerdown');
 const sample=[],startCells=ids.grid.kids.slice(),N=+process.argv[2]||3000;
 for(let i=1;i<=N;i++){
  if(!ids.cover.hidden){assert(E.solved(read().state));action('next')}
  if(i%24===0){ids.mix.onclick();await advance()}
  if(i%16===0){ids.record.onclick();action('backup');action('close');ids.prefs.onclick();setting('quiet');action('close')}
  if(i%40===0){doc.hidden=true;doc.fire('visibilitychange');assert.equal(metrics().loops,0);doc.hidden=false;doc.fire('visibilitychange');assert.equal(metrics().loops,1)}
  ids.hint.onclick();const prev=read(),pair=E.hint(prev.state);
  assert(pair,'no hint '+JSON.stringify(prev.state));const [a,b]=pair;
  if(i%2===0){
   const ev={pointerId:1,target:ids.grid.kids[a],clientX:30,clientY:30,isPrimary:true,button:0};ids.grid.fire('pointerdown',ev);
   ids.grid.fire('pointerup',{...ev,clientX:30+55*((b%6)-(a%6)),clientY:30+55*(Math.floor(b/6)-Math.floor(a/6))});
  }else{click(a);click(b)}
  assert.equal(read().stats.steps,prev.stats.steps+1,'turn '+i);await advance();step(1400);
  assert.equal(ids.score.textContent,String(read().state.score));
  if(i%500===0){
    global.gc();sample.push({i,level:read().state.level,...metrics(),heapKB:Math.round(process.memoryUsage().heapUsed/1024)});
    assert(startCells.every((el,j)=>ids.grid.kids[j]===el));assert.equal(metrics().loops,1);assert(metrics().timers<=2);assert(metrics().raf<=1);
  }
 }
 doc.hidden=true;doc.fire('visibilitychange');step(15000);
 console.table(sample);console.log('Final hidden',metrics());
 assert.equal(metrics().voices,0);assert.equal(metrics().active,0);assert.equal(metrics().loops,0);assert.equal(metrics().raf,0);
 console.log('PASS old and 3x3 backups, tap, swipe, mid-move reload, save restore, invalid backup, goal/score UI, shuffle, settings, repeated play in simulated DOM/audio.');
})().catch(e=>{console.error(e);process.exit(1)});
