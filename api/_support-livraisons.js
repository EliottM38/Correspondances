// Travailleur à déclencher par un ordonnanceur autorisé. Aucun contenu n'est écrit dans les journaux.
const crypto=require('node:crypto');
const {livrer}=require('./_discord-ticket-livraison');
const {verifier}=require('./_discord-canal-prive');
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
  if(!autorise(req.headers.authorization,process.env.SUPPORT_CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,bot=process.env.DISCORD_BOT_TOKEN,guild=process.env.DISCORD_GUILD_ID||'1550504027966668952',app=process.env.DISCORD_CLIENT_ID,roles=(process.env.DISCORD_SUPPORT_ROLE_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(!base||!key||!bot||!app||!roles.length)return res.status(503).json({erreur:'Service indisponible.'});
  const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  const rpc=(nom,body)=>fetch(base+'/rest/v1/rpc/'+nom,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  try{
    const r=await rpc('support_prendre_livraisons',{p_limite:10});if(!r.ok)throw Error();
    const jobs=await r.json();if(!Array.isArray(jobs))throw Error();
    let traites=0;
    for(const job of jobs){
      let resultat;
      try{const ok=await verifier({base,key,botToken:bot,guild,canal:job.canal,bot:app,roles});let piece;
       if(ok&&job.corps==='📷 Image jointe'&&process.env.SUPPORT_IMAGES_READY==='true'){const image=await rpc('support_piece_lire_par_message',{p_message_id:job.message_id});if(!image.ok)throw Error();piece=await image.json();if(!piece)throw Error();}
       resultat=ok?await livrer({messageId:job.message_id,corps:job.corps,canal:job.canal,botToken:bot,origine:job.origine,piece}):{etat:'erreur'};}catch{resultat={etat:'limite',retryAfter:60}}
      const etat=resultat.etat==='envoye'?'envoye':resultat.etat==='limite'?'attente':resultat.etat==='incertain'?'incertain':'echec';
      const ack=await rpc('support_resultat_livraison',{p_id:job.livraison_id,p_verrou:job.verrou_id,p_etat:etat,p_discord_id:resultat.discordId||null,p_delai:Math.ceil(resultat.retryAfter||60)});
      if(!ack.ok||await ack.json()!==true)throw Error();
      traites++;
    }
    return res.status(200).json({traites});
  }catch{return res.status(503).json({erreur:'Traitement interrompu ; les opérations seront vérifiées.'});}
};
