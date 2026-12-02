const crypto=require('node:crypto');const limiter=require('./_rate-limit');
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
 if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
 const match=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization||'');if(!match)return res.status(401).json({erreur:'Invitation invalide ou expirée.'});
 try{if(!await limiter(req,'ticket-invitation-minute',60,15))return res.status(429).json({erreur:'Trop de demandes.'})}catch{return res.status(503).json({erreur:'Service temporairement indisponible.'})}
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!base||!key)return res.status(503).json({erreur:'Service temporairement indisponible.'});
 try{
  const hash=crypto.createHash('sha256').update(match[1],'ascii').digest('hex');
  const r=await fetch(base+'/rest/v1/rpc/support_accepter_par_jeton',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({p_empreinte:hash}),signal:AbortSignal.timeout(8000)});
  if(!r.ok){if(r.status>=500)throw Error();return res.status(401).json({erreur:'Invitation invalide ou expirée.'})}
  if(await r.json()!==true)throw Error();return res.status(200).json({ok:true});
 }catch{return res.status(503).json({erreur:'Service temporairement indisponible.'})}
};
