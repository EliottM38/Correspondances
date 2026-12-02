// Liste limitée aux fiches approuvées pour publication ; aucune conversation privée.
const limiter=require('./_rate-limit');
module.exports=async function(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).json({erreur:'Méthode non autorisée.'});
  try { if(!await limiter(req,'bugs-publics-minute',60,60))return res.status(429).json({erreur:'Trop de demandes.'}); }
  catch { return res.status(503).json({erreur:'Service temporairement indisponible.'}); }
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!base||!key)return res.status(503).json({erreur:'Service temporairement indisponible.'});
  try{
    const r=await fetch(base+'/rest/v1/support_bugs?select=id,titre_public,statut,cree_a&est_public=eq.true&order=cree_a.desc&limit=100',{headers:{apikey:key,Authorization:'Bearer '+key}});
    if(!r.ok)throw Error();
    const bugs=await r.json();
    if(!Array.isArray(bugs))throw Error();
    return res.status(200).json({bugs:bugs.map(({id,titre_public,statut,cree_a})=>({id,titre:titre_public,statut,cree_a}))});
  }catch{return res.status(503).json({erreur:'Service temporairement indisponible.'})}
};
