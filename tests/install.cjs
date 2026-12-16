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
  assert.match(html,/<a id="install" href="#desktop"/);
  assert.match(read('style.css'),/#desktop:target/);
  ids.honorSteps.innerHTML=html.split('<div id="honorSteps">')[1].split('</div>')[0];
  Object.defineProperty(ids.detail,'innerHTML',{set(value){
    this.html=value;
    for(const id of ['nativeInstall','installtip','copytip'])ids[id]=value.includes('id="'+id+'"')?element():null;
  },get(){return this.html}});
  const document=Object.assign(element(),{documentElement:element(),getElementById:id=>ids[id],createElement:element,querySelector:element});
  const win=Object.assign(element(),{document,URL,location:new URL(url),isSecureContext:true,innerWidth:390,
    navigator:{userAgent:'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 '+ua},
    matchMedia:q=>({matches:standalone&&q.includes('standalone'),addEventListener:noop}),
    localStorage:{getItem:()=>null,setItem:noop},setTimeout:noop,clearTimeout:noop,
    Orchard:require('../engine.js'),OrchardAudio:{set:noop,play:noop,unlock:noop}});
  win.window=win;vm.runInNewContext(read('game.js'),win);
  const press=act=>ids.detail.fire('click',{target:{closest:()=>({dataset:{act}})}});
  return {win,ids,press};
}
(async()=>{
  await assets();
  assert.equal(phone(true).ids.install.hidden,true);
  assert.equal(phone(false,'','file:///index.html').ids.install.hidden,true);
  const wx=phone(false,'MicroMessenger/8.0',root+'#desktop');
  assert.equal(wx.ids.cover.hidden,false);
  for(const term of ['微信','打开方式','荣耀浏览器','复制游戏网址'])assert(wx.ids.detail.innerHTML.includes(term));
  const honor=phone(false,'HONORBrowser/15');
  let prevented=0;
  honor.ids.install.onclick({preventDefault:()=>prevented++});
  assert.equal(prevented,1);
  assert.match(honor.ids.detail.innerHTML,/工具箱/);
  assert.match(honor.ids.detail.innerHTML,/问AI/);
  honor.ids.close.onclick();
  honor.win.location.hash='#desktop';honor.win.fire('hashchange');
  assert(!honor.ids.cover.hidden);
  honor.ids.close.onclick();
  honor.ids.prefs.onclick();honor.press('desktop');
  assert.match(honor.ids.detail.innerHTML,/问AI/);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  for(const scenario of ['throw','rejected','hangPrompt','hangChoice','dismissed','accepted']){
    const {ids,win,press}=phone();
    let prompts=0,deferred=0;
    const pending=new Promise(noop);
    const userChoice=scenario==='hangChoice'?pending:Promise.resolve({outcome:scenario});
    win.fire('beforeinstallprompt',{preventDefault(){deferred++},prompt(){
      prompts++;
      if(scenario==='throw')throw Error('blocked');
      if(scenario==='rejected')return Promise.reject(Error('blocked'));
      if(scenario==='hangPrompt')return pending;
    },userChoice});
    assert.equal(deferred,1);
    assert(!ids.install.hidden);
    ids.install.onclick();
    assert(!ids.cover.hidden);
    assert.match(ids.detail.innerHTML,/添加到桌面/);
    assert.equal(prompts,0);
    press('nativeInstall');await tick();
    assert.equal(prompts,1);assert(!ids.cover.hidden);
    if(scenario==='dismissed')assert.match(ids.installtip.textContent,/取消/);
    if(scenario==='throw'||scenario==='rejected')assert.match(ids.installtip.textContent,/没有打开/);
    if(scenario==='accepted'){
      win.fire('appinstalled');assert(ids.install.hidden);assert(ids.cover.hidden);
    }else{
      ids.close.onclick();assert(ids.cover.hidden);
      ids.install.onclick();assert(!ids.cover.hidden);assert.equal(prompts,1);
      assert.match(ids.detail.innerHTML,/工具箱/);
    }
  }
  console.log('PASS icons/cache, WeChat, Honor, settings, link, native prompt accepted/dismissed/failed/hung, standalone and repeat taps.');
})().catch(e=>{console.error(e);process.exit(1)});
