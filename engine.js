/* Each group of five codes keeps its fruit colour. Kinds: plain, row, column, star, 3x3. */
(function(root, make) {
  'use strict';
  const engine = make();
  if(typeof module === 'object' && module.exports) module.exports = engine;
  else root.Orchard = engine;
})(this, function(){
  'use strict';
  const N=6, count=36, color=x=>x%5, kind=x=>Math.floor(x/5), rand=n=>Math.floor(Math.random()*n);
  const pairs=[];
  for(let i=0;i<count;i++){
    if(i%N<N-1) pairs.push([i,i+1]);
    if(i<count-N) pairs.push([i,i+N]);
  }
  function adjacent(a,b){
    return Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&b>=0&&a<count&&b<count&&
      (Math.abs(a-b)===N || (Math.abs(a-b)===1&&Math.floor(a/N)===Math.floor(b/N)));
  }
  function swapped(c,a,b){
    const d=c.slice(); d[a]=c[b]; d[b]=c[a]; return d;
  }
  function lines(c){
    const groups=[];
    for(let dir=1; dir<=N; dir+=N-1) for(let row=0;row<N;row++){
      const base=dir===1?row*N:row;
      let from=0;
      for(let j=1;j<=N;j++){
        if(j===N||color(c[base+j*dir])!==color(c[base+from*dir])){
          if(j-from>=3) {
            const ids=[];
            for(let k=from;k<j;k++) ids.push(base+dir*k);
            groups.push({dir,ids});
          }
          from=j;
        }
      }
    }
    return groups;
  }
  function options(c){
    const choices=[];
    for(const [a,b] of pairs){
      if(kind(c[a])||kind(c[b])){choices.push([a,b]); continue;}
      if(c[a]===c[b]) continue;
      if(lines(swapped(c,a,b)).length) choices.push([a,b]);
    }
    return choices;
  }
  function fresh(){
    for(let attempt=0;attempt<50;attempt++){
      const c=[];
      for(let i=0;i<count;i++){
        let v=rand(5);
        while((i%N>=2&&c[i-1]===v&&c[i-2]===v)||(i>=12&&c[i-6]===v&&c[i-12]===v))v=(v+1)%5;
        c.push(v);
      }
      if(options(c).length>=3)return c;
    }
    return intro();
  }
  function intro(){return [
    0,1,2,3,0,4,
    2,0,3,4,1,2,
    4,3,0,0,2,1,
    1,2,1,4,3,4,
    3,1,2,1,0,2,
    0,4,1,2,4,3
  ];}
  function deal(c){
    const d=c.slice();
    for(let attempt=0;attempt<80;attempt++){
      for(let i=count-1;i>0;i--){
        let k=rand(i+1), t=d[k]; d[k]=d[i]; d[i]=t;
      }
      if(!lines(d).length&&options(d).length>=2&&d.some((v,i)=>v!==c[i]))return d;
    }
    const freshBoard=fresh(), bonuses=c.filter(kind);
    for(const v of bonuses){
      const ix=freshBoard.indexOf(color(v));
      if(ix>=0) freshBoard[ix]=v;
    }
    return freshBoard;
  }
  function shuffle(s){ return {...s,cells:deal(s.cells)}; }
  function targets(level){
    const base=(level-1)%5, three=level>=4&&level%3!==2;
    const need=Math.min(16,6+Math.floor((level-1)/3)*2)+(level-1)%3;
    return (three ? [base,(base+2)%5,(base+4)%5] : [base,(base+1+Math.floor((level-1)/5)%4)%5]).map((id,i)=>({id,got:0,need:three?Math.max(5,need-2+i):need+i*(level===1?0:1)}));
  }
  function start(level=1){
    return {level,cells:level===1?intro():fresh(),score:0,moves:0,combo:0,goals:targets(level)};
  }
  function solved(s){return s.goals.every(g=>g.got>=g.need);}
  function wave(c,swap){
    const burst=new Set(), created=new Map(), touched=new Set(), crosses=new Set(), triggers=[], blast=new Set();
    const activate=swap&&swap.some(i=>kind(c[i]));
    // A star exchange spends both pieces. Its own colour must not form a second
    // match, or turn a fruit of the chosen colour back into a new special.
    const starSwap=activate&&swap.some(i=>kind(c[i])===3);
    const groups=starSwap?[]:lines(c);
    if(!groups.length&&!activate)return null;
    if(activate)for(const i of swap)if(kind(c[i]))burst.add(i);
    // Identify shared centres before awarding stripes for either arm.
    for(const {ids} of groups)for(const i of ids){
      if(touched.has(i))crosses.add(i);
      touched.add(i);burst.add(i);
    }
    for(const i of crosses)if(!kind(c[i]))created.set(i,20+color(c[i]));
    for(const {ids,dir} of groups){
      if(ids.length<4||ids.some(i=>crosses.has(i)))continue;
      const pivot=(swap||[]).find(i=>ids.includes(i))??ids[Math.floor(ids.length/2)];
      if(!kind(c[pivot]))created.set(pivot,(ids.length>=5?15:dir===1?5:10)+color(c[pivot]));
    }
    // Advancing a Set iterator also processes newly added chain reactions, at most 36 cells.
    for(const i of burst){
      const bonus=kind(c[i]);
      if(!bonus)continue;
      // c already contains the exchanged pieces. Look up the other end of
      // the swap, regardless of which piece the player selected first.
      const target=bonus===3&&swap?.includes(i)?color(c[swap[0]===i?swap[1]:swap[0]]):color(c[i]);
      triggers.push([i,bonus,target]);
      for(let j=0;j<count;j++){
        if((bonus===1&&Math.floor(j/N)===Math.floor(i/N))||(bonus===2&&j%N===i%N)||(bonus===3&&color(c[j])===target))burst.add(j);
        if(bonus===4&&Math.abs(j%N-i%N)<=1&&Math.abs(Math.floor(j/N)-Math.floor(i/N))<=1){
          burst.add(j);blast.add(j);
        }
      }
    }
    return {hits:[...burst],created:[...created],triggers,blast:[...blast]};
  }
  function fall(c,w){
    const holes=new Set(w.hits), left=c.slice(), drop=Array(count).fill(0);
    for(const [i,v] of w.created){left[i]=v;holes.delete(i);}
    const d=left.slice();
    for(let col=0;col<N;col++){
      let missing=0;
      for(let i=count-N+col;i>=0;i-=N){
        if(holes.has(i))missing++;
        else{d[i+missing*N]=left[i];drop[i+missing*N]=missing;}
      }
      for(let k=0;k<missing;k++){let ix=col+k*N;d[ix]=rand(5);drop[ix]=missing;}
    }
    return {after:d,drop};
  }
  function hint(s){
    let best=-1, choice=null;
    for(const [a,b] of options(s.cells)){
      const c=swapped(s.cells,a,b), w=wave(c,[b,a]);
      if(!w)continue;
      let value=w.hits.length+3*w.created.length;
      for(const g of s.goals)value+=4*Math.min(g.need-g.got,w.hits.filter(i=>color(c[i])===g.id).length);
      if(value>best){choice=[a,b];best=value;}
    }
    return choice;
  }
  function turn(s,a,b){
    if(!adjacent(a,b)||solved(s))return null;
    let c=swapped(s.cells,a,b), w=wave(c,[b,a]);
    if(!w)return null;
    let score=s.score, goals=s.goals, frames=[], picked=0, mixed=false;
    while(w&&frames.length<16){
      const combo=frames.length+1;
      const points=(w.hits.length*10+w.created.length*20+w.triggers.length*30)*Math.min(combo,5);
      score+=points; picked+=w.hits.length;
      goals=goals.map(g=>({...g,got:Math.min(g.need,g.got+w.hits.filter(i=>color(c[i])===g.id).length)}));
      const {after,drop}=fall(c,w);
      frames.push({...w,c,points,score,goals,after,drop,combo});
      c=after;
      w=wave(c,null);
    }
    if(w||options(c).length===0){c=deal(c);mixed=true;}
    return {next:{...s,cells:c,score,moves:s.moves+1,goals,combo:Math.max(s.combo,frames.length)},frames,picked,mixed};
  }
  return {start,goals:targets,turn,shuffle,hint,solved,adjacent,moves:options,lines,color,kind};
});
