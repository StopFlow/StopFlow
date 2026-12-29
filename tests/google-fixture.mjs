// Local fixtures only. No Supabase credentials, database connection or network access.
import { handle, callback } from "../supabase/functions/_shared/rc-google-session.mjs";
import { project, origin, redirect, scope } from "../supabase/functions/_shared/rc-google.mjs";
const actor = "12345678-0000-4000-8000-0123456789ab";
const session = "12345678-0000-4000-8000-0123456789ac";
export const place = {name:"locations/33", title:"Taverne-Restaurant L’Union", storefrontAddress:{
  postalCode:"1400",locality:"Nivelles",regionCode:"BE",addressLines:["Grand-Place"]}};
export function review(n, comment, state, answer) {
  const updateTime="2026-12-"+(28-n)+"T09:12:00Z";
  return {reviewId:"fixture-"+n, starRating:["FIVE","THREE","FOUR","FOUR","FIVE"][n], comment,
    createTime:updateTime,updateTime, reviewer:{displayName:"excluded"},
    ...(state?{reviewReply:{comment:answer,updateTime,reviewReplyState:state}}:{})};
}
export function fixture() {
  const f = {
    live:true, row:null, grant:null, calls:[], actor, session, claims:{sub:actor,session_id:session,role:"authenticated"},
    profile:{actor,admin:true,manager:true,rights:["access","connections","reviews","publish"]},
    accounts:{accounts:[{name:"accounts/22"}]}, locations:{locations:[structuredClone(place)]},
    token:{access_token:"fixture-only-token",token_type:"Bearer",scope,expires_in:3600,refresh_token:"fixture-refresh"},
    renewal:{access_token:"fixture-renewed",token_type:"Bearer",expires_in:3600},
    reviews:{totalReviewCount:12,nextPageToken:"do-not-follow",reviews:[
      review(0,"La tarte al djote, quel régal ! On l’a partagée en entrée.","APPROVED","Merci et au plaisir de vous revoir à L’Union !"),
      review(1,"Très bon lunch, mais 40 minutes d’attente."),
      review(2,"Un bel accueil pour notre groupe.","PENDING","Merci pour votre visite !"),
      review(3), review(4,"Les croquettes maison étaient délicieuses.","APPROVED","Merci !"),
    ]},
  };
  const db={
    active: async who=>f.live && who.actor===f.actor&&who.session===f.session,
    link:async who=>await db.active(who)&&f.grant?.actor===who.actor?structuredClone(f.grant):null,
    promote:async (row,sealed)=>{
      if(!await db.active(row)||f.row?.stage!=="confirm"||row.attempt!==f.row.attempt||f.grant)return false;
      f.grant={actor:row.actor,attempt:row.attempt,sealed};f.row=null;return true;
    },
    disconnect:async(who,attempt,expected)=>{
      if(!await db.active(who)||who.actor!==f.grant?.actor||f.grant.attempt!==attempt||(expected&&f.grant.sealed!==expected))return false;
      f.grant=null;return true;
    },
    rotate:async(who,attempt,transform)=>{
      const row=await db.link(who);
      if(!row||row.attempt!==attempt)return false;
      const sealed=await transform(row);
      if(!await db.active(who)||f.grant?.sealed!==row.sealed)return false;
      f.grant.sealed=sealed;return true;
    },
    create:async (who,attempt,challenge,sealed,until)=>{
      f.row={...who,attempt,challenge,sealed,until,stage:"waiting"};return true;
    },
    pending:async hash=>f.live&&f.row?.stage==="waiting"&&f.row?.challenge===hash?structuredClone(f.row):null,
    load:async who=>await db.active(who)&&who.session===f.row?.session&&who.actor===f.row.actor?structuredClone(f.row):null,
    replace:async (r,stage,sealed,until=r.until)=>{
      if(!f.live||f.row?.attempt!==r.attempt||f.row?.stage!==r.stage||f.row.until<=Date.now())return false;
      Object.assign(f.row,{stage,sealed,until});return true;
    },
    remove:async r=>{if(f.row?.attempt===r.attempt)f.row=null},
  };
  f.d={project,enabled:true,client:"1023816634048-fake.apps.googleusercontent.com",
    secret:"not-a-real-credential",apiKey:"mock",db:()=>db,fetcher:async (href,init)=>{
      const url=new URL(href);
      if(href===project+"/rest/v1/rpc/pilot_relation")return Response.json(f.profile);
      f.calls.push({url,init});
      if(href==="https://oauth2.googleapis.com/token"){
        if(init.body.get("grant_type")!=="refresh_token")return Response.json(f.token);
        if(f.onRenew)await f.onRenew();
        return Response.json(f.renewal,{status:f.renewStatus||200});
      }
      if(url.pathname==="/v1/accounts")return Response.json(f.accounts);
      if(url.pathname==="/v1/accounts/22/locations")return Response.json(f.locations);
      if(url.pathname==="/v4/accounts/22/locations/33/reviews"){
        if(f.beforeReturn)f.beforeReturn();
        if(f.http)return Response.json({message:"private error"},{status:f.http});
        return Response.json(typeof f.reviews==="function"?f.reviews(url):f.reviews);
      }
      throw Error("Unexpected request");
    }};
  f.send=async (body,headers={})=>handle(new Request(origin,{method:"POST",
    headers:{"content-type":"application/json",origin,authorization:"Bearer a."+Buffer.from(JSON.stringify(f.claims)).toString("base64url")+".b",...headers},
    body:JSON.stringify(body)}),f.d);
  f.act=async (action,attempt=f.row?.attempt??f.grant?.attempt)=> (await f.send({action,...(["start","status","link"].includes(action)?{}:{attempt})})).json();
  f.start=async (action="start")=>{
    const data=await f.act(action);
    f.q=new URL(data.url).searchParams;
    f.link=redirect+"?state="+f.q.get("state")+"&code=fixture-code";
    return data;
  };
  f.back=async (url=f.link)=>callback(new Request(url),f.d);
  f.finish=async action=>{await f.start(action);await f.back();return f.act("finish")};
  f.connect=async action=>{await f.finish(action);return f.act("confirm")};
  return f;
}

// A real-size catalogue, including older reviews edited more recently than new ones.
export function catalogue(size=805) {
  const rows=Array.from({length:size},(_,i)=>{
    const updateTime=new Date(Date.UTC(2026,11,26-i,9)).toISOString();
    const comment=i%5?"Très bon accueil à la brasserie · avis "+i:undefined;
    const state=["APPROVED",null,null,"PENDING","REJECTED","APPROVED"][i%6];
    return {reviewId:"artificial-id-"+i,starRating:["FIVE","FOUR","THREE","TWO","ONE"][Math.floor(i/2)%5],
      reviewer:{displayName:"excluded"},comment,updateTime,createTime:i?updateTime:"2020-06-12T06:48:00Z",
      ...(state?{reviewReply:{comment:"Merci pour votre fidélité, à bientôt ! · réponse "+i,updateTime,reviewReplyState:state}}:{})};
  });
  return url=>{
    const token=url.searchParams.get("pageToken"), start=token?parseInt(token.split("/")[1],10):0;
    return {reviews:rows.slice(start,start+50),totalReviewCount:size,averageRating:4.1,
      ...(start+50<size?{nextPageToken:"only+google/"+(start+50)+"?="}:{})};
  };
}
