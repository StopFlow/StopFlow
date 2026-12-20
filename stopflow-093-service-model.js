/* Pure Service helpers. Coordinates/identifiers are never reconstructed from labels. */
(function(root){'use strict';
 const phone=value=>{if(typeof value!=='string'||!/^[+0-9 ()/.-]+$/.test(value))return '';let n=value.replace(/\D/g,'');if(n.startsWith('00'))n=n.slice(2);else if(n.startsWith('0'))n='32'+n.slice(1);return /^[1-9]\d{7,14}$/.test(n)?'+'+n:''};
 const local=(value)=>{if(!value)return ''; const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(x=>[x.type,x.value]));const f=(String(value).match(/:\d\d(\.\d+)(?:Z|[+-]\d\d:\d\d)$/)?.[1]||'').replace(/0+$/,'').replace(/\.$/,'');return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`+(p.second!=='00'||f?`:${p.second}${f}`:'')};
 const end=(start,minutes)=>{const t=Date.parse(start+'Z'),n=Number(minutes);return Number.isFinite(t)&&Number.isFinite(n)&&n>0?new Date(t+n*60000).toISOString().replace(/:00\.000Z$/,'').replace(/Z$/,''):''};
 // Unknown departure stays unknown. Occupancy is date/service until explicit departure.
 // Existing timestamps (including seconds) are immutable unless time is edited.
 const slot=d=>{const start=d.date&&d.arrival?d.date+'T'+d.arrival:'',unchanged=Boolean(d.originalStart)&&d.originalStart===start&&!d.timeChanged;let finish='';if(d.departure){finish=d.date+'T'+d.departure;if(d.departure<d.arrival)finish=shiftDay(d.date,1)+'T'+d.departure;if(d.departure===d.arrival)finish='';}else finish=null;return {start:unchanged?d.originalStart:start,end:unchanged?d.originalEnd:finish}};
 // Service-only magnification about the saved centre; editor data never changes.
 function serviceElements(elements){return elements.map(e=>{if(e.kind!=='table'||e.x==null)return {...e};const width=Math.max(82,Number(e.width)),height=Math.max(80,Number(e.height));return {...e,x:Number(e.x)+(Number(e.width)-width)/2,y:Number(e.y)+(Number(e.height)-height)/2,width,height};});}
 function zones(data){let offset=0;return (data.rooms||[]).filter(r=>r.active).map(room=>{const layout=(data.layouts||[]).find(l=>l.room_id===room.id&&l.status==='active');const zone={room,layout,offset,width:Number(layout?.width)||1000,height:Number(layout?.height)||700,tables:(data.tables||[]).filter(t=>t.room_id===room.id&&t.active),elements:(data.elements||[]).filter(e=>e.layout_id===layout?.id)};offset+=zone.height+60;return zone})}
 const ids=b=>b.member_table_ids||(b.table_id?[b.table_id]:[]);
 const sameRoom=(tables,list)=>list.length>=2&&new Set(list).size===list.length&&list.every(id=>tables.some(t=>t.id===id&&t.active))&&new Set(list.map(id=>tables.find(t=>t.id===id)?.room_id)).size===1;
 function frame(elements){const boxes=elements.filter(e=>e.x!=null&&e.y!=null&&['x','y','width','height','rotation'].every(k=>Number.isFinite(Number(e[k])))).map(e=>{const w=Number(e.width),h=Number(e.height),a=Number(e.rotation)*Math.PI/180,ex=(Math.abs(w*Math.cos(a))+Math.abs(h*Math.sin(a)))/2+14,ey=(Math.abs(w*Math.sin(a))+Math.abs(h*Math.cos(a)))/2+14,cx=Number(e.x)+w/2,cy=Number(e.y)+h/2;return {left:cx-ex,top:cy-ey,right:cx+ex,bottom:cy+ey}});if(!boxes.length)return {x:0,y:0,width:280,height:220};const x=Math.min(...boxes.map(b=>b.left))-28,y=Math.min(...boxes.map(b=>b.top))-28;return {x,y,width:Math.max(220,Math.max(...boxes.map(b=>b.right))+28-x),height:Math.max(180,Math.max(...boxes.map(b=>b.bottom))+28-y)}}
 function shiftDay(day,step){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+step);return d.toISOString().slice(0,10)}
 const occupies=b=>b.status==='confirmed'&&b.presence_state!=='departed';
 const occupied=(id,rows,day,clock)=>rows.some(b=>occupies(b)&&ids(b).includes(id)&&local(b.starts_at).slice(0,10)===day&&period(local(b.starts_at))===period(day+'T'+clock));
 const interval=b=>{const a=local(b.starts_at);if(!b.ends_at||b.departure_explicit===false)return a.slice(11,16)+' · départ non communiqué';const z=local(b.ends_at),days=Math.round((Date.parse(z.slice(0,10)+'T12:00Z')-Date.parse(a.slice(0,10)+'T12:00Z'))/86400000);return a.slice(11,16)+'–'+z.slice(11,16)+(days>0?' (+'+days+' j)':'')};
 const belgian=day=>/^\d{4}-\d\d-\d\d$/.test(day)?day.slice(8,10)+'/'+day.slice(5,7)+'/'+day.slice(0,4):'';
 const parseBelgian=value=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(value).trim());if(!m)return '';const day=m[3]+'-'+m[2]+'-'+m[1],stamp=Date.parse(day+'T12:00:00Z');return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===day?day:''};
 function tableSummary(members,data){const groups=new Map();for(const id of members){const t=data.tables.find(t=>t.id===id),room=t?.room_id||'',r=data.rooms.find(r=>r.id===room);if(!groups.has(room))groups.set(room,{name:r?.name||'Zone inconnue',labels:[]});groups.get(room).labels.push(t?.label||'Table archivée')}return [...groups.values()].map(g=>(g.labels.length>1?'Tables ':'Table ')+g.labels.slice().sort((a,b)=>a.localeCompare(b,'fr-BE',{numeric:true,sensitivity:'base'})).join(' + ')+' · '+g.name).join(' / ')}
 const fold=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr-BE').replace(/\s+/g,'');
 function searchMatches(b,query,data){return !query.trim()||fold(b.contact_name+' '+tableSummary(ids(b),data)+' '+ids(b).map(id=>'table '+(data.tables.find(t=>t.id===id)?.label||'')).join(' ')).includes(fold(query))}
 const byArrival=(a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||String(a.contact_name).localeCompare(String(b.contact_name),'fr')||String(a.id).localeCompare(String(b.id));
 const period=start=>start.slice(11,16)>='16:30'?'soir':'midi';
 const inService=(b,service)=>b.status==='confirmed'&&(service==='tous'||period(local(b.starts_at))===service);
 const closed=(closures,day,service)=>closures.filter(c=>c.active&&c.first_day<=day&&day<=c.last_day&&(service==='tous'||c.service==='tous'||c.service===service));
 const today=(instant=new Date())=>local(instant.toISOString()).slice(0,10);
 const serviceClosed=(closures,day,service)=>service==='tous'?['midi','soir'].every(p=>closed(closures,day,p).length>0):closed(closures,day,service).length>0;
 function movedSelection(ids,source,target){if(!target||target===source||!ids.includes(source))return null;return [...new Set(ids.map(id=>id===source?target:id))];}
 const invoiceState=b=>b?.invoice_payment===true?(b.restomax_client_ready===true?'ready':'pending'):'onsite';
 // Service only. Use actual assignments, including manual placements, never the list
 // of combinations configured in the floor editor. Share the same rows with the seats.
 function servicePlan(zone,rows,day,service){
  const assignments=new Map(zone.tables.map(t=>[t.id,[]])),links=[];
  const shapes=new Map(zone.tables.map(t=>[t.id,t.shape])),boxes=new Map();
  for(const e of zone.elements){
   if(e.kind!=='table'||!shapes.has(e.table_id)||e.x==null||e.y==null)continue;
   const w=Number(e.width)/2,h=Number(e.height)/2,x=Number(e.x)+w,y=Number(e.y)+h;
   const a=Number(e.rotation||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
   if(!(w>0&&h>0)||![w,h,x,y,c,s].every(Number.isFinite))continue;
   const dx=Math.abs(w*c)+Math.abs(h*s),dy=Math.abs(h*c)+Math.abs(w*s);
   boxes.set(e.table_id,{id:e.table_id,x,y,w,h,c,s,round:shapes.get(e.table_id)==='round',
    left:x-dx-8,right:x+dx+8,top:y-dy-8,bottom:y+dy+8});
  }
  let color=0;
  for(const b of rows.filter(occupies).sort(byArrival)){
   const start=local(b.starts_at);
   if(start.slice(0,10)!==day)continue;
   const members=[...new Set(ids(b))],tone=members.length>1?color++:null;
   if(service!=='tous'&&period(start)!==service)continue;
   for(const id of members)assignments.get(id)?.push(b);
   const points=members.map(id=>boxes.get(id)).filter(Boolean);
   if(points.length<2)continue;
   // A minimal spanning tree avoids a zigzag caused by the order of IDs in the API.
   points.sort((a,b)=>a.y-b.y||a.x-b.x);
   const remaining=new Set(points),nearest=new Map();
   let from=points[0];
   remaining.delete(from);
   while(remaining.size){
    let best;
    for(const to of remaining){
     const distance=Math.hypot(to.x-from.x,to.y-from.y);
     if(!nearest.has(to)||distance<nearest.get(to).distance)nearest.set(to,{from,to,distance});
     const candidate=nearest.get(to);
     if(!best||candidate.distance<best.distance)best=candidate;
    }
    const {from:source,to:destination}=best;
    if(best.distance>0){
     const obstacles=[...boxes.values()].filter(p=>p!==source&&p!==destination);
     const points=shortLoop(source,destination,obstacles)||ropeRoute(source,destination,obstacles);
     links.push({booking:b.id,from:source.id,to:destination.id,tone,points});
    }
    remaining.delete(destination);
    from=destination;
   }
  }
  return {assignments,links};
 }

 // Intersection with the tabletop in its own (possibly rotated) coordinate system.
 function anchor(t,p){
  const dx=p.x-t.x,dy=p.y-t.y,u=(dx*t.c+dy*t.s)/t.w,v=(dy*t.c-dx*t.s)/t.h;
  const scale=t.round?Math.hypot(u,v):Math.max(Math.abs(u),Math.abs(v));
  return {x:t.x+dx/(scale||1),y:t.y+dy/(scale||1)};
 }
 function crossesBox(a,b,box){
  let low=0,high=1;
  for(const [key,min,max] of [['x',box.left,box.right],['y',box.top,box.bottom]]){
   const delta=b[key]-a[key];
   if(!delta){if(a[key]<=min||a[key]>=max)return false;continue}
   const start=(min-a[key])/delta,end=(max-a[key])/delta;
   low=Math.max(low,Math.min(start,end));
   high=Math.min(high,Math.max(start,end));
   if(high-low<1e-8)return false;
  }
  return true;
 }
 // For very narrow gaps the chairs hide a straight segment. Loop the cord
 // around two neighbouring corners if there is a clear side aisle.
 function shortLoop(a,b,obstacles){
  if(a.s||b.s||a.round||b.round)return;
  const vertical=Math.abs(a.x-b.x)<Math.abs(a.y-b.y);
  const orient=(x,y)=>vertical?{x,y}:{x:y,y:x};
  const bounds=t=>vertical?[t.x,t.y,t.w,t.h]:[t.y,t.x,t.h,t.w];
  const [x,y,w,h]=bounds(a),[u,v,r,s]=bounds(b);
  if(Math.abs(x-u)>8||Math.abs(w-r)>8||Math.abs(v-y)-h-s>22)return;
  const sign=Math.sign(v-y);
  for(const side of [-1,1]){
   const left=x+side*w,right=u+side*r;
   const start=y+sign*(h-17),end=v-sign*(s-17);
   const outer=(side===1?Math.max(left,right):Math.min(left,right))+side*19;
   const path=[orient(left,start),orient(outer-side*5,start),orient(outer,start+sign*5),
    orient(outer,end-sign*5),orient(outer-side*5,end),orient(right,end)];
   if(path.slice(1).every((p,i)=>!obstacles.some(box=>crossesBox(path[i],p,box))))return path;
  }
 }
 // Most tables are neighbours. Only search visible corners when another table
 // would interrupt the cord. Keep the line behind the tables even on overlapping plans.
 function ropeRoute(a,b,obstacles){
  const free=(p,q)=>!obstacles.some(box=>crossesBox(p,q,box));
  const direct=[anchor(a,b),anchor(b,a)];
  if(free(a,b))return direct;
  const vertices=[a,b];
  for(const box of obstacles){
   for(const x of [box.left,box.right])for(const y of [box.top,box.bottom]){
    if(obstacles.every(o=>x<=o.left||x>=o.right||y<=o.top||y>=o.bottom))vertices.push({x,y});
   }
  }
  const open=new Set([a]),cost=new Map([[a,0]]),previous=new Map();
  const length=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y);
  while(open.size){
   let p,shortest=Infinity;
   for(const v of open){
    const score=cost.get(v)+length(v,b);
    if(score<shortest){p=v;shortest=score}
   }
   if(p===b){
    const route=[b];
    while(previous.has(p)){p=previous.get(p);route.unshift(p)}
    return [anchor(a,route[1]),...route.slice(1,-1),anchor(b,route.at(-2))];
   }
   open.delete(p);
   for(const q of vertices){
    const d=cost.get(p)+length(p,q);
    if(d<(cost.get(q)??Infinity)&&free(p,q)){
     cost.set(q,d);previous.set(q,p);open.add(q);
    }
   }
  }
  return direct;
 }
 const api={servicePlan,invoiceState,today,serviceClosed,movedSelection,belgian,parseBelgian,tableSummary,searchMatches,byArrival,phone,local,end,slot,zones,serviceElements,ids,sameRoom,frame,shiftDay,occupied,occupies,interval,period,inService,closed,arrivals:Array.from({length:30},(_,i)=>String(8+Math.floor(i/2)).padStart(2,'0')+':'+(i%2?'30':'00'))};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.stopflowServiceModel=api;
})(typeof window==='object'?window:globalThis);
