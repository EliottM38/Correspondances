// L'envoi n'est activé qu'après configuration d'un domaine vérifié et des secrets.
const crypto=require('node:crypto');const {preparerEmail}=require('./_ticket-email');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
 if(!autorise(req.headers.authorization,process.env.SUPPORT_CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
 if(process.env.SUPPORT_EMAIL_READY!=='true')return res.status(200).json({actif:false});
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,api=process.env.RESEND_API_KEY,
  secret=process.env.SUPPORT_EMAIL_LINK_SECRET,expediteur=process.env.SUPPORT_EMAIL_FROM,origine=process.env.SUPPORT_SITE_ORIGIN||'https://correspondances.vercel.app';
 if(!base||!key||!api||!secret||secret.length<32||!expediteur)return res.status(503).json({erreur:'Service indisponible.'});
 const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 const rpc=(nom,body)=>fetch(base+'/rest/v1/rpc/'+nom,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 try{
  const r=await rpc('support_email_prendre',{p_limite:3});if(!r.ok)throw Error();const jobs=await r.json();if(!Array.isArray(jobs))throw Error();
  for(const job of jobs){
   let etat='echec',fournisseur=null,delai=60;
   try{
    if(!UUID.test(job.id||'')||!UUID.test(job.verrou||''))throw Error();
    const lien=crypto.createHmac('sha256',secret).update('correspondances-support-email\0'+job.id,'utf8').digest('base64url');
    const empreinte=crypto.createHash('sha256').update(lien,'ascii').digest('hex');
    const payload=preparerEmail({adresse:job.email,expediteur,origine,secret:lien,type:job.type});
    let pret=false;
    try{const saved=await rpc('support_email_jeton',{p_id:job.id,p_verrou:job.verrou,p_empreinte:empreinte});if(saved.ok)pret=await saved.json()===true;else etat=saved.status>=500?'attente':'echec'}catch{etat='attente'}
    if(pret)try{
     const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+api,'Content-Type':'application/json','Idempotency-Key':'correspondances-ticket/'+job.id},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
     if(sent.status===429){etat='attente';delai=60}
     else if(sent.status>=500)etat='incertain';else if(sent.ok){try{const d=await sent.json();if(typeof d.id==='string'&&d.id.length<=200){etat='envoye';fournisseur=d.id}else etat='incertain'}catch{etat='incertain'}}
    }catch{etat='incertain'}
   }catch{etat='echec'}
   const ack=await rpc('support_email_resultat',{p_id:job.id,p_verrou:job.verrou,p_etat:etat,p_fournisseur:fournisseur,p_delai:delai});if(!ack.ok||await ack.json()!==true)throw Error();
  }
  return res.status(200).json({actif:true,traites:jobs.length});
 }catch{return res.status(503).json({erreur:'Envoi temporairement indisponible ; les demandes restent conservées.'});}
};
