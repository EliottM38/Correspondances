// Préparation de l'e-mail transactionnel ; n'envoie aucun message.
function preparerEmail({adresse,expediteur,origine,secret,type='proprietaire'}) {
  if(typeof adresse!=='string'||adresse.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse))throw new Error('Adresse invalide');
  if(typeof expediteur!=='string'||expediteur.length>254||/[\r\n]/.test(expediteur)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(expediteur))throw new Error('Expéditeur invalide');
  if(typeof secret!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(secret))throw new Error('Lien invalide');
  if(!['proprietaire','invitation'].includes(type))throw new Error('Type invalide');
  const url=new URL(origine);
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw new Error('Adresse du site invalide');
  const lien=url.origin+(type==='invitation'?'/invitation-ticket.html#':'/suivi-ticket.html#')+secret;
  const intro=type==='invitation'?"L’équipe Correspondances vous invite à une conversation privée. Vous pourrez choisir d’accepter en ouvrant ce lien :":"Vous pouvez consulter votre demande et échanger avec notre équipe grâce à ce lien personnel :";
  return {from:expediteur,to:[adresse],subject:type==='invitation'?'Invitation à une conversation Correspondances':'Suivi de votre demande Correspondances',text:'Bonjour,\n\n'+intro+'\n\n'+lien+'\n\nCe lien est personnel et valable sept jours. Ne le partagez pas. Si vous ne souhaitez pas donner suite, ignorez cet e-mail.\n\nL’équipe Correspondances'};
}
module.exports={preparerEmail};
