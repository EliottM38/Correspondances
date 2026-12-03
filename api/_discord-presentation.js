// Lecture limitée aux salons explicitement configurés, sans conservation de contenu.
const crypto=require('node:crypto');
const ID=/^\d{17,20}$/;
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
const presentation={content:'**Correspondances** est une application pour accompagner vos déplacements : informations sur les lignes et arrêts, trajets, favoris et signalements.\n\nDécouvrez le projet : https://correspondances.vercel.app/',allowed_mentions:{parse:[]}};
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
 if(!autorise(req.headers.authorization,process.env.SUPPORT_CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
 const canaux=[...new Set((process.env.DISCORD_PRESENTATION_CHANNEL_IDS||'').split(',').map(x=>x.trim()).filter(Boolean))];
 if(!canaux.length)return res.status(200).json({actif:false});
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,token=process.env.DISCORD_BOT_TOKEN,guild=process.env.DISCORD_GUILD_ID||'1550504027966668952';
 if(canaux.length>10||!canaux.every(x=>ID.test(x))||!ID.test(guild)||!base||!key||!token)return res.status(503).json({erreur:'Configuration indisponible.'});
 const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
 const rpc=(nom,body)=>fetch(base+'/rest/v1/rpc/'+nom,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 const discord=(url,opt={})=>fetch('https://discord.com/api/v10'+url,{...opt,headers:{Authorization:'Bot '+token,'Content-Type':'application/json',...opt.headers},signal:AbortSignal.timeout(8000)});
 try{
  for(const canal of canaux){
   const ch=await discord('/channels/'+canal);if(!ch.ok)throw Error();const cible=await ch.json();if(cible.id!==canal||cible.guild_id!==guild||cible.type!==0)throw Error();
   const etat=await fetch(base+'/rest/v1/discord_pres_canaux?select=curseur&canal=eq.'+canal+'&limit=1',{headers,signal:AbortSignal.timeout(8000)});if(!etat.ok)throw Error();const lignes=await etat.json();if(!Array.isArray(lignes))throw Error();
   if(!lignes.length){const dernier=await discord('/channels/'+canal+'/messages?limit=1');if(!dernier.ok)throw Error();const m=await dernier.json();if(!Array.isArray(m)||m.length>1)throw Error();const curseur=m[0]?.id||canal;if(!ID.test(curseur))throw Error();const initial=await rpc('discord_pres_initialiser',{p_canal:canal,p_curseur:curseur});if(!initial.ok)throw Error();continue;}
   const ancien=lignes[0].curseur;if(!ID.test(ancien||''))throw Error();let before='',termine=false;const messages=[];
   for(let page=0;page<5;page++){
    const r=await discord('/channels/'+canal+'/messages?limit=100'+(before?'&before='+before:''));if(!r.ok)throw Error();const lot=await r.json();if(!Array.isArray(lot))throw Error();if(!lot.length){termine=true;break;}
    for(const m of lot){if(!ID.test(m.id||''))throw Error();if(BigInt(m.id)>BigInt(ancien))messages.push(m)}
    const plusAncien=lot.reduce((v,m)=>BigInt(m.id)<BigInt(v)?m.id:v,lot[0].id);if(BigInt(plusAncien)<=BigInt(ancien)||lot.length<100){termine=true;break;}if(before&&BigInt(plusAncien)>=BigInt(before))throw Error();before=plusAncien;
   }
   if(!termine)throw Error();messages.sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0);
   if(messages.some(m=>!m.author?.bot&&!m.webhook_id&&(typeof m.content!=='string'||!m.content.trim())))throw Error();
   const dernier=messages.length?messages[messages.length-1].id:ancien;
   const commandes=messages.filter(m=>!m.author?.bot&&!m.webhook_id&&m.content.trim().toLowerCase()==='?pres').map(m=>m.id);
   const enregistre=await rpc('discord_pres_enregistrer',{p_canal:canal,p_ancien:ancien,p_nouveau:dernier,p_messages:commandes});if(!enregistre.ok||await enregistre.json()!==true)throw Error();
  }
  const r=await rpc('discord_pres_prendre',{p_limite:5});if(!r.ok)throw Error();const jobs=await r.json();if(!Array.isArray(jobs))throw Error();
  for(const j of jobs){
   let etat='echec',reponse=null,delai=60;
   if(ID.test(j.message_id||'')&&canaux.includes(j.canal)){
    try{
     const sent=await discord('/channels/'+j.canal+'/messages',{method:'POST',body:JSON.stringify({...presentation,nonce:j.message_id,enforce_nonce:true,message_reference:{message_id:j.message_id,fail_if_not_exists:false}})});
     if(sent.status===429){etat='attente';try{delai=Math.ceil(Number((await sent.json()).retry_after)||60)}catch{}}
     else if(sent.status>=500)etat='incertain';else if(sent.ok){try{const d=await sent.json();if(ID.test(d.id||'')){etat='envoye';reponse=d.id}else etat='incertain'}catch{etat='incertain'}}
    }catch{etat='incertain'}
   }
   const ack=await rpc('discord_pres_resultat',{p_message:j.message_id,p_verrou:j.verrou,p_etat:etat,p_reponse:reponse,p_delai:delai});if(!ack.ok||await ack.json()!==true)throw Error();
  }
  return res.status(200).json({actif:true,salons:canaux.length,traites:jobs.length});
 }catch{return res.status(503).json({erreur:'Présentation temporairement indisponible ; reprise conservée.'});}
};
