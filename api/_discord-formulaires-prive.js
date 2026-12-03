const {prive}=require('./_discord-canal-prive');
const GUILD='1550504027966668952',CANAL='1577427225584603279';
async function destination(env=process.env,envoyer=fetch){
 const url=new URL(env.DISCORD_FORMULAIRES_WEBHOOK||'');
 if(url.protocol!=='https:'||url.hostname!=='discord.com'||!/^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(url.pathname)||url.search||url.hash)throw Error('Webhook indisponible');
 const info=await envoyer(url.toString(),{signal:AbortSignal.timeout(5000)});if(!info.ok)throw Error('Webhook indisponible');const d=await info.json();if(d.guild_id!==GUILD||d.channel_id!==CANAL)throw Error('Destination incorrecte');
 const bot=env.DISCORD_CLIENT_ID||'',token=env.DISCORD_BOT_TOKEN||'',roles=(env.DISCORD_FORMULAIRES_ROLE_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
 if(!token||!roles.length)throw Error('Permissions non configurées');
 const controle=await envoyer('https://discord.com/api/v10/channels/'+CANAL,{headers:{Authorization:'Bot '+token},signal:AbortSignal.timeout(5000)});
 if(!controle.ok||!prive({canal:await controle.json(),guild:GUILD,roles,participants:[],bot}))throw Error('Salon insuffisamment privé');
 const rolesServeur=await envoyer('https://discord.com/api/v10/guilds/'+GUILD+'/roles',{headers:{Authorization:'Bot '+token},signal:AbortSignal.timeout(5000)});if(!rolesServeur.ok)throw Error('Rôles indisponibles');
 const liste=await rolesServeur.json();if(!Array.isArray(liste)||!liste.length||liste.some(r=>{try{return !/^\d{17,20}$/.test(r.id||'')||!/^\d+$/.test(r.permissions||'')||((BigInt(r.permissions)&8n)!==0n&&!roles.includes(r.id))}catch{return true}}))throw Error('Administrateur non autorisé');
 return url.toString();
}
module.exports={destination};
