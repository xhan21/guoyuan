// Run with node tests/specials.cjs. All assertions use the public turn() API.
'use strict';
const assert = require('node:assert/strict');
const E = require('../engine.js');
const N = 6, pivot = 14;
const board = (offset = 0) => Array.from({length: N*N}, (_, i) =>
  (i%N + 2*Math.floor(i/N) + offset) % 5);
const sorted = ids => Array.from(ids).sort((a,b) => a-b);
const area = i => board().map((_,j) => j).filter(j =>
  Math.abs(j%N - i%N) <= 1 && Math.abs(Math.floor(j/N) - Math.floor(i/N)) <= 1);
let cases = 0;
function play(cells, a, b, refill = []) {
  const state = {...E.start(), cells, goals:board().slice(0,5).map(id=>({id,need:99,got:0}))};
  const before = JSON.stringify(state);
  assert.equal(E.lines(cells).length,0,'Fixture already contains a match');
  let seed = 73, step = 0;
  const random = Math.random;
  try {
    Math.random = () => step < refill.length ? (refill[step++] + .5) / 5 :
      (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
    const turn = E.turn(state,a,b);
    assert.ok(turn,'Expected valid swap '+a+' / '+b);
    assert.equal(JSON.stringify(state),before,'Original state mutated');
    assert.equal(turn.next.moves,1);
    cases++;
    return turn.frames;
  } finally { Math.random = random; }
}
function checkShape(name, offsets, sourceOffset, kind) {
  // Reserve fruit 0 for this shape only, so unrelated matches cannot interfere.
  const cells = board().map((_,i) => 1 + ((i%N+2*Math.floor(i/N))%4));
  const source = pivot+sourceOffset;
  for (const offset of offsets) cells[pivot+offset]=0;
  cells[source]=0;
  for(const [a,b] of [[source,pivot],[pivot,source]]) {
    const [f] = play(cells,a,b);
    assert.deepEqual(sorted(f.hits),sorted([pivot,...offsets.map(d=>pivot+d)]),name);
    assert.deepEqual(f.created,[[pivot,5*kind]],name+' must make one special at the intersection');
    assert.ok(f.after.includes(5*kind),name+' must leave the special on the board');
  }
}
checkShape('horizontal four',[-1,1,2],-6,1);
checkShape('vertical four',[-6,6,12],-1,2);
checkShape('horizontal five',[-2,-1,1,2],-6,3);
checkShape('vertical five',[-12,-6,6,12],-1,3);
for (const x of [-1,1]) for (const y of [-6,6]) {
  checkShape('L '+x+'/'+y,[x,x*2,y,y*2],-x,4);
}
for (const d of [-1,1,-6,6]) {
  const axis = Math.abs(d)===1 ? 6 : 1;
  checkShape('T '+d,[-axis,axis,d,d*2],-d,4);
}
{
  // An ordinary swap changes only one square of each colour. Both new arms
  // must include that square, so a different pivot is possible only on a cascade.
  const cells = board();
  cells[2] = cells[7] = cells[14] = 1;
  cells[13] = 3;
  cells[15] = cells[16] = 0;
  for(const [a,b] of [[7,8],[8,7]]) {
    const [first,corner] = play(cells,a,b,[0,0,0]);
    assert.deepEqual(sorted(first.hits),[2,8,14]);
    assert.deepEqual(sorted(corner.hits),[2,8,14,15,16]);
    assert.deepEqual(corner.created,[[14,20]],'Cascade L must use its own pivot');
  }
}
{
  // A clean board cannot acquire an exact plus by one ordinary swap. Clear
  // column 2 first, then land three matching fruit between two matching arms.
  const cells = board();
  cells[15] = 0;
  cells[31] += 10;
  const [,cross] = play(cells,31,32,[2,0,0,0,4,1]);
  assert.deepEqual(sorted(cross.hits),[8,13,14,15,20]);
  assert.deepEqual(cross.created,[[14,20]],'Cascade plus must create one 3x3 bomb');
}
for(let offset=0;offset<5;offset++) for(const d of [-6,-1,1,6]) {
  // Each centre has four neighbours of four distinct colours, all different from itself.
  const cells=board(offset), partner=pivot+d, target=cells[partner];
  cells[pivot]+=15;
  const others=cells.flatMap((v,i)=>v===target && i!==partner?[i]:[]);
  for (const [a,b] of [[pivot,partner],[partner,pivot]]) {
    const [f]=play(cells,a,b);
    assert.deepEqual(sorted(f.hits),sorted([pivot,partner,...others]),'Star must consume itself and all of the OTHER fruit');
    assert.equal(f.goals.find(g=>g.id===target).got,others.length+1,'Target collection count');
  }
}
{
  // Without the star rule this swap would make a four and a five at once.
  // Try the star on either side, and both selection orders for each side.
  const base = board();
  for (const row of [0,1,3]) {
    base[row*N+2] = 2;
    base[row*N+3] = 1;
  }
  for (const [source,partner] of [[14,15],[15,14]]) {
    const cells = base.slice(), own = cells[source], target = cells[partner];
    cells[source] += 15;
    const expected = cells.flatMap((v,i) => v===target || i===source ? [i] : []);
    for (const [a,b] of [[source,partner],[partner,source]]) {
      const [f] = play(cells,a,b);
      assert.deepEqual(E.lines(f.c).map(line=>line.ids),[[2,8,14,20],[3,9,15,21,27]]);
      assert.deepEqual(sorted(f.hits),expected,'Incidental lines must not override the star');
      assert.deepEqual(f.created,[],'Do not leave a stripe or star behind');
      assert.deepEqual(f.triggers,[[partner,3,target]]);
      assert.equal(f.goals.find(g=>g.id===own).got,1,'Only the star itself counts for its own colour');
      assert.equal(f.goals.find(g=>g.id===target).got,expected.length-1);
    }
  }
}
// Every board position as the landing square, including all four edges and corners.
for(let landing=0;landing<N*N;landing++) {
  const src=landing%N ? landing-1 : landing+1;
  const cells=board();
  cells[src]+=20;
  for(const [a,b] of [[src,landing],[landing,src]]) {
    const [f]=play(cells,a,b);
    assert.deepEqual(sorted(f.hits),area(landing),'Wrong 3x3 footprint at '+landing);
  }
}
{
  // Two overlapping blasts and a stripe. Each hit and each bonus should count exactly once.
  const cells=board();
  cells[13]+=20;
  cells[21]+=20;
  cells[22]+=5;
  const [f]=play(cells,13,14);
  const expected = new Set([...area(14),...area(21),18,19,20,21,22,23]);
  assert.deepEqual(sorted(f.hits),sorted(expected));
  assert.deepEqual(sorted(f.triggers.map(t=>t[0])),[14,21,22]);
}
console.log('PASS '+cases+' deterministic special-fruit cases');
