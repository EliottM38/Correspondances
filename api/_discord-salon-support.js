const {prive}=require('./_discord-canal-prive');
const ID=/^\d{17,20}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Ne place aucune information personnelle dans le nom ni dans le sujet du salon.
async function creer({guild,parent,bot,roles,participants=[],token,ticket}, envoyer=fetch){
 if(!ID.test(guild||'')||!ID.test(parent||'')||!ID.test(bot||'')||!UUID.test(ticket||'')||!token||!Array.isArray(roles)||!roles.length||roles.some(x=>!ID.test(x)||x===guild)||!Array.isArray(participants)||participants.length>100||participants.some(x=>!ID.test(x)||x===bot))throw Error('Configuration invalide');
 const uniques=[...new Set(roles)];
 const personnes=[...new Set(participants)];
 const corps={name:'support-'+ticket.slice(0,8).toLowerCase(),type:0,parent_id:parent,topic:'Correspondances support '+ticket,
  permission_overwrites:[{id:guild,type:0,deny:'1024'},...uniques.map(id=>({id,type:0,allow:'68608'})),{id:bot,type:1,allow:'68608'},...personnes.map(id=>({id,type:1,allow:'68608'}))]};
 let rep;
 try{rep=await envoyer('https://discord.com/api/v10/guilds/'+guild+'/channels',{method:'POST',headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},body:JSON.stringify(corps),signal:AbortSignal.timeout(10000)});}catch{return {etat:'incertain'}}
 if(rep.status===429){let delai=60;try{const b=await rep.json();if(Number.isFinite(b.retry_after))delai=Math.ceil(b.retry_after)}catch{}return {etat:'attente',delai:Math.min(Math.max(delai,1),3600)}}
 if(rep.status>=500)return {etat:'incertain'};
 if(!rep.ok)return {etat:'echec'};
 try{
  const canal=await rep.json();
  if(canal.parent_id!==parent||!prive({canal,guild,roles:uniques,participants:personnes,bot}))return {etat:'incertain'};
  return {etat:'cree',salon:canal.id};
 }catch{return {etat:'incertain'}}
}
module.exports={creer};
