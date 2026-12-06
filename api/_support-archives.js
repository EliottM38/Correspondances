// Déplace les tickets terminés sans élargir les permissions de lecture.
const crypto=require('node:crypto');
const {prive,administrateursAutorises}=require('./_discord-canal-prive');
const {prendre}=require('./_support-archives-verrou');
const ID=/^\d{17,20}$/;
const ECRIRE=2048n|274877906944n|34359738368n|68719476736n;
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
 if(!autorise(req.headers.authorization,process.env.SUPPORT_CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
 const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,token=process.env.DISCORD_BOT_TOKEN,guild=process.env.DISCORD_GUILD_ID||'1550504027966668952',bot=process.env.DISCORD_CLIENT_ID;
 const roles=(process.env.DISCORD_SUPPORT_ROLE_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
 if(!base||!key||!token||!ID.test(guild||'')||!ID.test(bot||'')||!roles.length||roles.some(x=>!ID.test(x)||x===guild))return res.status(503).json({erreur:'Service indisponible.'});
 const dbh={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},dh={Authorization:'Bot '+token,'Content-Type':'application/json'};
 const get=async(url,headers)=>{const r=await fetch(url,{headers,signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('lecture');return r.json()};
 const db=(path)=>get(base+'/rest/v1/'+path,dbh),discord=(path)=>get('https://discord.com/api/v10/'+path,dh);
 let liberer;
 try{
  liberer=await prendre({base,headers:dbh});
  if(!liberer)return res.status(200).json({occupe:true});
  const tickets=await db('support_tickets?select=id,statut,discord_channel_id&discord_channel_id=not.is.null&limit=1000');
  if(!Array.isArray(tickets))throw Error('tickets');
  const jobs=tickets;
  if(!administrateursAutorises(await discord('guilds/'+guild+'/roles'),roles))throw Error('administrateurs');
  let channels=await discord('guilds/'+guild+'/channels');
  let categories=channels.filter(c=>c.type===4&&c.name==='archives-support');
  if(categories.length>1)throw Error('catégories ambiguës');
  if(!categories.length){
   const r=await fetch('https://discord.com/api/v10/guilds/'+guild+'/channels',{method:'POST',headers:dh,body:JSON.stringify({name:'archives-support',type:4,permission_overwrites:[{id:guild,type:0,deny:'1024'}]}),signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('création');categories=[await r.json()];
  }
  const categorie=categories[0],parent=categorie.id;
  if(!ID.test(parent||'')||!prive({canal:categorie,guild,roles,participants:[],bot}))throw Error('catégorie non privée');
  let traites=0;
  for(const ticket of jobs.filter(t=>{const c=channels.find(c=>c.id===t.discord_channel_id);return c&&(['resolu','ferme'].includes(t.statut)?c.parent_id!==parent:c.parent_id===parent)}).slice(0,2)){
   if(!ID.test(ticket.discord_channel_id||''))continue;
   const canal=await discord('channels/'+ticket.discord_channel_id);
   if(['resolu','ferme'].includes(ticket.statut)?canal.parent_id===parent:canal.parent_id!==parent)continue;
   const personnes=await db('support_participants?select=discord_id&ticket_id=eq.'+encodeURIComponent(ticket.id)+'&statut=eq.accepte&discord_id=not.is.null&limit=101');
   if(!Array.isArray(personnes)||personnes.length>100||!prive({canal,guild,roles,participants:personnes.map(x=>x.discord_id),bot}))throw Error('salon non privé');
   const actu=await db('support_tickets?select=statut&id=eq.'+encodeURIComponent(ticket.id)+'&limit=1');
   if(!actu[0]||actu[0].statut!==ticket.statut)continue;
   const termine=['resolu','ferme'].includes(ticket.statut),cle='support_archive_'+canal.id;
   if(!termine){
    const sauvegarde=await db('discord_config?select=valeur&cle=eq.'+cle+'&limit=1');
    if(!sauvegarde[0])continue;
    let original;try{original=JSON.parse(sauvegarde[0].valeur)}catch{throw Error('sauvegarde invalide')}
    if(!ID.test(original.parent_id||'')||!prive({canal:{...canal,permission_overwrites:original.permission_overwrites},guild,roles,participants:personnes.map(x=>x.discord_id),bot}))throw Error('restauration privée impossible');
    const r=await fetch('https://discord.com/api/v10/channels/'+canal.id,{method:'PATCH',headers:dh,body:JSON.stringify(original),signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error('restauration');const resultat=await r.json();
    if(resultat.parent_id!==original.parent_id||!prive({canal:resultat,guild,roles,participants:personnes.map(x=>x.discord_id),bot}))throw Error('vérification restauration');traites++;continue;
   }
   const sauvegarde=await fetch(base+'/rest/v1/discord_config?on_conflict=cle',{method:'POST',headers:{...dbh,Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({cle,valeur:JSON.stringify({parent_id:canal.parent_id,permission_overwrites:canal.permission_overwrites})}),signal:AbortSignal.timeout(8000)});
   if(!sauvegarde.ok)throw Error('sauvegarde');
   const permissions=canal.permission_overwrites.map(p=>p.id===guild||p.id===bot?p:{...p,allow:(BigInt(p.allow||'0')&~ECRIRE).toString(),deny:(BigInt(p.deny||'0')|ECRIRE).toString()});
   const r=await fetch('https://discord.com/api/v10/channels/'+canal.id,{method:'PATCH',headers:dh,body:JSON.stringify({parent_id:parent,permission_overwrites:permissions}),signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('déplacement');const resultat=await r.json();
   if(resultat.parent_id!==parent||!prive({canal:resultat,guild,roles,participants:personnes.map(x=>x.discord_id),bot}))throw Error('vérification');traites++;
  }
  return res.status(200).json({categorie:true,traites});
 }catch{return res.status(503).json({erreur:'Archivage interrompu ; aucune modification non vérifiée ne sera poursuivie.'});}
 finally{if(liberer)try{await liberer()}catch{}}
};
