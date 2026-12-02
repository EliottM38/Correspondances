// Publication volontairement publique de suggestions soumises comme telles.
const crypto=require('node:crypto');
const ID=/^\d{17,20}$/, UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statuts={a_etudier:'À étudier',prevue:'Prévue',en_cours:'En cours',realisee:'Réalisée',refusee:'Non retenue'};
function message(j){
 if(!UUID.test(j.id||'')||typeof j.description!=='string'||j.description.length<10||j.description.length>1500||!statuts[j.statut]||!Number.isSafeInteger(Number(j.votes))||Number(j.votes)<0)throw Error('Suggestion invalide');
 return {content:j.description+'\n\n**Statut :** '+statuts[j.statut]+' · **Soutiens :** '+Number(j.votes),allowed_mentions:{parse:[]},components:[{type:1,components:[{type:2,style:1,label:'Soutenir / retirer mon soutien',custom_id:'suggestion_vote:'+j.id}]},{type:1,components:[{type:3,custom_id:'suggestion_statut:'+j.id,placeholder:'Modifier le statut (équipe)',min_values:1,max_values:1,options:Object.entries(statuts).map(([value,label])=>({label,value,default:value===j.statut}))}]}]};
}
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
 if(!autorise(req.headers.authorization,process.env.SUPPORT_CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
 if(process.env.SUPPORT_SUGGESTIONS_READY!=='true')return res.status(200).json({actif:false});
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,token=process.env.DISCORD_BOT_TOKEN,guild=process.env.DISCORD_GUILD_ID||'1550504027966668952',forum='1550534377061097562';
 if(!base||!key||!token||!ID.test(guild))return res.status(503).json({erreur:'Service indisponible.'});
 const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 const rpc=(nom,body)=>fetch(base+'/rest/v1/rpc/'+nom,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 const discord=(url,opt={})=>fetch('https://discord.com/api/v10'+url,{...opt,headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},signal:AbortSignal.timeout(8000)});
 try{
  const controle=await discord('/channels/'+forum);if(!controle.ok)throw Error();const cible=await controle.json();if(cible.id!==forum||cible.guild_id!==guild||cible.type!==15)throw Error();
  const r=await rpc('suggestion_prendre',{p_limite:5});if(!r.ok)throw Error();const jobs=await r.json();if(!Array.isArray(jobs))throw Error();
  for(const j of jobs){let etat='echec',sujet=null,delai=60;
   try{
    if(typeof j.titre!=='string'||j.titre.length<5||j.titre.length>100)throw Error();
    const contenu=message({...j,votes:0});let reponse;
    try{reponse=await discord('/channels/'+forum+'/threads',{method:'POST',body:JSON.stringify({name:j.titre,message:contenu,auto_archive_duration:1440})})}catch{etat='incertain'}
    if(reponse){if(reponse.status===429){etat='attente';try{delai=Math.ceil(Number((await reponse.json()).retry_after)||60)}catch{}}else if(reponse.status>=500)etat='incertain';else if(reponse.ok){try{const d=await reponse.json();if(ID.test(d.id||'')&&d.parent_id===forum&&d.guild_id===guild){etat='publie';sujet=d.id}else etat='incertain'}catch{etat='incertain'}}}
   }catch{etat='echec'}
   const ack=await rpc('suggestion_resultat',{p_id:j.id,p_verrou:j.verrou,p_etat:etat,p_sujet:sujet,p_delai:delai});if(!ack.ok||await ack.json()!==true)throw Error();
  }
  const updates=await rpc('suggestion_prendre_mises_a_jour',{p_limite:5});if(!updates.ok)throw Error();const changements=await updates.json();if(!Array.isArray(changements))throw Error();
  let echecs=0;for(const j of changements){let succes=false;
   try{if(!ID.test(j.sujet||''))throw Error();const channel=await discord('/channels/'+j.sujet);if(!channel.ok)throw Error();const c=await channel.json();if(c.id!==j.sujet||c.parent_id!==forum||c.guild_id!==guild)throw Error();const edit=await discord('/channels/'+j.sujet+'/messages/'+j.sujet,{method:'PATCH',body:JSON.stringify(message(j))});succes=edit.ok}catch{}
   const ack=await rpc('suggestion_fin_mise_a_jour',{p_id:j.id,p_verrou:j.verrou,p_version:j.version,p_succes:succes});if(!ack.ok||await ack.json()!==true)throw Error();if(!succes)echecs++;
  }
  return res.status(echecs?503:200).json({actif:true,creations:jobs.length,mises_a_jour:changements.length,echecs});
 }catch{return res.status(503).json({erreur:'Suggestions temporairement indisponibles.'});}
};
module.exports.message=message;
