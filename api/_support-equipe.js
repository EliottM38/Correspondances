// Les droits sont contrôlés auprès de l'authentification de gestion à chaque requête.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
 const auth=req.headers.authorization||'';if(!/^Bearer \S+$/.test(auth))return res.status(401).json({erreur:'Non connecté.'});
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,anon=process.env.SUPABASE_ANON_KEY;
 if(!base||!key||!anon)return res.status(503).json({erreur:'Service indisponible.'});
 let body;try{body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{})}catch{return res.status(400).json({erreur:'Demande invalide.'})}
 try{
  const session=await fetch(base+'/functions/v1/admin',{method:'POST',headers:{'Content-Type':'application/json',Authorization:auth,apikey:anon},body:JSON.stringify({action:'moi'}),signal:AbortSignal.timeout(8000)});
  if(session.status===401||session.status===403)return res.status(401).json({erreur:'Session expirée.'});if(!session.ok)throw Error();
  const utilisateur=await session.json();if(!['proprietaire','administrateur'].includes(utilisateur.role))return res.status(403).json({erreur:'Accès réservé à l’équipe autorisée.'});
  const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  if(body.action==='lister'){
   const r=await fetch(base+'/rest/v1/support_tickets?select=id,bug_id,statut,assigne_a,cree_a,modifie_a,email,discord_channel_id&order=modifie_a.desc&limit=100',{headers,signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error();
   return res.status(200).json({tickets:await r.json()});
  }
  if(body.action==='journal_moderation'){
   if(process.env.DISCORD_MODERATION_READY!=='true')return res.status(200).json({actif:false,actions:[]});
   const r=await fetch(base+'/rest/v1/discord_moderation_actions?select=acteur,cible,action,motif,duree_minutes,etat,cree_a&order=cree_a.desc&limit=100',{headers,signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error();const actions=await r.json();if(!Array.isArray(actions))throw Error();
   return res.status(200).json({actif:true,actions});
  }
  if(body.action==='suggestions'){
   if(process.env.SUPPORT_SUGGESTIONS_READY!=='true')return res.status(200).json({actif:false,suggestions:[]});
   const r=await fetch(base+'/rest/v1/discord_suggestions?select=id,titre,statut,sujet,etat,cree_a&order=cree_a.desc&limit=100',{headers,signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error();const suggestions=await r.json();if(!Array.isArray(suggestions))throw Error();
   return res.status(200).json({actif:true,suggestions});
  }
  if(body.action==='chercher_membre'){
   const q=typeof body.query==='string'?body.query.trim():'';const token=process.env.DISCORD_BOT_TOKEN,guild=process.env.DISCORD_GUILD_ID||'1550504027966668952';
   if(q.length<2||q.length>32)return res.status(400).json({erreur:'Saisissez au moins deux caractères.'});
   if(!token||!/^\d{17,20}$/.test(guild))throw Error();
   const r=await fetch('https://discord.com/api/v10/guilds/'+guild+'/members/search?limit=10&query='+encodeURIComponent(q),{headers:{Authorization:'Bot '+token},signal:AbortSignal.timeout(8000)});
   if(!r.ok)return res.status(503).json({erreur:'Recherche Discord indisponible. Utilisez l’identifiant Discord du membre.'});
   const membres=await r.json();if(!Array.isArray(membres))throw Error();
   return res.status(200).json({membres:membres.filter(m=>m.user&&!m.user.bot&&/^\d{17,20}$/.test(m.user.id||'')).map(m=>({id:m.user.id,nom:String(m.nick||m.user.global_name||m.user.username||'Membre').slice(0,100),pseudo:String(m.user.username||'').slice(0,100)}))});
  }
  if(!UUID.test(body.ticket||''))return res.status(400).json({erreur:'Demande invalide.'});
  if(body.action==='lire'){
   const [t,m]=await Promise.all([
    fetch(base+'/rest/v1/support_tickets?select=id,bug_id,statut,assigne_a,cree_a,modifie_a,email,discord_channel_id&id=eq.'+body.ticket+'&limit=1',{headers,signal:AbortSignal.timeout(8000)}),
    fetch(base+'/rest/v1/support_messages?select=id,origine,corps,cree_a&ticket_id=eq.'+body.ticket+'&order=cree_a.desc,id.desc&limit=200',{headers,signal:AbortSignal.timeout(8000)})]);
   if(!t.ok||!m.ok)throw Error();const ticket=(await t.json())[0];if(!ticket)return res.status(404).json({erreur:'Demande introuvable.'});
   const messages=await m.json();if(!Array.isArray(messages))throw Error();
   if(process.env.SUPPORT_IMAGES_READY==='true'&&messages.length){
    const ids=messages.map(x=>x.id).filter(x=>UUID.test(x||''));
    if(ids.length){const pieces=await fetch(base+'/rest/v1/support_pieces?select=message_id&message_id=in.('+ids.join(',')+')',{headers,signal:AbortSignal.timeout(8000)});if(!pieces.ok)throw Error();const vus=new Set((await pieces.json()).map(x=>x.message_id));for(const message of messages)message.piece=vus.has(message.id)}
   }
   return res.status(200).json({ticket,messages:messages.reverse(),reponses_disponibles:process.env.SUPPORT_REPLIES_READY==='true'});
  }
  if(body.action==='piece'){
   if(process.env.SUPPORT_IMAGES_READY!=='true'||!UUID.test(body.message_id||''))return res.status(400).json({erreur:'Image indisponible.'});
   const msg=await fetch(base+'/rest/v1/support_messages?select=id&id=eq.'+body.message_id+'&ticket_id=eq.'+body.ticket+'&limit=1',{headers,signal:AbortSignal.timeout(8000)});
   if(!msg.ok)throw Error();if(!(await msg.json()).length)return res.status(404).json({erreur:'Image introuvable.'});
   const piece=await fetch(base+'/rest/v1/rpc/support_piece_lire_par_message',{method:'POST',headers,body:JSON.stringify({p_message_id:body.message_id}),signal:AbortSignal.timeout(8000)});
   if(!piece.ok)throw Error();const image=await piece.json();if(!image)return res.status(404).json({erreur:'Image introuvable.'});return res.status(200).json(image);
  }
  if(body.action==='repondre'){
   if(process.env.SUPPORT_REPLIES_READY!=='true')return res.status(503).json({erreur:'Les réponses ne sont pas encore disponibles.'});
   if(!UUID.test(body.message_id||'')||typeof body.message!=='string'||!body.message.trim()||body.message.trim().length>3500)return res.status(400).json({erreur:'Message invalide.'});
   const r=await fetch(base+'/rest/v1/rpc/support_repondre_par_equipe',{method:'POST',headers,body:JSON.stringify({p_ticket:body.ticket,p_message_id:body.message_id,p_corps:body.message.trim()}),signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error();return res.status(202).json({ok:true,livraison:'en_attente'});
  }
  if(body.action==='gerer'){
   if(!['statut','attribution'].includes(body.operation)||typeof body.valeur!=='string'||typeof utilisateur.nom!=='string'||!utilisateur.nom.trim()||utilisateur.nom.length>120)return res.status(400).json({erreur:'Demande invalide.'});
   const r=await fetch(base+'/rest/v1/rpc/support_gerer_par_equipe',{method:'POST',headers,body:JSON.stringify({p_ticket:body.ticket,p_acteur:utilisateur.nom,p_action:body.operation,p_valeur:body.valeur}),signal:AbortSignal.timeout(8000)});
   if(!r.ok)return res.status(409).json({erreur:'Modification impossible : vérifiez le statut et la prise en charge.'});
   return res.status(200).json({ok:true,modifie:await r.json()});
  }
  if(body.action==='publier_bug'){
   if(typeof body.titre!=='string'||body.titre.trim().length<3||body.titre.trim().length>150||/(@|https?:\/\/|www\.)/i.test(body.titre)||typeof utilisateur.nom!=='string'||!utilisateur.nom.trim()||utilisateur.nom.length>120)return res.status(400).json({erreur:'Le titre public doit comporter 3 à 150 caractères, sans adresse e-mail ni lien.'});
   const params={p_ticket:body.ticket,p_acteur:utilisateur.nom,p_titre:body.titre.trim()};
   if(process.env.SUPPORT_PUBLIC_MODERATION_READY==='true'){if(typeof body.description!=='string'||body.description.trim().length<10||body.description.trim().length>1500)return res.status(400).json({erreur:'Description publique invalide.'});params.p_description=body.description.trim()}
   let fonction='support_publier_bug';
   if(body.image!=null){if(process.env.SUPPORT_IMAGES_READY!=='true'||process.env.SUPPORT_PUBLIC_MODERATION_READY!=='true'||body.image_validee!==true||typeof body.image!=='string'||body.image.length>1398104)return res.status(400).json({erreur:'Image publique non validée.'});fonction='support_publier_bug_avec_piece';params.p_image=body.image;}
   const r=await fetch(base+'/rest/v1/rpc/'+fonction,{method:'POST',headers,body:JSON.stringify(params),signal:AbortSignal.timeout(8000)});
   if(!r.ok)return res.status(409).json({erreur:'Publication impossible : demande déjà associée ou indisponible.'});
   return res.status(201).json({ok:true,id:await r.json()});
  }
  if(body.action==='inviter_discord'){
   if(process.env.SUPPORT_REPLIES_READY!=='true')return res.status(503).json({erreur:'Les invitations ne sont pas encore disponibles.'});
   const discord=typeof body.discord_id==='string'?body.discord_id:'';const token=process.env.DISCORD_BOT_TOKEN,guild=process.env.DISCORD_GUILD_ID||'1550504027966668952';
   if(!/^\d{17,20}$/.test(discord)||typeof utilisateur.nom!=='string'||!utilisateur.nom.trim()||utilisateur.nom.length>120)return res.status(400).json({erreur:'Membre invalide.'});
   if(!token||!/^\d{17,20}$/.test(guild))throw Error();
   const ticket=await fetch(base+'/rest/v1/support_tickets?select=discord_channel_id,statut&id=eq.'+body.ticket+'&limit=1',{headers,signal:AbortSignal.timeout(8000)});
   if(!ticket.ok)throw Error();const cible=(await ticket.json())[0];if(!cible||cible.statut==='ferme'||!/^\d{17,20}$/.test(cible.discord_channel_id||''))return res.status(409).json({erreur:'Salon du ticket indisponible.'});
   const membre=await fetch('https://discord.com/api/v10/guilds/'+guild+'/members/'+discord,{headers:{Authorization:'Bot '+token},signal:AbortSignal.timeout(8000)});
   if(!membre.ok)return res.status(400).json({erreur:'Cette personne doit être membre du serveur.'});const profil=await membre.json();if(profil.user?.id!==discord||profil.user?.bot)return res.status(400).json({erreur:'Choisissez une personne, pas un bot.'});
   const inv=await fetch(base+'/rest/v1/rpc/support_inviter_discord',{method:'POST',headers,body:JSON.stringify({p_canal:cible.discord_channel_id,p_discord:discord,p_acteur:utilisateur.nom}),signal:AbortSignal.timeout(8000)});
   if(!inv.ok)return res.status(409).json({erreur:'Invitation impossible ou personne déjà participante.'});const id=await inv.json();if(!UUID.test(id||''))throw Error();
   const dm=await fetch('https://discord.com/api/v10/users/@me/channels',{method:'POST',headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},body:JSON.stringify({recipient_id:discord}),signal:AbortSignal.timeout(8000)});
   if(!dm.ok)return res.status(502).json({erreur:'Invitation enregistrée, mais message privé impossible. La personne peut autoriser les messages privés puis vous pouvez réessayer.'});const salon=await dm.json();if(!/^\d{17,20}$/.test(salon.id||''))throw Error();
   const envoye=await fetch('https://discord.com/api/v10/channels/'+salon.id+'/messages',{method:'POST',headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},body:JSON.stringify({content:'L’équipe Correspondances vous invite à participer à une conversation privée de support. Vous n’aurez accès aux échanges qu’après acceptation.',components:[{type:1,components:[{type:2,style:1,label:'Accepter l’invitation',custom_id:'support_accepter:'+id}]}],allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(8000)});
   if(!envoye.ok)return res.status(502).json({erreur:'Invitation enregistrée, mais message privé impossible. Vous pouvez réessayer.'});
   return res.status(200).json({ok:true});
  }
  if(body.action==='inviter_email'){
   const adresse=typeof body.email==='string'?body.email.trim().toLowerCase():'';
   if(adresse.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse)||typeof utilisateur.nom!=='string'||!utilisateur.nom.trim()||utilisateur.nom.length>120)return res.status(400).json({erreur:'Adresse invalide.'});
   const r=await fetch(base+'/rest/v1/rpc/support_inviter_email',{method:'POST',headers,body:JSON.stringify({p_ticket:body.ticket,p_email:adresse,p_acteur:utilisateur.nom}),signal:AbortSignal.timeout(8000)});
   if(!r.ok)return res.status(409).json({erreur:'Invitation impossible ou personne déjà participante.'});
   return res.status(202).json({ok:true,en_attente:true,email_configure:process.env.SUPPORT_EMAIL_READY==='true'});
  }
  return res.status(400).json({erreur:'Action inconnue.'});
 }catch{return res.status(503).json({erreur:'Service temporairement indisponible.'})}
};
