// Vérifie les autorisations explicites avant d'échanger des données de support.
// Les administrateurs du serveur restent soumis aux droits Discord globaux.
const ID=/^\d{17,20}$/;
const VOIR=1024n;
function administrateursAutorises(liste,roles){
 if(!Array.isArray(liste)||!liste.length||!Array.isArray(roles)||!roles.length)return false;
 return liste.every(r=>{try{return ID.test(r.id||'')&&/^\d+$/.test(r.permissions||'')&&((BigInt(r.permissions)&8n)===0n||roles.includes(r.id))}catch{return false}});
}
function prive({canal,guild,roles,participants,bot}){
 if(!canal||!ID.test(guild||'')||canal.guild_id!==guild||!ID.test(canal.id||'')||!Array.isArray(canal.permission_overwrites)||!Array.isArray(roles)||!roles.length||!roles.every(x=>ID.test(x))||!Array.isArray(participants)||!participants.every(x=>ID.test(x))||!ID.test(bot||''))return false;
 let refuseTous=false;
 try{
  for(const p of canal.permission_overwrites){
   if(!ID.test(p.id||'')||![0,1].includes(p.type))return false;
   const allow=BigInt(p.allow||'0'),deny=BigInt(p.deny||'0');
   if(p.type===0&&p.id===guild){if((allow&VOIR)!==0n)return false;refuseTous=(deny&VOIR)!==0n;continue;}
   if((allow&VOIR)!==0n){if(p.type===0&&!roles.includes(p.id))return false;if(p.type===1&&p.id!==bot&&!participants.includes(p.id))return false;}
  }
  return refuseTous;
 }catch{return false}
}
async function verifier({base,key,botToken,guild,canal,bot,roles}, envoyer=fetch){
 if(!ID.test(canal||'')||!ID.test(guild||'')||!ID.test(bot||'')||!base||!key||!botToken)throw Error('Configuration indisponible');
 const h={apikey:key,Authorization:'Bearer '+key};
 const t=await envoyer(base+'/rest/v1/support_tickets?select=id&discord_channel_id=eq.'+canal+'&statut=neq.ferme&limit=1',{headers:h,signal:AbortSignal.timeout(8000)});
 if(!t.ok)throw Error('Vérification indisponible');const ticket=(await t.json())[0];
 if(!ticket||typeof ticket.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ticket.id))return false;
 const p=await envoyer(base+'/rest/v1/support_participants?select=discord_id&ticket_id=eq.'+ticket.id+'&statut=eq.accepte&discord_id=not.is.null&limit=101',{headers:h,signal:AbortSignal.timeout(8000)});
 if(!p.ok)throw Error('Vérification indisponible');const personnes=await p.json();if(!Array.isArray(personnes)||personnes.length>100)throw Error('Vérification indisponible');
 const d=await envoyer('https://discord.com/api/v10/channels/'+canal,{headers:{Authorization:'Bot '+botToken},signal:AbortSignal.timeout(8000)});
 if(!d.ok)throw Error('Vérification indisponible');const channel=await d.json();
 if(channel.id!==canal||!prive({canal:channel,guild,roles,participants:personnes.map(x=>x.discord_id),bot}))return false;
 const r=await envoyer('https://discord.com/api/v10/guilds/'+guild+'/roles',{headers:{Authorization:'Bot '+botToken},signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('Vérification indisponible');
 return administrateursAutorises(await r.json(),roles);
}
module.exports={prive,verifier,administrateursAutorises};
