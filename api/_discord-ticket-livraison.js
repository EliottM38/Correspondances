// Livraison d'un message privé Discord. L'appelant doit avoir vérifié que le salon
// appartient au ticket et est privé ; ne jamais y transmettre une URL de ticket.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function preparer({messageId,corps,origine}) {
  if(typeof messageId!=='string'||!UUID.test(messageId)||typeof corps!=='string'||!corps.trim()||corps.length>3500)throw new Error('Message invalide');
  // 128 bits, encodés en 22 caractères, sous la limite Discord de 25.
  const nonce=Buffer.from(messageId.replace(/-/g,''),'hex').toString('base64url');
  const prefix='[QUESTION OUI/NON] ';
  const question=origine==='equipe_site'&&corps.startsWith(prefix);
  return {embeds:[{title:question?'Question de l’équipe · Oui / Non':origine==='equipe_site'?'Réponse de l’équipe':'Réponse du demandeur',description:question?corps.slice(prefix.length):corps}],components:[{type:1,components:[{type:2,style:1,label:'Prendre en charge',custom_id:'support_prendre'},{type:2,style:2,label:'Inviter une personne',custom_id:'support_inviter'},{type:2,style:2,label:'Question Oui / Non',custom_id:'support_question'},{type:2,style:4,label:'Fermer la demande',custom_id:'ticket_fermer'}]},{type:1,components:[{type:3,custom_id:'support_statut',placeholder:'Changer le statut (équipe)',min_values:1,max_values:1,options:[{label:'Ouvert',value:'ouvert'},{label:'Pris en charge',value:'pris_en_charge'},{label:'En attente du membre',value:'attente'},{label:'Résolu',value:'resolu'},{label:'Refusé',value:'refuse'}]}]}],allowed_mentions:{parse:[]},nonce,enforce_nonce:true};
}
async function livrer({messageId,corps,canal,botToken,origine,piece}, envoyer=fetch) {
  if(typeof canal!=='string'||!/^\d{17,20}$/.test(canal)||!botToken)throw new Error('Destination non configurée');
  const payload=preparer({messageId,corps,origine});
  let response;
  try {
    const headers={Authorization:'Bot '+botToken};let body=JSON.stringify(payload);
    if(piece){
      if(!['image/jpeg','image/png'].includes(piece.type)||typeof piece.image!=='string'||piece.image.length>1398200)throw Error('Image invalide');
      const bytes=Buffer.from(piece.image,'base64');if(bytes.length<1||bytes.length>1048576)throw Error('Image invalide');
      const form=new FormData();form.append('payload_json',JSON.stringify(payload));form.append('files[0]',new Blob([bytes],{type:piece.type}),piece.type==='image/png'?'image.png':'image.jpg');body=form;
    }else headers['Content-Type']='application/json';
    response=await envoyer('https://discord.com/api/v10/channels/'+canal+'/messages',{method:'POST',headers,body,signal:AbortSignal.timeout(8000)});
  }
  catch {return {etat:'incertain'};}
  if(response.status===429){let retry=0;try{const d=await response.json();retry=Math.max(0,Number(d.retry_after)||0)}catch{}return {etat:'limite',retryAfter:retry};}
  if(response.status>=500)return {etat:'incertain'};
  if(!response.ok)return {etat:'erreur',status:response.status};
  try {const data=await response.json();if(!/^\d{17,20}$/.test(String(data.id)))return {etat:'incertain'};return {etat:'envoye',discordId:String(data.id)};} catch {return {etat:'incertain'};}
}
module.exports={preparer,livrer};
