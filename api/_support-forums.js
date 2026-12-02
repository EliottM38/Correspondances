const crypto=require('node:crypto');const {publier}=require('./_discord-bug-public');
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
 if(!autorise(req.headers.authorization,process.env.SUPPORT_CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,token=process.env.DISCORD_BOT_TOKEN,guild=process.env.DISCORD_GUILD_ID||'1550504027966668952',forum='1550580366505414816';
 if(!base||!key||!token)return res.status(503).json({erreur:'Service indisponible.'});
 const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 const rpc=(nom,body)=>fetch(base+'/rest/v1/rpc/'+nom,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 try{
  const r=await rpc('support_prendre_forums',{p_limite:5});if(!r.ok)throw Error();const jobs=await r.json();if(!Array.isArray(jobs))throw Error();let traites=0;
  for(const job of jobs){let resultat;try{resultat=await publier({guild,forum,token,ticket:job.ticket_id})}catch{resultat={etat:'echec'}}
   const ack=await rpc('support_resultat_forum',{p_ticket:job.ticket_id,p_verrou:job.verrou_id,p_etat:resultat.etat,p_sujet:resultat.sujet||null,p_delai:resultat.delai||60});if(!ack.ok||await ack.json()!==true)throw Error();traites++;
  }
  return res.status(200).json({traites});
 }catch{return res.status(503).json({erreur:'Traitement interrompu ; les opérations seront vérifiées.'});}
};
