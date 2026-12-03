// Livraison d'un message privé Discord. L'appelant doit avoir vérifié que le salon
// appartient au ticket et est privé ; ne jamais y transmettre une URL de ticket.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function preparer({messageId,corps,origine}) {
  if(typeof messageId!=='string'||!UUID.test(messageId)||typeof corps!=='string'||!corps.trim()||corps.length>3500)throw new Error('Message invalide');
  // 128 bits, encodés en 22 caractères, sous la limite Discord de 25.
  const nonce=Buffer.from(messageId.replace(/-/g,''),'hex').toString('base64url');
  return {embeds:[{title:origine==='equipe_site'?'Réponse de l’équipe':'Réponse du demandeur',description:corps}],components:[{type:1,components:[{type:2,style:1,label:'Prendre en charge',custom_id:'support_prendre'},{type:2,style:2,label:'Inviter une personne',custom_id:'support_inviter'},{type:2,style:4,label:'Fermer la demande',custom_id:'ticket_fermer'}]},{type:1,components:[{type:3,custom_id:'support_statut',placeholder:'Changer le statut (équipe)',min_values:1,max_values:1,options:[{label:'Ouvert',value:'ouvert'},{label:'Pris en charge',value:'pris_en_charge'},{label:'En attente du membre',value:'attente'},{label:'Résolu',value:'resolu'}]}]}],allowed_mentions:{parse:[]},nonce,enforce_nonce:true};
}
async function livrer({messageId,corps,canal,botToken,origine}, envoyer=fetch) {
  if(typeof canal!=='string'||!/^\d{17,20}$/.test(canal)||!botToken)throw new Error('Destination non configurée');
  const payload=preparer({messageId,corps,origine});
  let response;
  try {response=await envoyer('https://discord.com/api/v10/channels/'+canal+'/messages',{method:'POST',headers:{Authorization:'Bot '+botToken,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(8000)});}
  catch {return {etat:'incertain'};}
  if(response.status===429){let retry=0;try{const d=await response.json();retry=Math.max(0,Number(d.retry_after)||0)}catch{}return {etat:'limite',retryAfter:retry};}
  if(response.status>=500)return {etat:'incertain'};
  if(!response.ok)return {etat:'erreur',status:response.status};
  try {const data=await response.json();if(!/^\d{17,20}$/.test(String(data.id)))return {etat:'incertain'};return {etat:'envoye',discordId:String(data.id)};} catch {return {etat:'incertain'};}
}
module.exports={preparer,livrer};
