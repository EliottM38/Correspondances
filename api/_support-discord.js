// Réception privée d'événements Discord par le relais serveur de confiance.
// Ne jamais exposer le secret du relais ni journaliser les messages.
const crypto=require('node:crypto');
const ID=/^\d{17,20}$/;
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
  if(!autorise(req.headers.authorization,process.env.SUPPORT_GATEWAY_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
  let event;try{event=typeof req.body==='string'?JSON.parse(req.body):(req.body||{})}catch{return res.status(400).json({erreur:'Événement invalide.'})}
  const guild=process.env.DISCORD_GUILD_ID||'1550504027966668952';
  // Les messages des applications et webhooks sont ignorés pour éviter les boucles.
  if(event.guild_id!==guild||event.author?.bot||event.webhook_id)return res.status(200).json({ignore:true});
  const canal=event.channel_id,discordId=event.id,auteur=event.author?.id,corps=event.content;
  if(!ID.test(canal||'')||!ID.test(discordId||'')||!ID.test(auteur||'')||typeof corps!=='string'||!corps.trim()||corps.length>3500)return res.status(400).json({erreur:'Événement invalide.'});
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,bot=process.env.DISCORD_BOT_TOKEN;
  const staff=(process.env.DISCORD_SUPPORT_ROLE_IDS||'').split(',').map(x=>x.trim()).filter(x=>ID.test(x));
  if(!base||!key||!bot||!staff.length||!ID.test(guild))return res.status(503).json({erreur:'Service indisponible.'});
  const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  try{
    const t=await fetch(base+'/rest/v1/support_tickets?select=id,statut&discord_channel_id=eq.'+canal+'&limit=1',{headers});
    if(!t.ok)throw Error();const ticket=(await t.json())[0];
    if(!ticket||ticket.statut==='ferme')return res.status(200).json({ignore:true});
    if(typeof ticket.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ticket.id))throw Error();
    // Les rôles proviennent de Discord au moment du message, pas de l'événement fourni.
    const m=await fetch('https://discord.com/api/v10/guilds/'+guild+'/members/'+auteur,{headers:{Authorization:'Bot '+bot},signal:AbortSignal.timeout(8000)});
    if(m.status===404)return res.status(200).json({ignore:true});if(!m.ok)throw Error();
    const membre=await m.json();if(membre.user?.bot)return res.status(200).json({ignore:true});
    const estStaff=Array.isArray(membre.roles)&&membre.roles.some(role=>staff.includes(role));
    let participant=false;
    if(!estStaff){
      const p=await fetch(base+'/rest/v1/support_participants?select=id&ticket_id=eq.'+ticket.id+'&discord_id=eq.'+auteur+'&statut=eq.accepte&limit=1',{headers});
      if(!p.ok)throw Error();participant=(await p.json()).length>0;
    }
    if(!estStaff&&!participant)return res.status(200).json({ignore:true});
    const saved=await fetch(base+'/rest/v1/rpc/support_enregistrer_discord',{method:'POST',headers,body:JSON.stringify({p_canal:canal,p_discord_id:discordId,p_auteur:auteur,p_origine:estStaff?'equipe_discord':'usager',p_corps:corps.trim()})});
    if(!saved.ok)throw Error();
    return res.status(200).json({ok:true});
  }catch{return res.status(503).json({erreur:'Traitement temporairement indisponible.'})}
};
