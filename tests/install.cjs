// Run with node tests/install.cjs. The browser prompt is simulated, not a device install.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=(file,encoding='utf8')=>fs.readFileSync(path.join(__dirname,'..',file),encoding);
const html=read('index.html'),root='https://example.org/guoyuan/',noop=()=>{};
async function assets(){
  const manifest=JSON.parse(read('app.webmanifest')),cached=new Set(),events={};
  assert.match(html,/<link[^>]*rel="manifest"[^>]*href="(?:\.\/)?app\.webmanifest"/);
  assert.equal(manifest.name,'果园消消乐');assert.equal(manifest.short_name,manifest.name);
  assert.equal(manifest.display,'standalone');
  for(const key of ['start_url','scope'])assert.equal(new URL(manifest[key],root).href,root);
  const self={registration:{scope:root},skipWaiting:noop,addEventListener:(name,fn)=>events[name]=fn};
  const caches={open:async()=>({addAll:async requests=>{
    for(const req of requests)cached.add(new URL(req.url||req,root).href);
  }})};
  vm.runInNewContext(read('sw.js'),{self,caches,URL,Request:class{constructor(url){this.url=url}}});
  let installed;events.install({waitUntil:p=>installed=p});await installed;
  for(const file of ['./','index.html','game.js','app.webmanifest'])assert(cached.has(new URL(file,root).href),file);
  for(const size of [192,512]){
    const icon=manifest.icons.find(i=>i.sizes===size+'x'+size&&i.type==='image/png'&&(!i.purpose||i.purpose.includes('any')));
    assert(icon,'Missing PNG icon '+size);
    const png=read(icon.src,null);
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
    assert(cached.has(new URL(icon.src,root).href),'Missing from offline cache: '+icon.src);
  }
}
function phone(standalone=false,ua='',url=root){
  function element(){
    const listeners={};
    return {dataset:{},style:{},hidden:false,classList:{toggle:noop,add:noop,remove:noop},
      addEventListener:(k,fn)=>(listeners[k]??=[]).push(fn),
      fire(k,e={}){for(const fn of listeners[k]||[])fn(e)},
      appendChild:noop,setAttribute:noop,removeAttribute:noop,focus:noop,getContext:()=>null,
      get firstChild(){return this},get lastChild(){return this},querySelectorAll:()=>[element(),element(),element()]};
  }
  const ids={};
  for(const [tag,id] of html.matchAll(/<[^>]+\bid="(\w+)"[^>]*>/g))ids[id]=Object.assign(element(),{hidden:/\shidden\b/.test(tag)});
  assert(ids.install,'Missing home screen button');
  const document=Object.assign(element(),{documentElement:element(),getElementById:id=>ids[id],createElement:element,querySelector:element});
  const win=Object.assign(element(),{document,URL,location:new URL(url),isSecureContext:true,innerWidth:390,
    navigator:{userAgent:'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 '+ua},
    matchMedia:q=>({matches:standalone&&q.includes('standalone'),addEventListener:noop}),
    localStorage:{getItem:()=>null,setItem:noop},setTimeout:noop,clearTimeout:noop,
    Orchard:require('../engine.js'),OrchardAudio:{set:noop,play:noop,unlock:noop}});
  win.window=win;vm.runInNewContext(read('game.js'),win);
  return {win,ids};
}
(async()=>{
  await assets();
  assert.equal(phone(true).ids.install.hidden,true);
  assert.equal(phone(false,'','file:///index.html').ids.install.hidden,true);
  const wx=phone(false,'MicroMessenger/8.0',root+'#desktop');
  assert.equal(wx.ids.cover.hidden,false);
  for(const term of ['微信','打开方式','荣耀浏览器','复制游戏网址'])assert(wx.ids.detail.innerHTML.includes(term));
  const honor=phone(false,'HONORBrowser/15');
  await honor.ids.install.onclick();
  assert.match(honor.ids.detail.innerHTML,/荣耀浏览器右下角/);
  honor.ids.close.onclick();
  let rejected=0;
  honor.win.fire('beforeinstallprompt',{preventDefault:noop,prompt(){rejected++;throw Error('not permitted')}});
  await honor.ids.install.onclick();
  assert.equal(honor.ids.cover.hidden,false);
  honor.ids.close.onclick();await honor.ids.install.onclick();assert.equal(rejected,1);
  const cancelled=phone();
  cancelled.win.fire('beforeinstallprompt',{preventDefault:noop,prompt:noop,userChoice:Promise.resolve({outcome:'dismissed'})});
  await cancelled.ids.install.onclick();
  assert.equal(cancelled.ids.install.hidden,false);
  assert.match(cancelled.ids.message.textContent,/取消/);
  const {win,ids}=phone();
  assert.equal(ids.install.hidden,false);
  await ids.install.onclick();
  assert.equal(ids.cover.hidden,false);
  assert.match(ids.detail.innerHTML,/桌面|主屏幕/);ids.close.onclick();
  let prompts=0,deferred=false;
  const userChoice=Promise.resolve({outcome:'accepted'});
  win.fire('beforeinstallprompt',{preventDefault(){deferred=true},prompt(){prompts++;return userChoice},userChoice});
  assert(deferred);assert.equal(prompts,0);
  await ids.install.onclick();assert.equal(prompts,1);
  win.fire('appinstalled');assert.equal(ids.install.hidden,true);
  console.log('PASS manifest, PNG dimensions, offline cache, Android instructions, install prompt and standalone mode.');
})().catch(e=>{console.error(e);process.exit(1)});
