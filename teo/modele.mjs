// Journées civiles en Europe/Bruxelles, y compris les changements d’heure.
const format=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function localTime(v=new Date()){
 const [date,time]=format.format(new Date(v)).split(' ')
 return {date,time}
}
const defaults=()=>({
  mode:'auto', active:true, from1:'10:45',to1:'11:45',from2:'15:00',to2:'16:00',
  days:[1,2,3,4,5,6,0], closed:['2026-12-24','2026-12-31'], delay:20, limit:20, lookup:true,
  welcome:'Bonjour et bienvenue à L’Union, à Nivelles. Je suis Téo, l’assistant vocal du restaurant. Que puis-je faire pour vous ?',
  missed:'Notre équipe n’a pas pu décrocher. Vous pouvez continuer avec moi ou rappeler pour parler à un collègue.',
  special:'Le restaurant est fermé aujourd’hui. Je peux vous aider à réserver pour une prochaine visite.',
  large:'Pour votre groupe, je vous invite à envoyer votre demande par e-mail au restaurant ou à rappeler pendant les permanences de l’équipe.',
  rate:0.14, extra:null, orange:null, currency:0.92,
})
const motives={table:'Réservation',info:'Renseignement',group:'Groupe',change:'Modification',other:'À préciser'}
const outcomes={booked:'Confirmée',cancelled:'Annulée',reported:'À vérifier',ended:'Terminé',active:'En cours',answered:'Renseigné',todo:'À traiter',closed:'Autre date proposée',done:'Traité',team:'Pris par l’équipe',no:'Sans suite'}
const colors={table:'#2564e9',info:'#19b99c',group:'#ffab42',change:'#9266e6',other:'#9baac0'}
const add=(d,delta)=>{let t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+delta);return t.toISOString().slice(0,10)}
const weekday=d=>new Date(d+'T12:00:00Z').getUTCDay()
const fr=(d,fmt={day:'numeric',month:'long'})=>new Date(d+'T12:00:00Z').toLocaleDateString('fr-FR',{...fmt,timeZone:'UTC'})
const clock=t=>t.replace(':',' h ')
const duration=seconds=>seconds==null?'—':String(Math.floor(Math.round(seconds)/60)).padStart(2,'0')+':'+String(Math.round(seconds)%60).padStart(2,'0')
function route(s,date,time,missed=false) {
  const holiday=s.closed.includes(date), onDuty=s.days.includes(weekday(date))
  const shift=onDuty&&((time>=s.from1&&time<s.to1)||(time>=s.from2&&time<s.to2))
  if(!s.active)return holiday?'offClosed':'off'
  if(holiday)return 'holiday'
  if(s.mode==='teo')return 'direct'
  if(shift)return missed?'fallback':'team'
  return 'direct'
}
const slots=s=>clock(s.from1)+' à '+clock(s.to1)+' et de '+clock(s.from2)+' à '+clock(s.to2)
function nextSlot(s,date,t) {
  for(let i=0;i<380;i++) {
    const d=add(date,i)
    if(s.closed.includes(d)||!s.days.includes(weekday(d)))continue
    for(const [a,b] of [[s.from1,s.to1],[s.from2,s.to2]])if(i||b>t)return {date:d,start:a,end:b}
  }
}
function nextOpen(s,d) {
  let proposed=add(d,1)
  while(s.closed.includes(proposed))proposed=add(proposed,1)
  return proposed
}
function simulate(s,test) {
  let {date,time,missed,party,when,known,arrival}=test
  const path=route(s,date,time,missed)
  const team=path==='team'||path==='off'
  const msg=[],say=(who,line)=>msg.push([who,line])
  if(path==='offClosed')return {path,msg:[['Accueil','Téo est désactivé et l’équipe est absente ce jour-là. Personne ne peut décrocher dans cette simulation.']]}
  if(team)return {path,msg:[['Équipe',path==='team'?'L’appel arrive en salle. Un collègue décroche, Téo reste en retrait.':'Téo est désactivé. L’appel reste sur la ligne de la salle, sans relais automatique.']]}
  say('Téo',s.welcome)
  if(path==='holiday')say('Téo',s.special)
  if(path==='fallback')say('Téo',s.missed+' Les horaires habituels sont de '+slots(s)+', hors fermetures.')
  say('Client',`Une table pour ${party} ${party===1?'personne':'personnes'} le ${fr(when)} à ${clock(arrival)}, s’il vous plaît.`)
  const closed=s.closed.includes(when), large=party>s.limit
  if(closed)say('Téo',`Nous sommes fermés le ${fr(when)}. Est-ce que le ${fr(nextOpen(s,when))} pourrait vous convenir ? Je vérifierai les disponibilités avec vous.`)
  if(large)say('Téo',s.large+' Nos permanences habituelles sont de '+slots(s)+', les jours ouverts.')
  if(!large&&!closed){
    if(known==='masked'){
      say('Téo','À quel numéro pouvons-nous vous joindre ?')
      say('Client','Je vous donne mon numéro de contact.')
    }
    const someone=known==='other',name=someone?'Louise':'Arthur'
    if((known==='known'||someone)&&s.lookup){
      say('Téo','Je retrouve le nom Arthur. Je réserve à ce nom ?')
      if(someone){
        say('Client','Non, c’est pour une amie.')
        say('Téo','Bien sûr. À quel nom dois-je réserver ?')
        say('Client','Louise, merci.')
      }else say('Client','Oui, merci.')
    }else{
      say('Téo','À quel nom puis-je mettre la réservation ?')
      say('Client',name+', merci.')
    }
    say('Téo',`J’ai une table pour ${party} le ${fr(when)} à ${clock(arrival)}. Je confirme au nom ${someone?'de Louise':'d’Arthur'} ?`)
    say('Client',test.ok?'Oui, je confirme.':'Non merci, je vais réfléchir.')
    say('Téo',test.ok?'Merci, la réservation est confirmée. À bientôt à L’Union !':'Très bien, je ne réserve rien. À bientôt !')
  }
  return {path,msg,status:large?'todo':closed?'closed':test.ok?'booked':'no',kind:large?'group':'table'}
}

function records(calls,day,period) {
 const start=add(day,1-period)
 return calls.filter(r=>r.date>=start&&r.date<=day).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
}
function summary(rows) {
 const durations=rows.filter(c=>Number.isFinite(c.secs)), priced=rows.filter(c=>Number.isFinite(c.usd))
 const rawTalk=durations.reduce((n,c)=>n+c.secs,0),cost=priced.reduce((n,c)=>n+c.usd,0)
 const booked=rows.filter(c=>c.booked)
 return {n:rows.length,pending:rows.filter(c=>c.status==='todo').length,talk:Math.round(rawTalk),reported:rows.filter(c=>c.original==='reported').length,
  timed:durations.length,avg:durations.length?Math.round(rawTalk/durations.length):null,
  priced:priced.length,cost:priced.length?cost:null,mean:priced.length?cost/priced.length:null,
  booked:booked.length,guests:booked.every(x=>Number.isInteger(x.party))?booked.reduce((n,x)=>n+x.party,0):null}
}
function matchesOutcome(c,filter){
 if(!filter)return true
 if(filter==='booked')return c.booked
 if(filter==='cancelled'||filter==='reported')return c.original===filter
 return c.status===filter
}
// Never keep phone numbers and transcripts from a detail view in the list.
function listEntry({phone,lines,...entry}){return entry}
function normalize(row){
 const {date,time}=localTime(row.at)
 return {...row,date,time,name:row.name||(row.source!=='line'?'Essai en ligne':row.caller?'Appelant '+row.caller.slice(-4):'Numéro masqué')}
}
export {matchesOutcome,listEntry,defaults,add,weekday,fr,clock,duration,route,slots,nextSlot,nextOpen,simulate,motives,outcomes,colors,records,summary,normalize,localTime}
