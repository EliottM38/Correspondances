// Contenu public volontairement limité : aucun texte libre ou donnée du signalant.
function sujetBug(ticketId, contenu) {
  if (typeof ticketId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ticketId)) throw new Error('Référence de ticket invalide');
  const reference = ticketId.toLowerCase();
  if (contenu) {
    if (typeof contenu.titre !== 'string' || contenu.titre.trim().length < 3 || contenu.titre.length > 150 || typeof contenu.description !== 'string' || contenu.description.trim().length < 10 || contenu.description.length > 1500) throw new Error('Contenu public invalide');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contenu.id || '')) throw new Error('Bug public invalide');
    return {name: contenu.titre.trim().slice(0,100), message: {content: contenu.description.trim(), allowed_mentions: {parse: []}, components:[{type:1,components:[{type:2,style:1,label:'Je suis aussi touché',custom_id:'bug_concerne:'+contenu.id}]},{type:1,components:[{type:3,custom_id:'bug_statut:'+contenu.id,placeholder:'Changer le statut (équipe)',min_values:1,max_values:1,options:[{label:'En attente',value:'ouvert'},{label:'En cours',value:'pris_en_charge'},{label:'En attente du demandeur',value:'attente'},{label:'Traité',value:'resolu'},{label:'Refusé',value:'refuse'}]}]}]}, auto_archive_duration: 1440};
  }
  return {
    name: 'Signalement de bug · ' + reference.slice(0, 8),
    message: { content: 'Un signalement de bug a été transmis à l’équipe. Référence : ' + reference + '. Les détails et les échanges restent privés.', allowed_mentions: { parse: [] } },
    auto_archive_duration: 1440,
  };
}
async function publier({guild,forum,token,ticket,contenu},envoyer=fetch){
  if(!/^\d{17,20}$/.test(guild||'')||!/^\d{17,20}$/.test(forum||'')||!token)throw Error('Configuration invalide');
  const sujet=sujetBug(ticket,contenu);let verif;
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
  try{
    const headers={Authorization:'Bot '+token};let body=JSON.stringify(sujet);
    if(contenu?.piece){const p=contenu.piece;if(p.type!=='image/jpeg'||typeof p.image!=='string'||p.image.length>1398200)throw Error();const bytes=Buffer.from(p.image,'base64');if(bytes.length<3||bytes.length>1048576||!bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex')))throw Error();const form=new FormData();form.append('payload_json',JSON.stringify(sujet));form.append('files[0]',new Blob([bytes],{type:p.type}),'capture-verifiee.jpg');body=form}
    else headers['Content-Type']='application/json';
    rep=await envoyer('https://discord.com/api/v10/channels/'+forum+'/threads',{method:'POST',headers,body,signal:AbortSignal.timeout(10000)});
  }catch{return {etat:'incertain'}}
  if(rep.status===429){let delai=60;try{const b=await rep.json();if(Number.isFinite(b.retry_after))delai=Math.ceil(b.retry_after)}catch{}return {etat:'attente',delai:Math.min(Math.max(delai,1),3600)}}
  if(rep.status>=500)return {etat:'incertain'};if(!rep.ok)return {etat:'echec'};
  try{const t=await rep.json();if(!/^\d{17,20}$/.test(t.id||'')||t.parent_id!==forum||t.guild_id!==guild)return {etat:'incertain'};return {etat:'cree',sujet:t.id}}catch{return {etat:'incertain'}}
}
module.exports={sujetBug,publier};
