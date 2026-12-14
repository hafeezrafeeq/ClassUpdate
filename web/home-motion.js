// Three separate jobs: Locomotive owns scrolling, GSAP sequences the story,
// and Motion uses native keyframes for direct responses to a selection.
export function mountMotion({LocomotiveScroll,gsap,animate},playIntro){
  const controller=new AbortController();
  const {signal}=controller;
  const scene=document.querySelector('.scene');
  const desktop=matchMedia('(min-width: 851px) and (pointer: fine)');
  const short=matchMedia('(max-width: 710px)');
  const effects=new Set();
  const context=gsap.context(()=>{});
  const by=(selector,root=document)=>root.querySelector(selector);
  const all=(selector,root=document)=>[...root.querySelectorAll(selector)];

  function motion(node,frames,duration,delay=0){
    const controls=animate(node,frames,{duration,delay,ease:[.2,.8,.2,1]});
    effects.add(controls);
    controls.finished.finally(()=>effects.delete(controls));
    return controls;
  }

  function enterCampus(){
    const timeline=gsap.timeline({defaults:{ease:'power3.out'}});
    const settle={clearProps:'opacity,transform'};
    timeline
      .from('.headline>span',{yPercent:95,opacity:0,duration:.7,stagger:.095,...settle},0)
      .from('.school-art',{scale:.94,y:short.matches?12:27,opacity:0,duration:.94,...settle},.04)
      .from('.copy p,.copy .actions',{y:16,opacity:0,duration:.54,stagger:.1,...settle},.28)
      .from('.grade .float,.update .float',{scale:.84,y:18,opacity:0,duration:.62,stagger:.19,
        ease:'back.out(1.55)',...settle},.44)
      .from('.pencil path',{strokeDashoffset:1,duration:.52,ease:'power2.inOut'},.58)
      .from('.check-stroke',{strokeDashoffset:1,duration:.35},.86)
      .from('.glints path',{scale:0,rotation:-38,transformOrigin:'50% 50%',
        ease:'back.out(2)',duration:.5,stagger:.09},.65)
      .from('.update .symbol svg',{rotation:-16,scale:.68,duration:.44,ease:'back.out(2)'},.92);
    return timeline;
  }

  // Scroll movement lives on the outer layers. The cards themselves follow
  // the pointer a few pixels, so the two transforms never replace each other.
  function cardDepth(){
    if(signal.aborted)return;
    const layers=all('.float',scene).map((el,i)=>{
      const config={duration:.65,ease:'power3.out'};
      return {x:gsap.quickTo(el,'x',config),y:gsap.quickTo(el,'y',config),depth:i?-10:8};
    });
    const move=(x,y)=>layers.forEach(layer=>{
      layer.x(layer.depth*x);
      layer.y(layer.depth*y);
    });
    scene.addEventListener('pointermove',event=>{
      if(!desktop.matches||event.pointerType==='touch')return;
      const r=scene.getBoundingClientRect();
      move(2*(event.clientX-r.left)/r.width-1,2*(event.clientY-r.top)/r.height-1);
    },{signal,passive:true});
    scene.addEventListener('pointerleave',()=>move(0,0),{signal});
    desktop.addEventListener('change',()=>move(0,0),{signal});
  }

  function reveal({detail:{target,way}}){
    if(way!=='enter'||target.contains(document.activeElement))return;
    context.add(()=>{
      const rise=(items,delay=0,stagger=.075)=>{
        if(!items.length)return;
        gsap.from(items,{opacity:0,y:short.matches?13:24,delay,stagger,duration:.57,
          ease:'power3.out',clearProps:'opacity,transform'});
      };
      if(target.id==='showcase'){
        rise(all('.show-grid>div',target));
      }else if(target.matches('.steps article')){
        const column=short.matches?0:all('.steps article').indexOf(target)%(desktop.matches?4:2);
        const delay=column*.085;
        gsap.from(by('.step-line',target),{scaleX:0,duration:.57,delay,ease:'power2.out'});
        rise(all('h3,p',target),delay+.06,.055);
      }else if(target.matches('.messaging')){
        rise(all(':scope>div:first-child>*',target));
      }else if(target.matches('.phone')){
        gsap.from(target,{rotation:short.matches?0:2,scale:.94,opacity:0,y:20,duration:.55,
          ease:'power3.out',clearProps:'transform,opacity'});
        gsap.from(by('.bubble',target),{scale:.86,opacity:0,duration:.48,delay:.3,
          ease:'back.out(1.55)',clearProps:'transform,opacity'});
      }else if(target.id==='plans'){
        // Keep purchase buttons in place while the price headings settle.
        all('.plan',target).forEach((plan,i)=>{
          const delay=i*(short.matches ? .045 : .085);
          gsap.from(plan,{opacity:.4,duration:.4,delay,clearProps:'opacity'});
          rise(all('h3,.price,.muted',plan),delay,.035);
        });
      }else if(target.matches('.faq')){
        rise(all('h2',target));
        // A moving summary can slip out from under the pointer on first click.
        gsap.from(all('details',target),{opacity:.5,duration:.35,stagger:.05,clearProps:'opacity'});
      }else if(target.matches('.closing')){
        rise(all('h2,.actions',target));
      }else if(target.matches('.section-intro')){
        rise(all('h2,p',target));
      }else rise([target]);
    });
  }

  // Keep the real pressed state, text, price and checkout URL current even
  // during rapid switching. Only a decorative surface slides between buttons.
  function switchTab({detail:{previous,button}}){
    const from=previous.getBoundingClientRect(), to=button.getBoundingClientRect();
    const glider=document.createElement('span');
    glider.className='tab-glider';
    glider.setAttribute('aria-hidden','true');
    const strip=button.closest('.tablist');
    for(const stale of all('.tab-glider',strip))stale.remove();
    previous.classList.remove('gliding');
    button.classList.add('gliding');
    button.append(glider);
    const dx=from.left-to.left;
    motion(glider,{transform:['translateX('+dx+'px) scaleX('+(from.width/to.width)+')','none']},.34)
      .finished.then(()=>{
        if(!glider.isConnected)return;
        glider.remove();
        button.classList.remove('gliding');
      });
    if(button.dataset.view){
      const offset=(dx<0?1:-1)*16;
      motion(by('.show-grid>div'),{opacity:[.25,1],transform:['translateX('+offset+'px)','none']},.33);
      all('.preview h3,.preview .row').forEach((el,i)=>{
        motion(el,{opacity:[0,1],transform:['translateY(10px)','none']},.34,i*.045);
      });
    }else{
      const dy=button.dataset.period==='annual'?12:-12;
      all('.plan').forEach((plan,i)=>{
        motion(by('.price',plan),{opacity:[.25,1],transform:['translateY('+dy+'px)','none']},.32,i*.035);
        motion(by('.muted',plan),{opacity:[0,1]},.28,i*.035);
      });
    }
  }

  let scroll;
  function anchor(event){
    if(event.defaultPrevented||event.button!==0||event.altKey||event.shiftKey||event.ctrlKey||event.metaKey)return;
    const link=event.target.closest('a[href^="#"],a[href^="/#"]');
    if(!link||link.classList.contains('skip')||link.target||!link.hash)return;
    const target=document.getElementById(link.hash.slice(1));
    if(!target)return;
    event.preventDefault();
    if(location.hash!==link.hash)history.pushState(null,'',link.hash);
    scroll.scrollTo(link.hash==='#home'?0:target,{
      duration:.75,easing:t=>1-Math.pow(1-t,3),
      onComplete:()=>{
        target.setAttribute('tabindex','-1');
        target.focus({preventScroll:true});
      }
    });
  }

  function dispose(){
    controller.abort();
    scroll?.destroy();
    context.revert();
    for(const controls of effects)controls.complete();
    document.documentElement.removeAttribute('data-scroll-orientation');
  }

  try{
    window.addEventListener('cu:reveal',reveal,{signal});
    document.addEventListener('cu:selection',switchTab,{signal});
    scroll=new LocomotiveScroll({
      lenisOptions:{lerp:.14,smoothWheel:true,syncTouch:false,stopInertiaOnNavigate:true},
      triggerRootMargin:'0px 0px -36px 0px',
      initCustomTicker:tick=>{if(!signal.aborted)gsap.ticker.add(tick);},
      destroyCustomTicker:tick=>gsap.ticker.remove(tick)
    });
    document.addEventListener('click',anchor,{signal});
    context.add(()=>{
      if(playIntro)enterCampus().eventCallback('onComplete',()=>context.add(cardDepth));
      else cardDepth();
    });
    return dispose;
  }catch(error){
    dispose();
    throw error;
  }
}
