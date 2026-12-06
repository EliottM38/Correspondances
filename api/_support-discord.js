// Réception privée d'événements Discord par le relais serveur de confiance.
// Ne jamais exposer le secret du relais ni journaliser les messages.
const crypto=require('node:crypto');
const ID=/^\d{17,20}$/;
async function chargerImage(piece){
  if(!piece||!['image/jpeg','image/png'].includes(piece.content_type)||!Number.isSafeInteger(piece.size)||piece.size<1||piece.size>1048576)return null;
  let u;try{u=new URL(piece.url);if(u.protocol!=='https:'||u.hostname!=='cdn.discordapp.com'||!/^\/attachments\/\d{17,20}\/\d{17,20}\//.test(u.pathname))return null}catch{return null}
  const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(8000)});if(!r.ok||!r.body)throw Error('image indisponible');
  const reader=r.body.getReader(),blocs=[];let total=0;try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>1048576)throw Error('image trop volumineuse');blocs.push(value)}}finally{reader.releaseLock()}
  const b=Buffer.concat(blocs.map(x=>Buffer.from(x)));const jpeg=b.length>=3&&b.subarray(0,3).equals(Buffer.from('ffd8ff','hex'));const png=b.length>=8&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  if((piece.content_type==='image/jpeg'&&!jpeg)||(piece.content_type==='image/png'&&!png))return null;
  return {type:piece.content_type,image:b.toString('base64')};
}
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
  if(!ID.test(canal||'')||!ID.test(discordId||'')||!ID.test(auteur||'')||typeof corps!=='string'||(!corps.trim()&&!(Array.isArray(event.attachments)&&event.attachments.length))||corps.length>3500)return res.status(400).json({erreur:'Événement invalide.'});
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
    const pieces=Array.isArray(event.attachments)?event.attachments:[];let piece=null;
    if(pieces.length&&process.env.SUPPORT_IMAGES_READY==='true')piece=await chargerImage(pieces[0]);
    const complement=pieces.length>(piece?1:0)?'\n[Une ou plusieurs pièces jointes sont à consulter sur Discord.]':'';
    const texte=((corps.trim()||(piece?'📷 Image jointe':'Pièce jointe à consulter sur Discord.')).slice(0,3500-complement.length)+complement).trim();
    const params={p_canal:canal,p_discord_id:discordId,p_auteur:auteur,p_origine:estStaff?'equipe_discord':'usager',p_corps:texte};
    if(piece){params.p_type=piece.type;params.p_image=piece.image}
    const saved=await fetch(base+'/rest/v1/rpc/'+(piece?'support_piece_enregistrer_discord':'support_enregistrer_discord'),{method:'POST',headers,body:JSON.stringify(params)});
    if(!saved.ok)throw Error();
    return res.status(200).json({ok:true});
  }catch{return res.status(503).json({erreur:'Traitement temporairement indisponible.'})}
};
