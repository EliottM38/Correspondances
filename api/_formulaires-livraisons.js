const crypto=require('node:crypto');const {destination}=require('./_discord-formulaires-prive');
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
 if(!autorise(req.headers.authorization,process.env.SUPPORT_CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
 if(process.env.FORM_DISCORD_QUEUE_READY!=='true')return res.status(200).json({actif:false});
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!base||!key)return res.status(503).json({erreur:'Service indisponible.'});
 const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 const rpc=(nom,body)=>fetch(base+'/rest/v1/rpc/'+nom,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 try{
  // Ne pas réserver tant que les autorisations du salon ne sont pas conformes.
  await destination();
  const r=await rpc('formulaire_prendre',{p_limite:3});if(!r.ok)throw Error();const jobs=await r.json();if(!Array.isArray(jobs))throw Error();
  for(const job of jobs){
   let etat='attente',delai=60,url;
   try{url=await destination()}catch{url=null}
   if(url){
    try{
     const sent=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:job.contenu,allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(8000)});
     if(sent.status===429){etat='attente';try{delai=Math.ceil(Number((await sent.json()).retry_after)||60)}catch{}}
     else if(sent.status>=500)etat='incertain';else if(sent.ok)etat='envoye';else etat='echec';
    }catch{etat='incertain'}
   }
   const ack=await rpc('formulaire_resultat',{p_id:job.id,p_verrou:job.verrou,p_etat:etat,p_delai:delai});if(!ack.ok||await ack.json()!==true)throw Error();
  }
  return res.status(200).json({actif:true,traites:jobs.length});
 }catch{return res.status(503).json({erreur:'Livraison indisponible ; réponses conservées.'});}
};
