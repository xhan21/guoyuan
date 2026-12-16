'use strict';
// Run: node --expose-gc tests/soak.cjs [measured moves] [integer seed]
// Pure engine checks. This is not a rendering or browser memory benchmark.
const assert = require('node:assert/strict');
const {performance} = require('node:perf_hooks');
const total = Number(process.argv[2] || 20000);
const seed = Number(process.argv[3] || 20261216) >>> 0;
assert(Number.isSafeInteger(total) && total >= 10000);
assert(global.gc, 'Run Node with --expose-gc to measure retained heap');
let rng = seed;
Math.random = () => {
  let t = (rng = (rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const E = require('../engine.js');
const N = 6, SIZE = N*N, warmup = 2000;
const edges = [];
for (let a = 0; a < SIZE; a++) {
  if (a % N < N-1) edges.push([a, a+1]);
  if (a < SIZE-N) edges.push([a, a+N]);
}
const edgeKey = (a,b) => Math.min(a,b)*SIZE + Math.max(a,b);
const allowed = new Set(edges.map(([a,b]) => edgeKey(a,b)));
const pick = arr => arr[Math.floor(Math.random()*arr.length)];
let s = E.start(1), steps = 0, wins = 0, shuffles = 0, rejected = 0;
let maxFrames = 0, maxSave = 0, maxLevelMoves = 0, maxCombo = 0;

// Independent plain-fruit detector. Bonus activations can add extra legal swaps.
function triple(c, pos) {
  for (const stride of [1,N]) {
    const loc = stride === 1 ? pos % N : Math.floor(pos/N);
    let count = 1;
    for (let d = 1; d <= loc && c[pos-d*stride]%5 === c[pos]%5; d++) count++;
    for (let d = 1; d+loc < N && c[pos+d*stride]%5 === c[pos]%5; d++) count++;
    if (count >= 3) return true;
  }
  return false;
}
function valid(state) {
  const c = state.cells;
  assert.equal(c.length, SIZE);
  for (let i = 0; i < SIZE; i++) {
    assert(Number.isSafeInteger(c[i]) && c[i] >= 0, 'Invalid cell');
    assert(!triple(c,i), 'Already-matched triple left in a settled board');
  }
  for (const k of ['score','moves','level','combo']) {
    assert(Number.isSafeInteger(state[k]) && state[k] >= 0, 'Invalid ' + k);
  }
  assert(state.goals.length > 0);
  for (const g of state.goals) {
    assert(Number.isSafeInteger(g.need) && g.need > 0);
    assert(Number.isSafeInteger(g.got) && g.got >= 0);
  }
  assert.equal(E.solved(state), state.goals.every(g => g.got >= g.need));
}
function checkMoves(c, choices) {
  assert(choices.length > 0, 'Board has no moves');
  const listed = new Set();
  for (const [a,b] of choices) {
    assert(Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a < SIZE && b >= 0 && b < SIZE);
    const key = edgeKey(a,b);
    assert(allowed.has(key), 'Hint crosses a row boundary or skips a cell');
    listed.add(key);
  }
  if (steps%25 !== 0) return;
  const copy = c.slice();
  for (const [a,b] of edges) {
    if (copy[a] >= 5 || copy[b] >= 5) continue;
    [copy[a],copy[b]] = [copy[b],copy[a]];
    const legal = triple(copy,a) || triple(copy,b);
    [copy[a],copy[b]] = [copy[b],copy[a]];
    assert.equal(listed.has(edgeKey(a,b)), legal, 'Legal move list disagrees with independent scan');
  }
  const illegal = edges.find(([a,b]) => !listed.has(edgeKey(a,b)));
  const before = JSON.stringify(s);
  for (const [a,b] of [[-1,0],[0,0],[5,6],[35,36],[0,7],[0,2],...(illegal ? [illegal] : [])]) {
    assert.equal(E.turn(s,a,b),null,'Invalid pair accepted ' + a + ',' + b);
    assert.equal(JSON.stringify(s),before,'Invalid turn changed the game');
    rejected++;
  }
}
function advance() {
  if (steps%53 === 17) {
    const before = JSON.stringify(s);
    const shuffled = E.shuffle(s);
    assert.equal(JSON.stringify(s),before,'Shuffle mutated prior save');
    for (const k of ['score','moves','level','goals']) assert.deepEqual(shuffled[k],s[k]);
    s = shuffled;
    shuffles++;
  }
  valid(s);
  const before = JSON.stringify(s);
  maxSave = Math.max(maxSave,Buffer.byteLength(before));
  const choices = E.moves(s.cells);
  checkMoves(s.cells,choices);
  const [a,b] = steps%3 === 0 ? choices[0] : pick(choices);
  const result = steps%2 ? E.turn(s,a,b) : E.turn(s,b,a);
  assert.equal(JSON.stringify(s),before,'Turn mutated prior save');
  assert(result && Array.isArray(result.frames) && result.frames.length > 0,'Legal swap failed');
  maxFrames = Math.max(maxFrames,result.frames.length);
  const n = result.next;
  assert.equal(n.level,s.level);
  assert.equal(n.moves,s.moves+1);
  assert(n.score > s.score,'Valid swap did not increase score');
  assert.equal(n.goals.length,s.goals.length);
  for (let i = 0; i < s.goals.length; i++) {
    const g = n.goals[i], old = s.goals[i];
    assert.equal(g.id,old.id);
    assert.equal(g.need,old.need);
    assert(g.got >= old.got,'Goal progress decreased');
  }
  maxLevelMoves = Math.max(maxLevelMoves,n.moves);
  maxCombo = Math.max(maxCombo,n.combo);
  s = steps%31 === 0 ? JSON.parse(JSON.stringify(n)) : n;
  if (E.solved(s)) {
    valid(s);
    const nextLevel = s.level + 1;
    s = E.start(nextLevel);
    assert.equal(s.level,nextLevel);
    assert.equal(s.score,0);
    assert.equal(s.moves,0);
    wins++;
  }
  steps++;
}
function heap() {
  global.gc();
  global.gc();
  return process.memoryUsage().heapUsed;
}
try {
  for (let i = 0; i < warmup; i++) advance();
  const base = heap(), baselineWins = wins;
  let startHeap = base, lastHeap = base, elapsed = 0;
  const samples = [];
  for (let part = 1; part <= 10; part++) {
    const until = warmup + Math.floor(total*part/10);
    const count = until - steps;
    const t0 = performance.now();
    while (steps < until) advance();
    const dt = performance.now()-t0;
    elapsed += dt;
    lastHeap = heap();
    if (part === 1) startHeap = lastHeap;
    samples.push({moves:steps-warmup, completed:wins-baselineWins,
      usPerMoveWithChecks:+(dt*1000/count).toFixed(2), heapKiB:Math.round(lastHeap/1024)});
  }
  console.table(samples);
  console.log({seed, warmup, measuredMoves:total, measuredWins:wins-baselineWins,
    movesPerSecond:Math.round(total*1000/elapsed), heapChangeKiB:Math.round((lastHeap-base)/1024),
    heapChangeAfterFirstBatchKiB:Math.round((lastHeap-startHeap)/1024),
    includingWarmup:{steps,wins,rejected,shuffles,maxFrames,maxCombo,maxLevelMoves,maxSaveBytes:maxSave}});
  assert(wins > baselineWins,'No completed levels');
  assert(lastHeap-startHeap < 8*1024*1024,'More than 8 MiB heap retained after warm-up');
} catch (error) {
  console.error({seed,steps,rng,state:s});
  throw error;
}
