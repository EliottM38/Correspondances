// Contenu public volontairement limité : aucun texte libre ou donnée du signalant.
function sujetBug(ticketId) {
  if (typeof ticketId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ticketId)) throw new Error('Référence de ticket invalide');
  const reference = ticketId.toLowerCase();
  return {
    name: 'Signalement de bug · ' + reference.slice(0, 8),
    message: { content: 'Un signalement de bug a été transmis à l’équipe. Référence : ' + reference + '. Les détails et les échanges restent privés.', allowed_mentions: { parse: [] } },
    auto_archive_duration: 1440,
  };
}
async function publier({guild,forum,token,ticket},envoyer=fetch){
  if(!/^\d{17,20}$/.test(guild||'')||!/^\d{17,20}$/.test(forum||'')||!token)throw Error('Configuration invalide');
  const sujet=sujetBug(ticket);let verif;
  try{verif=await envoyer('https://discord.com/api/v10/channels/'+forum,{headers:{Authorization:'Bot '+token},signal:AbortSignal.timeout(8000)});}catch{return {etat:'attente',delai:60}}
  if(!verif.ok)return {etat:'attente',delai:60};
  try{
    const c=await verif.json();if(c.id!==forum||c.guild_id!==guild||c.type!==15)return {etat:'echec'};
    const tags=Array.isArray(c.available_tags)?c.available_tags.filter(t=>/^\d{17,20}$/.test(t.id||'')&&!t.moderated):[];
    const tag=tags.find(t=>String(t.name||'').trim().toLowerCase()==='en attente') || ((Number(c.flags||0)&16)!==0?tags[0]:null);
    if(tag)sujet.applied_tags=[tag.id];
    else if((Number(c.flags||0)&16)!==0)return {etat:'echec'};
  }catch{return {etat:'attente',delai:60}}
  let rep;
  try{rep=await envoyer('https://discord.com/api/v10/channels/'+forum+'/threads',{method:'POST',headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},body:JSON.stringify(sujet),signal:AbortSignal.timeout(10000)});}catch{return {etat:'incertain'}}
  if(rep.status===429){let delai=60;try{const b=await rep.json();if(Number.isFinite(b.retry_after))delai=Math.ceil(b.retry_after)}catch{}return {etat:'attente',delai:Math.min(Math.max(delai,1),3600)}}
  if(rep.status>=500)return {etat:'incertain'};if(!rep.ok)return {etat:'echec'};
  try{const t=await rep.json();if(!/^\d{17,20}$/.test(t.id||'')||t.parent_id!==forum||t.guild_id!==guild)return {etat:'incertain'};return {etat:'cree',sujet:t.id}}catch{return {etat:'incertain'}}
}
module.exports={sujetBug,publier};
