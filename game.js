(function(){
  'use strict';
  const E=window.Orchard, A=window.OrchardAudio, $=id=>document.getElementById(id);
  const grid=$('grid'), status=$('message'), cover=$('cover'), dialog=$('dialog'), details=$('detail');
  const names=['苹果','葡萄','青梨','柠檬','蓝莓'], sprites=['apple.svg','grapes.svg','pear.svg','lemon.svg','berry.svg'];
  const KEY='orchard.day.v1', baseSettings={fx:true,music:false,big:true,quiet:!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches),auto:true,mute:false};
  const baseStats={cleared:0,maxScore:0,bestCombo:0,picked:0,steps:0};
  const PROMPT='交换相邻水果，三个连成一排就能消除', smallPrompt='交换相邻水果，连成三个就消除';
  const normal=()=>window.innerWidth<365?'交换水果，连成三个就消除':window.innerWidth<720?smallPrompt:PROMPT;
  let state=E.start(), stats={...baseStats}, settings={...baseSettings}, saved=true, selected=-1, locked=false, hintTimer=0, messageTimer=0,
      down=null, mode='', focusReturn=null, incoming=null, lastRead='', sequence=0;
  const cells=[], fruits=[], icons=[], goals=[], meter=document.querySelector('.meter'), stars=[...meter.querySelectorAll('img')];
  const wait=t=>new Promise(resolve=>setTimeout(resolve,t));
  const okNum=n=>Number.isSafeInteger(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER-500000;
  function valid(s,rec){
    if(!s||!rec||!['score','moves','level','combo'].every(k=>okNum(s[k]))||s.level<1 ||
       !Object.keys(baseStats).every(k=>okNum(rec[k]))||!Array.isArray(s.cells)||s.cells.length!==36||
       s.cells.some(v=>!okNum(v)||v>=25)||E.lines(s.cells).length||!E.moves(s.cells).length||!Array.isArray(s.goals))return false;
    const goals=E.goals(s.level);
    return s.goals.length===goals.length&&s.goals.every((g,i)=>g&&g.id===goals[i].id&&g.need===goals[i].need&&okNum(g.got)&&g.got<=g.need)
      &&rec.cleared===s.level-(E.solved(s)?0:1);
  }
  function readSave(raw){
    if(!raw||raw.length>2400)return false;
    try{
      const data=JSON.parse(raw);
      if(!valid(data.state,data.stats))return false;
      state=data.state;stats=data.stats;
      for(const k in baseSettings)if(typeof data.settings?.[k]==='boolean')settings[k]=data.settings[k];
      lastRead=raw;return true;
    }catch(_){return false;}
  }
  function save(){
    try{
      const buf=JSON.stringify({state,stats,settings});
      localStorage.setItem(KEY,buf);saved=true;lastRead=buf;
    }catch(_){saved=false;}
  }
  try{if(!readSave(localStorage.getItem(KEY)))save();}catch(_){saved=false;}
  function checksum(txt){
    let n=73;for(const c of txt)n=(n*131+c.charCodeAt(0))%1679616;
    return n.toString(36).padStart(4,'0');
  }
  function backup(){
    const v=[state.level,state.score,state.moves,state.combo,...state.goals.map(g=>g.got),...Object.keys(baseStats).map(k=>stats[k])];
    // One digit per fruit. 0..j still read exactly as before. k..o are 3x3 fruit.
    const t='GY1-'+state.cells.map(x=>x.toString(25)).join('')+'-'+v.map(x=>x.toString(36)).join('-');
    return t+'-'+checksum(t);
  }
  function decode(txt){
    const code=txt.trim().replace(/\s+/g,'');
    if(code.length>300||!/^GY1-[0-9a-o]{36}(-[0-9a-z]+)+$/.test(code)||checksum(code.slice(0,-5))!==code.slice(-4))return null;
    const parts=code.split('-'), board=Array.from(parts[1],c=>parseInt(c,25)), v=parts.slice(2,-1).map(c=>parseInt(c,36));
    const [level,score,moves,combo]=v, gs=E.goals(level), rec={};
    if(v.length!==4+gs.length+Object.keys(baseStats).length)return null;
    gs.forEach((g,i)=>g.got=v[i+4]); Object.keys(baseStats).forEach((k,i)=>rec[k]=v[4+gs.length+i]);
    const s={level,score,moves,combo,cells:board,goals:gs};
    return valid(s,rec)?{state:s,stats:rec}:null;
  }
  function settingsChanged(){
    document.documentElement.classList.toggle('big',settings.big);
    document.documentElement.classList.toggle('still',settings.quiet);
    const mute=settings.mute||(!settings.fx&&!settings.music);
    $('sound').classList.toggle('mute',mute);
    $('sound').setAttribute('aria-label',mute?'打开声音':'静音');
    $('sound').title=mute?'打开声音':'静音';
    A.set(settings.fx&&!mute,settings.music&&!mute);
  }
  function unlock(){A.unlock();}
  for(const ev of ['pointerdown','keydown','click'])document.addEventListener(ev,unlock,{capture:true,passive:true});
  const fx=$('fx'),ctx=fx.getContext('2d'), pool=Array.from({length:96},()=>({life:0}));
  let nextParticle=0,paintId=0, canvasSize=0;
  function stopFx(){
    if(paintId)cancelAnimationFrame(paintId);
    paintId=0;pool.forEach(p=>p.life=0);
    if(ctx)ctx.clearRect(0,0,canvasSize,canvasSize);
  }
  function sparkle(ids,board){
    if(!ctx||settings.quiet||document.hidden)return;
    const w=Math.min(1100,Math.round(fx.clientWidth*Math.min(2,window.devicePixelRatio||1)));
    if(!w)return;
    if(w!==canvasSize){canvasSize=fx.width=fx.height=w;}
    const now=performance.now(), hues=['#ff6350','#bc4aff','#88dc16','#ffcb09','#299fff'];
    for(const i of ids){
      const x=(.025+(.5+i%6)*.95/6)*w, y=(.025+(.5+Math.floor(i/6))*.95/6)*w;
      for(let j=0;j<Math.min(11,Math.floor(96/ids.length));j++){
        const a=Math.random()*6.283, speed=(.05+Math.random()*.09)*w;
        const p=pool[nextParticle++%pool.length];
        p.start=now;p.life=320+Math.random()*220;p.x=x;p.y=y;p.dx=Math.cos(a)*speed;p.dy=Math.sin(a)*speed-w*.043;
        p.rad=w*(.006+.011*Math.random());p.fill=j%3===0?'#fffbcd':j%3===1?'#ffbc00':hues[board[i]%5];p.star=j%3===0;
      }
    }
    if(!paintId)paintId=requestAnimationFrame(draw);
  }
  function draw(time){
    let live=false;ctx.clearRect(0,0,canvasSize,canvasSize);
    for(const p of pool){
      if(!p.life)continue;
      const t=Math.max(0,(time-p.start)/p.life);
      if(t>=1){p.life=0;continue;}
      live=true;const x=p.x+p.dx*t,y=p.y+p.dy*t+.096*canvasSize*t*t,r=p.rad*(1-t*t);
      ctx.fillStyle=p.fill;ctx.globalAlpha=Math.min(1,(1-t)*2.2);ctx.beginPath();
      if(p.star){
        ctx.moveTo(x,y-r*1.7); ctx.quadraticCurveTo(x,y,x+r*1.35,y);ctx.quadraticCurveTo(x,y,x,y+r*1.7);
        ctx.quadraticCurveTo(x,y,x-r*1.35,y);ctx.quadraticCurveTo(x,y,x,y-r*1.7);ctx.closePath();
      }else ctx.arc(x,y,r*.76,0,Math.PI*2);
      ctx.fill();ctx.strokeStyle=p.star?'#ffbc27':'#fff7c6';ctx.lineWidth=Math.max(1,canvasSize*.002);ctx.stroke();
    }
    ctx.globalAlpha=1;paintId=live?requestAnimationFrame(draw):0;
  }
  function animate(el,frames,ms,easing='ease-out'){
    if(settings.quiet||document.hidden||!el.animate)return;
    try{el.animate(frames,{duration:ms,easing});}catch(_){}
  }
  function bounce(el){animate(el,[{transform:'scale(1)'},{transform:'scale(1.15)'},{transform:'scale(1)'}],300);}
  function say(msg,ms=0){
    clearTimeout(messageTimer);status.textContent=msg;
    if(ms)messageTimer=setTimeout(()=>status.textContent=normal(),ms);
  }
  function praise(msg){
    if(settings.quiet)return;
    const el=$('praise');el.textContent=msg;
    animate(el,[{opacity:0,transform:'translateY(20%) scale(.7)'},{opacity:1,transform:'scale(1.09)',offset:.21},{opacity:1,transform:'scale(1)',offset:.60},{opacity:0,transform:'translateY(-65%) scale(.96)'}],620);
  }
  for(let i=0;i<36;i++){
    const b=document.createElement('button');b.className='cell'+((i%6+Math.floor(i/6))%2?' alt':'');b.dataset.i=i;
    b.innerHTML='<span class="fruit"><img alt="" draggable="false"><i></i></span>';
    cells.push(b);fruits.push(b.firstChild);icons.push(b.firstChild.firstChild);grid.appendChild(b);
  }
  function paint(c){
    for(let i=0;i<36;i++){
      const v=c[i], k=E.kind(v), f=E.color(v), el=fruits[i];
      if(el._value===v)continue;
      if(el._value==null||el._value%5!==f)icons[i].src=sprites[f];
      el._value=v;el.dataset.k=k;
      cells[i].setAttribute('aria-label',(Math.floor(i/6)+1)+'行'+(i%6+1)+'列 '+['','横纹','竖纹','星星','九宫格炸弹，'][k]+names[f]);
    }
  }
  function starsFor(gs){return gs.reduce((a,g)=>a+g.got,0)/gs.reduce((a,g)=>a+g.need,0);}
  function prepare(){
    $('level').textContent='第 '+state.level+' 关';
    $('level').classList.toggle('wide',state.level>99);
    $('level').style.fontSize=state.level>9999?'.82em':'';
    const area=$('goals');area.textContent='';goals.length=0;
    area.className=state.goals.length===3?'triple':state.goals.some(g=>g.need>9)?'largecount':'';
    for(const g of state.goals){
      const el=document.createElement('div');el.className='goal';el.innerHTML='<img alt="'+names[g.id]+'"><span></span>';
      el.firstChild.src=sprites[g.id];area.appendChild(el);goals.push(el);
    }
    paint(state.cells);update(state,false);say(saved?normal():'本次无法自动存档，请到战绩里备份',saved?0:6500);
  }
  function update(s,notify=true){
    $('score').textContent=s.score;
    $('score').style.fontSize=s.score>=1000000?'.98em':s.score>=100000?'1.16em':'';
    const pct=starsFor(s.goals);
    $('fill').style.width=100*pct+'%';meter.setAttribute('aria-valuenow',Math.round(pct*100));
    for(let i=0;i<3;i++){
      const on=pct>=(i+1)/3;
      if(notify&&on&&!stars[i].classList.contains('earned')){bounce(stars[i]);A.play('star',i+1);}
      stars[i].classList.toggle('earned',on);
    }
    s.goals.forEach((g,i)=>{
      const el=goals[i], str=g.got===g.need?'完成':g.got+'/'+g.need;
      if(el.lastChild.textContent!==str){
        el.lastChild.textContent=str;el.classList.toggle('done',g.got===g.need);
        if(notify)bounce(el.firstChild);
      }
    });
  }
  function deselect(){
    if(selected>=0){cells[selected].classList.remove('chosen');cells[selected].setAttribute('aria-pressed','false');}
    selected=-1;
  }
  function clearHint(){
    clearTimeout(hintTimer);
    for(const b of cells)b.classList.remove('hinted');
  }
  function scheduleHint(){
    clearTimeout(hintTimer);
    if(settings.auto&&!locked&&!document.hidden&&!mode&&selected===-1&&!E.solved(state))
      hintTimer=setTimeout(()=>giveHint(false),11500);
  }
  function giveHint(explicit){
    if(locked||mode||document.hidden||E.solved(state))return;
    deselect();clearHint();
    const choice=E.hint(state);
    if(!choice){mix();return;}
    const [a,b]=choice;
    for(const i of choice){
      const el=cells[i], other=i===a?b:a;
      el.style.setProperty('--dx',((other%6-i%6)*14)+'%');
      el.style.setProperty('--dy',((Math.floor(other/6)-Math.floor(i/6))*14)+'%');
      el.classList.add('hinted');
    }
    if(explicit)A.play('hint');
    say('依次点两个绿框里的水果');
  }
  function moveFx(a,b,ms){
    for(const i of [a,b]){
      const other=i===a?b:a;
      animate(fruits[i],[{transform:'translate(0)'},{transform:'translate('+((other%6-i%6)*112.4)+'%,'+((Math.floor(other/6)-Math.floor(i/6))*112.4)+'%)'}],ms,'ease-in-out');
    }
  }
  function entry(){
    for(let i=0;i<36;i++){
      const delay=Math.floor(i/6)*.06;
      animate(fruits[i],[{opacity:0,transform:'scale(.32) translateY(-40%)',offset:delay},{opacity:1,transform:'scale(1.08)',offset:delay+.46},{opacity:1,transform:'scale(1)'}],380);
    }
  }
  async function mix(){
    if(locked||mode||E.solved(state))return;
    clearHint();deselect();locked=true;
    const id=++sequence;state=E.shuffle(state);save();A.play('shuffle');
    for(const f of fruits)animate(f,[{transform:'scale(1)'},{transform:'scale(.1) rotate(70deg)'}],155);
    await wait(settings.quiet?25:150);if(id!==sequence)return;
    paint(state.cells);entry();say('换好啦，进度已保留',2600);
    await wait(settings.quiet?25:340);if(id!==sequence)return;
    locked=false;scheduleHint();
  }
  function feedback({created,triggers,combo,hits,blast}){
    const star=triggers.find(([,k])=>k===3);
    if(star)return '消除全部'+names[star[2]];
    if(blast.length)return '九宫格爆炸';
    if(triggers.length)return triggers[0][1]===1?'消除一整行':'消除一整列';
    if(created.length)return ['','获得横纹水果','获得竖纹水果','获得星星水果','获得九宫格炸弹'][E.kind(created[0][1])];
    return combo>=2?combo+' 连消':hits.length>=5?'太棒了':'摘到 '+hits.length+' 个水果';
  }
  async function attempt(a,b){
    if(locked||mode||!E.adjacent(a,b)||E.solved(state))return;
    deselect();clearHint();locked=true;const id=++sequence;
    const prev=state, result=E.turn(prev,a,b);
    // Commit the complete move before any overlay or animation. Closing mid-combo is safe.
    if(result){
      state=result.next;stats.steps++;stats.picked+=result.picked;
      stats.bestCombo=Math.max(stats.bestCombo,state.combo);stats.maxScore=Math.max(stats.maxScore,state.score);
      if(E.solved(state))stats.cleared=state.level;
      save();
    }
    const slow=!settings.quiet;
    try{
      if(!result){
        A.play('wrong');
        if(slow)for(const i of [a,b]){
          const j=i===a?b:a;
          animate(fruits[i],[{transform:'translate(0)'},{transform:'translate('+((j%6-i%6)*77)+'%,'+((Math.floor(j/6)-Math.floor(i/6))*77)+'%)'},{transform:'translate(0)'}],335,'ease-in-out');
        }
        say('还差一点，换两个试试吧',2600);
        await wait(slow?340:100);return;
      }
      A.play('swap');moveFx(a,b,154);await wait(slow?150:16);
      if(id!==sequence)return;
      for(const frame of result.frames){
        const {c,hits,created,triggers,after,drop,combo,points,blast}=frame;
        paint(c);update(frame);
        const special=created.length||triggers.length;
        A.play(blast.length?'burst':special?'special':'match',combo);
        if(combo>=2||special)bounce(document.querySelector('.cat'));
        if(combo>=2)praise(combo+' 连消！');
        else if(special)praise(triggers.length?'大丰收！':'好厉害！');
        say(feedback(frame)+'　+'+points+' 分',2200);
        for(const i of blast)animate(cells[i],[
          {backgroundColor:'#fff9b0',boxShadow:'inset 0 0 0 4px #fff'},
          {backgroundColor:'#ffac36',boxShadow:'inset 0 0 0 3px #ff7422',offset:.46},
          {backgroundColor:'var(--tile,#fff1c9)',boxShadow:'inset 0 0 0 0 transparent'}
        ],385);
        sparkle(hits,c);
        for(const i of hits)animate(fruits[i],[{transform:'scale(1)'},{transform:'scale(1.13)',offset:.32},{transform:'scale(.08)',opacity:0}],190);
        await wait(slow?(blast.length?315:special?222:185):38);if(id!==sequence)return;
        paint(after);
        for(let i=0;i<36;i++)if(drop[i]){
          animate(fruits[i],[{transform:'translateY(-'+(112.4*drop[i])+'%)',opacity:.76},{transform:'translateY(4%)',opacity:1,offset:.78},{transform:'translateY(-2.5%)',offset:.91},{transform:'translateY(0)'}],259,'ease-out');
        }
        if(slow)A.play('fall');await wait(slow?265:32);if(id!==sequence)return;
      }
      if(result.mixed){paint(state.cells);entry();say('没有组合啦，已自动换一换',2500);}
      else if(result.frames.some(f=>f.created.length)&&!E.solved(state)&&state.cells.some(E.kind)){
        const kinds=state.cells.map(E.kind);
        say(kinds.includes(4)?'移动九宫格，炸开周围一圈':kinds.includes(3)?'星星和谁换，就消哪一种':'移动条纹水果，消一行或一列',4200);
      }
    } finally {
      if(id===sequence){
        locked=false;paint(state.cells);update(state,false);
        if(E.solved(state))win();else scheduleHint();
      }
    }
  }
  function tap(i){
    if(locked||mode)return;
    if(E.solved(state)){win();return;}
    clearHint();
    if(selected===i){deselect();say(normal());scheduleHint();return;}
    if(E.adjacent(selected,i)){attempt(selected,i);return;}
    deselect();selected=i;cells[i].classList.add('chosen');cells[i].setAttribute('aria-pressed','true');
    A.play('tap');say(['再点旁边的一个水果','交换后，消除所在行','交换后，消除所在列','星星和谁换，就消哪一种','移到哪格，就以它为中心炸开'][E.kind(state.cells[i])]);
  }
  grid.addEventListener('pointerdown',ev=>{
    if(locked||mode||!ev.isPrimary||ev.button!==0)return;
    const el=ev.target.closest('.cell');if(!el)return;
    down={i:Number(el.dataset.i),x:ev.clientX,y:ev.clientY,p:ev.pointerId};clearTimeout(hintTimer);
    try{grid.setPointerCapture(ev.pointerId);}catch(_){}
  });
  grid.addEventListener('pointerup',ev=>{
    if(!down||ev.pointerId!==down.p)return;
    const {x,y,i}=down;down=null;
    const dx=ev.clientX-x,dy=ev.clientY-y;
    if(Math.max(Math.abs(dx),Math.abs(dy))<Math.max(12,grid.clientWidth/24))tap(i);
    else{
      const j=i+(Math.abs(dx)>Math.abs(dy)?Math.sign(dx):Math.sign(dy)*6);
      if(E.adjacent(i,j))attempt(i,j);else scheduleHint();
    }
  });
  grid.addEventListener('pointercancel',()=>{down=null;scheduleHint();});
  grid.addEventListener('click',ev=>{
    const b=ev.target.closest('.cell');
    if(b&&(!window.PointerEvent||ev.detail===0))tap(Number(b.dataset.i));
  });
  grid.addEventListener('keydown',ev=>{
    const b=ev.target.closest('.cell');if(!b)return;
    const i=Number(b.dataset.i),delta={ArrowUp:-6,ArrowDown:6,ArrowLeft:-1,ArrowRight:1}[ev.key];
    if(delta){ev.preventDefault();if(E.adjacent(i,i+delta))cells[i+delta].focus();}
  });
  function open(which,title,html){
    if(cover.hidden)focusReturn=document.activeElement;
    mode=which;down=null;clearHint();deselect();say(normal());
    $('game').setAttribute('inert','');cover.hidden=false;dialog.scrollTop=0;
    $('close').hidden=which==='win';$('heading').textContent=title;details.innerHTML=html;
    dialog.focus({preventScroll:true});
    animate(dialog,[{opacity:0,transform:'scale(.92)'},{opacity:1,transform:'scale(1)'}],185);
  }
  function hide(force=false){
    if(!force&&mode==='win')return;
    mode='';cover.hidden=true;details.textContent='';$('game').removeAttribute('inert');
    incoming=null;
    if(focusReturn?.isConnected)focusReturn.focus({preventScroll:true});
    focusReturn=null;
    if(E.solved(state)&&!locked)win(false);else scheduleHint();
  }
  const button=(action,label,tone='soft')=>'<button data-act="'+action+'" class="'+(tone==='soft'?'soft':'action '+tone)+'">'+label+'</button>';
  const entryRow=(label,value)=>'<div class="entry"><span>'+label+'</span><b>'+value+'</b></div>';
  function options(){
    let opts='';
    for(const [key,label] of [['fx','消除音效'],['music','背景音乐'],['big','特大字体'],['quiet','减少动画'],['auto','自动提示']]){
      opts+='<button class="opt" data-pref="'+key+'" aria-pressed="'+settings[key]+'"><span>'+label+'</span><b>'+(settings[key]?'开':'关')+'</b></button>';
    }
    open('settings','游戏设置',opts+($('install').hidden?'':button('desktop','存到桌面','blue'))+button('help','怎么玩')+button('close','继续游戏','green'));
  }
  function help(){
    const rule=(k,label,hint)=>'<div class="rule"><span class="fruit" data-k="'+k+'"><img src="apple.svg" alt=""><i></i></span><div><b>'+label+'</b><br>'+hint+'</div></div>';
    open('help','怎么玩','<div class="demo"><img src="apple.svg" alt=""><img src="apple.svg" alt=""><img src="apple.svg" alt=""></div>'+
      '<p class="note">先点一个水果，再点它上、下、左、右的一个水果，也可以直接滑动交换。</p>'+
      '<p class="note">横着或竖着连成 3 个就能消除。收齐目标水果就过关，不限时间，不限步数。</p>'+
      rule(1,'直线 4 个 · 条纹水果','移动横纹消一行，移动竖纹消一列。')+
      rule(3,'直线 5 个 · 星星水果','星星和谁换，就消哪一种。比如和葡萄换，就消掉所有葡萄。')+
      rule(4,'直角 5 个 · 九宫格炸弹','摆成 L 形、T 形或十字形就能得到。移动后，消除落点和周围一圈，最多 9 格。')+
      '<p class="note">找不到组合时，点“提示”或“换一换”，都不扣分。</p>'+button('close','我知道了','green'));
  }
  function record(){
    open('record','我的战绩',entryRow('已过关卡',stats.cleared+' 关')+entryRow('单关最高分',stats.maxScore)+entryRow('最高连消',stats.bestCombo+' 次')+entryRow('累计采摘',stats.picked+' 个')+entryRow('本关用步',state.moves+' 步')+
      '<p class="note">'+(saved?'进度已存在这个浏览器里。换手机、换浏览器或清理数据前，请先备份。':'浏览器未能保存，请及时备份进度。')+'</p>'+
      button('backup','备份进度','blue')+button('load','恢复进度')+button('close','继续游戏','green'));
  }
  function win(withSound=true){
    const msg=['丰收啦！','摘得真棒！','又是大丰收！','果篮装满啦！'][state.level%4];
    if(withSound)A.play('win',3);
    open('win','第 '+state.level+' 关完成','<img class="catwin" alt="" src="mimi.webp"><div class="award"><img src="star.svg" alt=""><img src="star.svg" alt=""><img src="star.svg" alt=""></div><div class="important">'+msg+'</div>'+
      '<p>'+state.score+' 分　·　'+state.moves+' 步</p><p>本关最高 '+state.combo+' 连消</p>'+
      button('next','开始第 '+(state.level+1)+' 关','green')+button('record','查看战绩'));
    if(withSound)details.querySelectorAll('.award img').forEach((el,i)=>animate(el,[{transform:'scale(.15)',opacity:0},{transform:'scale(1.15)',opacity:1,offset:.81},{transform:'scale(1)'}],440+140*i));
  }
  function nextLevel(){
    if(!E.solved(state))return;
    state=E.start(state.level+1);save();hide(true);prepare();entry();scheduleHint();
  }
  function showBackup(){
    open('backup','备份进度','<p class="note">把下面的进度码复制到备忘录。换设备时，在“战绩”里点“恢复进度”并粘贴进度码，就能接着玩。</p><textarea id="code" rows="4" readonly aria-label="进度码"></textarea><div id="savetip" role="status"></div>'+button('copy','复制进度码','green')+button('record','返回战绩'));
    $('code').value=backup();
  }
  async function copy(){
    const el=$('code');if(!el)return;
    el.select();el.setSelectionRange(0,el.value.length);let success=false;
    try{await navigator.clipboard.writeText(el.value);success=true;}catch(_){try{success=document.execCommand('copy');}catch(__){}}
    if($('savetip'))$('savetip').textContent=success?'复制好了，请粘贴到备忘录保存。':'请长按上面的进度码，选择复制。';
  }
  function load(){
    open('load','恢复进度','<p class="note">粘贴之前保存的进度码。</p><textarea id="code" rows="4" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="450" aria-label="输入进度码"></textarea><div id="savetip" role="status"></div>'+button('preview','查看进度','green')+button('record','返回战绩'));
  }
  function preview(){
    incoming=decode($('code').value);
    if(!incoming){$('savetip').textContent='进度码不完整或有误，请重新粘贴。';return;}
    open('preview','确认恢复','<p>备份是第 '+incoming.state.level+' 关，'+incoming.state.score+' 分。</p><p>恢复后将替换本机第 '+state.level+' 关的进度和战绩。</p>'+button('apply','确认恢复','orange')+button('record','保留当前进度'));
  }
  function apply(){
    if(!incoming)return;
    state=incoming.state;stats=incoming.stats;save();hide(true);prepare();
    if(!mode)say(saved?'恢复成功，接着玩吧！':'已恢复，本次无法自动存档',3200);
  }
  // A browser may offer installation only after the first interaction.
  // Keep one live prompt and let players use the browser menu at any time.
  const install=$('install'),ua=navigator.userAgent||'';
  const onWeb=location.protocol==='https:'&&!window.ORCHARD_SINGLE;
  const mobile=/Android|HarmonyOS|HonorBrowser|MagicOS/i.test(ua)||navigator.userAgentData?.platform==='Android';
  const standalone=window.matchMedia&&matchMedia('(display-mode: standalone)');
  let promptEvent=null,installed=false;
  function installVisible(){
    install.hidden=!onWeb||!!standalone?.matches||!!navigator.standalone||installed||!mobile;
    $('topbar').classList.toggle('has-install',!install.hidden);
  }
  function desktopGuide(){
    const wechat=/MicroMessenger/i.test(ua);
    const embedded=wechat||/Weibo|\bQQ\/|; wv\)/i.test(ua);
    const honor=/HonorBrowser|MagicOS/i.test(ua);
    const chrome=/Chrome\//i.test(ua)&&!/Browser|EdgA|; wv\)/i.test(ua);
    const wechatStep='<p class="note step"><b>先用手机浏览器打开</b><br>点'+(wechat?'微信':'')+'右上角「···」，选「在浏览器打开」。看到「打开方式」，选「浏览器」或「荣耀浏览器」。</p>';
    const chromeStep='<p class="note step"><b>如果用的是 Chrome</b><br>点右上角「⋮」→「安装并创建快捷方式」→「创建快捷方式」→「添加」。有些版本叫「添加到主屏幕」。</p>';
    const honorSteps=$('honorSteps').innerHTML;
    const alt='<p class="note step">没找到？如果手机上已有 Chrome，可把游戏网址复制到 Chrome 里打开。</p>';
    let guide=honorSteps;
    if(embedded||!mobile)guide=wechatStep+honorSteps;
    else if(/HuaweiBrowser/i.test(ua))guide='<p class="note step">点浏览器右下角的菜单，选<b>「添加至」→「桌面」</b>，再确认。</p>';
    else if(chrome&&!honor)guide=chromeStep+honorSteps;
    else guide+=alt;
    const protect=stats.steps||state.level>1?'<p class="note step">换浏览器前先备份。到新浏览器，点「战绩」→「恢复进度」。</p>'+button('backup','备份进度'):'';
    open('desktop','存到桌面',
      '<button id="nativeInstall" class="action green" data-act="nativeInstall"'+(promptEvent?'':' hidden')+'>打开系统安装窗口</button>'+
      '<div id="installtip" role="status"></div>'+
      (embedded?protect:'')+guide+(embedded?'':protect)+
      button('copyurl','复制游戏网址','blue')+'<div id="copytip" role="status"></div>'+
      button('close','继续游戏','green'));
  }
  async function copyurl(){
    const addr=new URL('./',location.href).href,tip=$('copytip');
    try{
      await navigator.clipboard.writeText(addr);
      tip.textContent='网址已复制，粘贴到手机浏览器就能打开。';
    }catch(_){
      tip.innerHTML='<p>长按下方网址复制</p><textarea id="address" rows="2" readonly aria-label="游戏网址"></textarea>';
      $('address').value=addr;
    }
  }
  // The first tap must display useful steps even when the browser advertises
  // installation but never opens a prompt or resolves its promise.
  function desktop(e){
    desktopGuide();
    e?.preventDefault();
  }
  function nativeInstall(){
    if(!promptEvent||mode!=='desktop')return;
    const event=promptEvent,tip=$('installtip');
    promptEvent=null;
    $('nativeInstall').hidden=true;
    tip.textContent='如果没有弹窗，请按下面的步骤操作。';
    const report=msg=>{
      if(mode==='desktop'&&$('installtip')===tip&&!installed)tip.textContent=msg;
    };
    const unavailable=()=>report('没有打开安装窗口，请按下面的步骤操作。');
    try{
      Promise.resolve(event.prompt()).then(result=>result||event.userChoice).then(choice=>{
        if(choice?.outcome==='accepted')report('已确认，请在桌面找红苹果图标。');
        else if(choice?.outcome==='dismissed')report('已取消，也可以按下面的步骤添加。');
      }).catch(unavailable);
    }catch(_){unavailable();}
  }
  install.onclick=desktop;
  installVisible();
  if(onWeb&&mobile){
    window.addEventListener('beforeinstallprompt',event=>{
      if(installed||standalone?.matches)return;
      event.preventDefault();promptEvent=event;installVisible();
      if(mode==='desktop'&&$('nativeInstall'))$('nativeInstall').hidden=false;
    });
    window.addEventListener('appinstalled',()=>{
      installed=true;promptEvent=null;installVisible();
      if(mode==='desktop'||mode==='settings')hide();
      if(!mode)say('已安装，请找红苹果图标',4500);
    });
    standalone?.addEventListener?.('change',installVisible);
  }
  const actions={help,record,copy,load,preview,apply,desktop,nativeInstall,copyurl,backup:showBackup,next:nextLevel,close:()=>hide()};
  details.addEventListener('click',e=>{
    const el=e.target.closest('button');if(!el)return;
    const key=el.dataset.pref;
    if(key){
      settings[key]=!settings[key];
      if((key==='fx'||key==='music')&&settings[key])settings.mute=false;
      el.setAttribute('aria-pressed',String(settings[key]));el.lastChild.textContent=settings[key]?'开':'关';
      settingsChanged();save();A.play('tap');return;
    }
    const act=el.dataset.act;
    if(act&&actions[act]){A.play('tap');actions[act]();}
  });
  $('sound').onclick=()=>{
    if(!settings.fx&&!settings.music){settings.fx=true;settings.mute=false;}
    else settings.mute=!settings.mute;
    settingsChanged();save();A.play('tap');
  };
  $('hint').onclick=()=>giveHint(true);$('mix').onclick=mix;
  for(const [key,fn] of [['record',record],['prefs',options],['how',help]])$(key).onclick=()=>{if(!locked){A.play('tap');fn();}};
  $('close').onclick=()=>hide();
  cover.addEventListener('click',ev=>{if(ev.target===cover)hide();});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(mode)hide();else{clearHint();deselect();say(normal());scheduleHint();}
    }
    if(mode&&e.key==='Tab'){
      const list=[...dialog.querySelectorAll('button:not([hidden]),textarea')],first=list[0],last=list[list.length-1];
      if(e.shiftKey&&(document.activeElement===first||document.activeElement===dialog)){last.focus();e.preventDefault();}
      else if(!e.shiftKey&&document.activeElement===last){first.focus();e.preventDefault();}
    }
  });
  function sync(){
    if(document.hidden)return;
    let changed=false;
    try{const raw=localStorage.getItem(KEY);if(raw&&raw!==lastRead)changed=readSave(raw);}catch(_){}
    if(changed){
      sequence++;locked=false;clearHint();deselect();stopFx();
      if(mode)hide(true);prepare();settingsChanged();
      if(E.solved(state)&&!mode)win(false);else if(!mode)say('已同步这个浏览器里的最新进度',2100);
    }
    scheduleHint();
  }
  window.addEventListener('resize',()=>{
    if([PROMPT,smallPrompt,'交换水果，连成三个就消除'].includes(status.textContent))status.textContent=normal();
  });
  window.addEventListener('storage',ev=>{if(ev.key===KEY)sync();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){stopFx();clearHint();down=null;if(selected<0)say(normal());}
    else sync();
  });
  window.addEventListener('pagehide',()=>{clearHint();stopFx();clearTimeout(messageTimer);});
  window.addEventListener('pageshow',e=>{if(e.persisted)sync();});
  settingsChanged();prepare();
  if(E.solved(state))win(false);else scheduleHint();
  function guideFromLink(){
    if(location.hash!=='#desktop')return;
    if(!standalone?.matches&&(!mode||mode==='settings'))desktopGuide();
    // A home-screen shortcut should reopen the game, not the guide.
    try{history.replaceState(null,'',location.pathname+location.search);}catch(_){
      location.hash='';
    }
  }
  if(onWeb){
    window.addEventListener('hashchange',guideFromLink);
    guideFromLink();
  }
  if('serviceWorker' in navigator&&location.protocol!=='file:'&&!window.ORCHARD_SINGLE)
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
})();
