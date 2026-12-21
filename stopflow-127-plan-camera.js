/* A local view over the service SVG. Never changes the room or a booking. */
(function(root){
 'use strict';
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
 const point=e=>({x:e.clientX,y:e.clientY});
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 function connect({S,layout,cancelBooking}){
  let controller,scope='',period='',offset={x:0,y:0},anchor=null,command=null;
  function reset(){
   offset={x:0,y:0};S.planZoom=1;anchor=null;
  }
  function unbind(){controller?.abort();controller=null;command=null}
  function bind(node,fixed=false){
   unbind();
   const svg=node.querySelector('svg[data-sf127-camera]');
   if(!svg||S.editor)return;
   const editing=fixed||!!layout?.active()||!!svg.querySelector('[data-sf126-surface]');
   const [width,height]=svg.dataset.sf127Camera.split(' ').map(Number);
   const id=JSON.stringify([S.key,S.seq,S.day,S.plan,width,height]);
   if(id!==scope||(period!==S.period&&!editing))reset();
   scope=id;period=S.period;
   const center={x:width/2,y:height/2};
   const pointers=new Map();
   let pan=null,pinch=null,consumed=false,ignoreClick=false,safari=null,lastMouse=null;
   controller=new AbortController();
   const opts={signal:controller.signal,capture:true,passive:false};
   const on=(t,n,f)=>t.addEventListener(n,f,opts);
   const canNavigate=()=>!editing&&!opts.signal.aborted&&!layout?.active()&&svg.isConnected!==false;
   function paint(){
    const w=width/S.planZoom,h=height/S.planZoom;
    svg.setAttribute('viewBox',[center.x+offset.x-w/2,center.y+offset.y-h/2,w,h].join(' '));
    svg.classList.toggle('sf127-moving',consumed);
   }
   function metrics(){
    const r=svg.getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2,unit:Math.min(r.width/width,r.height/height)};
   }
   function toWorld(p){
    const m=metrics(),scale=m.unit*S.planZoom;
    if(!scale)return center;
    return {x:center.x+offset.x+(p.x-m.x)/scale,y:center.y+offset.y+(p.y-m.y)/scale};
   }
   function toScreen(p){
    const m=metrics(),scale=m.unit*S.planZoom;
    return {x:m.x+(p.x-center.x-offset.x)*scale,y:m.y+(p.y-center.y-offset.y)*scale};
   }
   // Keep the content under the fingers invariant, including a moving pinch midpoint.
   function place(world,screen,zoom){
    const m=metrics();
    if(!canNavigate()||!m.unit||!Number.isFinite(zoom))return;
    S.planZoom=clamp(zoom,.6,4);
    const scale=m.unit*S.planZoom;
    const axis=(key,size)=>{
     const limit=size*(.5+.25/S.planZoom);
     return clamp(world[key]-center[key]-(screen[key]-m[key])/scale,-limit,limit);
    };
    offset={x:axis('x',width),y:axis('y',height)};paint();
   }
   function zoomHere(p,scale){
    const target=toWorld(p);
    place(target,p,scale);
    anchor=target;
   }
   function visible(p){
    const r=svg.getBoundingClientRect();
    return p&&p.x>=r.left&&p.x<=r.right&&p.y>=r.top&&p.y<=r.bottom;
   }
   const names={'plan-zoom-in':'Agrandir autour du point touché','plan-zoom-out':'Dézoomer','plan-center':'Recentrer et afficher tout le plan'};
   for(const b of node.querySelectorAll('.sf93-zoom button, [data-service-action="expand-plan"]')){
    const name=names[b.dataset.serviceAction];
    if(name){b.title=name;b.setAttribute('aria-label',name)}
    if(editing){b.disabled=true;b.title='Verrouillez les tables pour modifier la vue'}
   }
   if(editing){
    // Repaint the same view. Only the table handles can move until relocked.
    paint();
    for(const type of ['wheel','gesturestart','gesturechange','gestureend'])on(svg,type,take);
    on(svg,'pointerdown',e=>{
     if(e.isPrimary===false){layout.cancelDrag();take(e)}
    });
    on(svg,'touchmove',e=>{if(e.touches.length>1){layout.cancelDrag();take(e)}});
    return;
   }
   command=a=>{
    if(!canNavigate()||pointers.size)return;
    const selected=svg.querySelector('[data-service-table].selected .sf93-table-top')?.getBoundingClientRect();
    const p=anchor&&toScreen(anchor),q=selected&&{x:selected.left+selected.width/2,y:selected.top+selected.height/2};
    zoomHere(visible(p)?p:visible(q)?q:metrics(),S.planZoom*(a==='plan-zoom-in'?1.2:1/1.2));
   };
   function take(e){
    if(e.cancelable)e.preventDefault();
    e.stopPropagation();
   }
   function capture(pointer){
    try{svg.setPointerCapture(pointer)}catch{}
   }
   function startPinch(){
    const [a,b]=pointers.values();
    pan=null;consumed=true;ignoreClick=true;
    layout?.cancelDrag();cancelBooking();
    pointers.forEach((v,key)=>capture(key));
    pinch={zoom:S.planZoom,dist:Math.max(1,distance(a,b)),world:toWorld(mid(a,b))};
   }
   on(svg,'pointerdown',e=>{
    if(!canNavigate()||e.button!==0)return;
    const p=point(e);
    pointers.set(e.pointerId,p);
    if(pointers.size>1){
     startPinch();take(e);return;
    }
    ignoreClick=false;consumed=false;anchor=toWorld(p);
    // Keep the existing table drag and the long press on a guest's name.
    const table=e.target.closest?.('[data-service-table]');
    if(e.target.closest?.('[data-booking-grip]'))return;
    pan={p,world:anchor};
    if(!table)capture(e.pointerId);
   });
   on(window,'pointermove',e=>{
    if(!canNavigate())return;
    if(!pointers.has(e.pointerId)){
     if(e.pointerType==='mouse'&&svg.contains(e.target))lastMouse=point(e);
     return;
    }
    const p=point(e);
    pointers.set(e.pointerId,p);
    if(pinch){
     const [a,b]=pointers.values();
     place(pinch.world,mid(a,b),pinch.zoom*distance(a,b)/pinch.dist);
     anchor=pinch.world;take(e);return;
    }
    if(!pan||(!consumed&&distance(p,pan.p)<5))return;
    if(!consumed){consumed=true;ignoreClick=true;capture(e.pointerId)}
    place(pan.world,p,S.planZoom);
    anchor=null;take(e);
   });
   function finish(e){
    if(!pointers.delete(e.pointerId))return;
    if(consumed)take(e);
    pinch=null;pan=null;
    if(pointers.size>=2){startPinch();return}
    if(pointers.size&&consumed){
     const p=pointers.values().next().value;
     pan={p,world:toWorld(p)};
    }
    if(!pointers.size){consumed=false;svg.classList.remove('sf127-moving')}
   }
   on(window,'pointerup',finish);
   on(window,'pointercancel',finish);
   on(window,'blur',()=>{
    if(pointers.size){layout?.cancelDrag();cancelBooking()}
    pointers.clear();pinch=pan=safari=null;consumed=false;svg.classList.remove('sf127-moving');
   });
   on(svg,'click',e=>{if(ignoreClick&&e.detail!==0)take(e)});
   on(svg,'touchmove',e=>{if((consumed||e.touches.length>1)&&e.cancelable)e.preventDefault()});
   on(svg,'wheel',e=>{
    if(pointers.size||safari||!e.deltaY)return;
    take(e);
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?200:1);
    zoomHere(point(e),S.planZoom*Math.exp(-clamp(delta*(e.ctrlKey ? .009 : .002),-.35,.35)));
   });
   // Safari trackpad pinch may deliver gesture events instead of a wheel event.
   on(svg,'gesturestart',e=>{
    take(e);if(pointers.size)return;
    const p=visible(point(e))?point(e):lastMouse||metrics();
    safari={p,zoom:S.planZoom,world:toWorld(p)};
   });
   on(svg,'gesturechange',e=>{
    take(e);if(!safari||pointers.size)return;
    place(safari.world,visible(point(e))?point(e):safari.p,safari.zoom*e.scale);
    anchor=safari.world;
   });
   on(svg,'gestureend',e=>{take(e);safari=null});
   paint();
  }
  return {bind,freeze:node=>bind(node,true),unbind,reset,zoom:a=>command?.(a)};
 }
 root.stopflowPlanCamera={connect};
})(window);
