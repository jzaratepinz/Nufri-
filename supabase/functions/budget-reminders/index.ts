import webPush from "npm:web-push@3.6.7";
import { timingSafeEqual } from "node:crypto";

const origin="https://jzaratepinz.github.io";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{
  "Cache-Control":"no-store","Access-Control-Allow-Origin":origin,"Vary":"Origin"
}});
const env=(name:string)=>Deno.env.get(name)||"";
const secureEqual=(a:string,b:string)=>{
  const enc=new TextEncoder(),x=enc.encode(a),y=enc.encode(b);
  return x.length===y.length&&timingSafeEqual(x,y);
};
const clock=(now=new Date())=>{
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(now).map(x=>[x.type,x.value]));
  return {day:parts.year+"-"+parts.month+"-"+parts.day,hour:Number(parts.hour)};
};
function isApple(endpoint:string) {
  try {
    const u=new URL(endpoint);
    return u.origin==="https://web.push.apple.com"&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/[A-Za-z0-9_/%.-]+$/.test(u.pathname);
  } catch { return false; }
}

Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type"}});
  const publicKey=env("NUFRI_VAPID_PUBLIC"),privateKey=env("NUFRI_VAPID_PRIVATE"),subject=env("NUFRI_VAPID_SUBJECT"),secret=env("NUFRI_BUDGET_CRON");
  const configured=!!(subject&&privateKey&&secret.length>=32&&/^B[A-Za-z0-9_-]{86}$/.test(publicKey));
  if(req.method==="GET")return configured?json({publicKey}):json({error:"not-configured"},503);
  if(req.method!=="POST")return json({error:"method"},405);
  if(secret.length<32||!secureEqual(req.headers.get("x-nufri-cron")||"",secret))return json({error:"unauthorized"},401);
  if(!configured)return json({error:"not-configured"},503);
  const {day,hour}=clock();
  if(hour!==8)return json({skipped:"outside-bogota-window"});
  const base=env("SUPABASE_URL"),token=env("SUPABASE_SERVICE_ROLE_KEY");
  if(!base||!token)return json({error:"config"},503);
  async function request(path:string,method:string,body?:unknown) {
    const r=await fetch(base+"/rest/v1/"+path,{method,redirect:"error",signal:AbortSignal.timeout(8000),
      headers:{apikey:token,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
    if(!r.ok)throw Error("db");
    return r;
  }
  const counts={submitted:0,expired:0,failed:0};
  try {
    let after:string|null=null;
    do {
      const rows:{user_id:string,subscription:Parameters<typeof webPush.sendNotification>[0]}[]=await (await request("rpc/nufri_budget_targets","POST",{p_date:day,p_after:after})).json();
      for(const {user_id,subscription} of rows){
        if(!isApple(subscription.endpoint))continue;
        const claim=await (await request("rpc/nufri_budget_claim","POST",{p_user:user_id,p_date:day,p_endpoint:subscription.endpoint})).json();
        if(claim!==true)continue;
        let outcome:"submitted"|"expired"|"failed"="submitted";
        try {
          await webPush.sendNotification(subscription,JSON.stringify({kind:"nufri-budget"}),{
            vapidDetails:{subject,publicKey,privateKey},TTL:3600,timeout:6500,topic:"nufri-"+day
          });
        } catch(e) {
          const code=(e as {statusCode?:number})?.statusCode;
          outcome=code===404||code===410?"expired":"failed";
        }
        counts[outcome]++;
        await request("nufri_budget_push_runs?user_id=eq."+user_id+"&run_date=eq."+day,"PATCH",{outcome});
        if(outcome==="expired")await request("nufri_budget_push?user_id=eq."+user_id+"&subscription->>endpoint=eq."+encodeURIComponent(subscription.endpoint),"DELETE");
      }
      after=rows.length===100?rows[99].user_id:null;
    }while(after);
    return json(counts);
  }catch{return json({error:"dispatch-incomplete",...counts},503);}
});
