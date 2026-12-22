'use strict';
// Inject a tactical scene in the response only. Gestures go through the same
// pointer events and WeChat Touch callbacks as real play.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:18642/mini/?v=19&web=1';
const probe = `
globalThis.tac = {
  ready:()=>!!run && !loading,
  setup:()=>{
    commandPause=true;
    const b=base(), x=b.x+740, y=b.y-330;
    const put=(k,l,t)=>run.add(k,0,x+l,y+t);
    const actors=[put('tank',-65,32),put('heavy',-48,66),put('rifle',-69,68),
      put('rifle',-135,82),put('flakcar',55,50),put('repairvan',80,150),put('volley',-55,146)];
    actors[0].hp-=220;
    run.refresh();lastFog=lastMini=-100;
    cam={x,y,z:Math.min(1.3,sw/600)};
    bounded();choose(actors);paint();
    tac.actors=actors;
    return actors.map(a=>a.id);
  },
  sample:()=>{
    const ring=commandRing, h=held;
    return {
      mode,box,selected:run&&picked().map(u=>u.id),cam,
      actors:tac.actors?.map(a=>({id:a.id,k:a.k,x:project(a).x,y:project(a).y-12*cam.z,hold:a.hold,order:a.order})),
      ranks:h?.ranks && [...h.ranks].map(([a,v])=>[a.id,v.x,v.y]),
      targets:targets.map(({id,x,y,w,h})=>({id,x:x+w/2,y:y+h/2,w,h})),
      ring:ring && {x:ring.x,y:ring.y,r:ring.r,hot:ring.hot,team:ring.team.length,
        items:ring.choices.map(({id},i,arr)=>({id,x:ring.x+ring.r*0.7*Math.sin(i*2*Math.PI/arr.length),y:ring.y-ring.r*0.7*Math.cos(i*2*Math.PI/arr.length)})),
        picks:ringCards(ring).map(({id,x,y,w,h})=>({id,x:x+w/2,y:y+h/2}))}
    };
  },
  all:()=>{choose(tac.actors);paint()},
  edge:()=>{const a=tac.actors[1];cam.x+=(project(a).x-sw+28)/cam.z;paint()},
  cancel:cancelTouches,
  advance:()=>{for(let i=0;i<18/STEP;i++)run.tick();paint()}
};`;
async function test(browser,width,height){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,locale:'zh-CN'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const portrait=width<height, w=Math.max(width,height), h=Math.min(width,height);
  await page.route('**/mini/game/game.js*', async r=>{
    const response=await r.fetch({timeout:60000}), source=(await response.text()).trimEnd();
    assert(source.endsWith('})();'));
    await r.fulfill({response,body:source.slice(0,-5)+probe+'})();'});
  });
  const state=()=>page.evaluate(()=>tac.sample());
  const at=p=>portrait?[width-p.y,p.x]:[p.x,p.y];
  const tick=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  const shot=async name=>{
    if(process.env.CAPTURE) await page.screenshot({path:process.env.CAPTURE+'-'+width+'-'+name+'.jpg',quality:96});
  };
  const tap=async p=>{await page.touchscreen.tap(...at(p));await tick()};
  const down=async p=>{await page.mouse.move(...at(p));await page.mouse.down()};
  const up=async()=>{await page.mouse.up();await tick()};
  const move=async p=>{await page.mouse.move(...at(p),{steps:5});await tick()};
  const waitRing=()=>page.waitForFunction(()=>!!tac.sample().ring,null,{timeout:1800});
  const find=(s,id)=>{const r=s.targets.find(r=>r.id===id);assert(r,'missing '+id);return r};
  const stroke=[{x:w*0.27,y:h*0.41},{x:w*0.46,y:h*0.24},{x:w*0.58,y:h*0.25},{x:w*0.77,y:h*0.4}];
  try{
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:65000});
    await page.waitForFunction(()=>globalThis.tac?.sample().targets.some(t=>t.id==='start'));
    await tap(find(await state(),'start'));
    await page.waitForFunction(()=>tac.ready(),null,{timeout:55000});
    const ids=await page.evaluate(()=>tac.setup());
    await tick();
    let s=await state();
    const crowd=s.actors[1];
    await down(crowd);await waitRing();await up();
    s=await state();
    assert(s.ring && s.ring.team===7);
    assert(s.ring.picks.length>=3);
    await shot('wheel');
    await tap(s.ring.picks.find(p=>p.id==='pick:'+ids[2]));
    assert.deepEqual((await state()).selected,[ids[2]]);
    await page.evaluate(()=>tac.all());
    await down(crowd);await waitRing();
    const item=(await state()).ring.items.find(t=>t.id==='line');
    await move(item);
    assert.equal((await state()).ring.hot,'line');
    await up();
    assert.equal((await state()).mode,'line');
    await down(stroke[0]);
    for(const p of stroke.slice(1)) await move(p);
    s=await state();
    assert.equal(s.ranks.length,ids.length);
    assert(!s.actors.some(a=>a.order));
    await shot('line');
    await up();
    let ordered=await state();
    assert.equal(ordered.mode,'');
    for(const [id,x,y] of s.ranks){
      const o=ordered.actors.find(a=>a.id===id).order;
      assert(o.slot.post && Math.hypot(o.x-x,o.y-y)<2,'release disagreed with preview');
    }
    await page.evaluate(()=>tac.advance());await tick();
    s=await state();
    assert(s.actors.every(a=>a.hold && !a.order),JSON.stringify(s.actors));
    await shot('posted');
    await tap(find(s,'line'));await down(stroke[0]);await move(stroke[1]);
    await page.evaluate(()=>tac.cancel());await up();
    assert((await state()).actors.every(a=>a.hold && !a.order));
    await tap(find(await state(),'cancel'));
    await page.evaluate(()=>tac.edge());await tick();
    s=await state();await down(s.actors[1]);await waitRing();await up();
    s=await state();assert(s.ring.x+s.ring.r<w);
    assert(s.ring.picks.every(p=>p.x>0 && p.x<w));
    await shot('edge');
    await tap(s.ring);
    assert(!(await state()).ring);
    await down({x:w*0.37,y:h*0.74});
    await page.waitForFunction(()=>tac.sample().box!==null,null,{timeout:1300});
    await up();
    assert.deepEqual(errors,[]);
    console.log('PASS',width,height,'pin, crowded selection, slide, draw, preview, hold, cancel, edge, empty-ground box');
  }catch(e){console.error(errors);await shot('failure');throw e}
  finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{for(const [w,h] of [[844,390],[320,568],[667,375]])await test(browser,w,h)}
  finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
