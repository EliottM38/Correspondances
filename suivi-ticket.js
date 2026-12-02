(()=>{
 const etat=document.querySelector('#etat'),liste=document.querySelector('#conversation');
 const raw=location.hash.slice(1);history.replaceState(null,'',location.pathname);let secret='';
 try{if(/^[A-Za-z0-9_-]{43}$/.test(raw)){sessionStorage.setItem('suivi_ticket_secret',raw);secret=raw}else if(!raw)secret=sessionStorage.getItem('suivi_ticket_secret')||''}catch{secret=raw}
 if(!/^[A-Za-z0-9_-]{43}$/.test(secret)){etat.textContent='Ce lien est invalide. Ouvrez le dernier lien reçu par e-mail.';return}
 let configure=false,termine=false,chargement=false;
 function afficherMessage(message){
  const article=document.createElement('article'),titre=document.createElement('h2'),contenu=document.createElement('p'),date=document.createElement('time');
  titre.textContent=message.origine==='usager'?'Vous':message.origine==='systeme'?'Information':'Équipe Correspondances';
  contenu.textContent=message.corps;contenu.style.whiteSpace='pre-wrap';const d=new Date(message.cree_a);if(!Number.isNaN(d.getTime())){date.dateTime=d.toISOString();date.textContent=d.toLocaleString('fr-FR')}
  article.append(titre,date,contenu);liste.append(article);
 }
 function configurerFormulaire(){
  if(configure)return;configure=true;const form=document.querySelector('#repondre'),input=document.querySelector('#message'),note=document.querySelector('#envoi-etat'),button=form.querySelector('button');let demandeId='',texteEnCours='';
  form.addEventListener('submit',async e=>{e.preventDefault();const texte=input.value.trim();if(!texte||texte.length>3500)return;
   if(!demandeId||texte!==texteEnCours){demandeId=crypto.randomUUID();texteEnCours=texte}button.disabled=true;note.textContent='Envoi…';
   try{const r=await fetch('/api/ticket',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify({action:'repondre',message:texte,message_id:demandeId}),cache:'no-store'});if(!r.ok)throw Error();
    afficherMessage({origine:'usager',corps:texte,cree_a:new Date().toISOString()});input.value='';demandeId='';texteEnCours='';note.textContent='Message enregistré. Sa transmission à l’équipe est en cours.';
   }catch{note.textContent='Envoi impossible. Vous pouvez réessayer.'}finally{button.disabled=false}
  });
 }
 async function charger(){
  if(chargement||termine)return;chargement=true;
  try{
   const r=await fetch('/api/ticket',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify({action:'lire'}),cache:'no-store'});
   if(r.status===401){try{sessionStorage.removeItem('suivi_ticket_secret')}catch{}termine=true;throw Error('Ce lien a expiré ou a été révoqué. Demandez un nouveau lien à l’équipe.')}
   if(!r.ok)throw Error('Impossible de charger votre demande. Réessayez plus tard.');const data=await r.json();
   etat.textContent='Statut : '+({'ouvert':'ouvert','pris_en_charge':'pris en charge','attente':'en attente','resolu':'résolu','ferme':'fermé'}[data.ticket.statut]||'en cours');
   if(typeof liste.replaceChildren==='function')liste.replaceChildren();else liste.textContent='';
   (Array.isArray(data.messages)?data.messages:[]).forEach(afficherMessage);
   const disponible=data.reponses_disponibles&&data.ticket.statut!=='ferme';document.querySelector('#indisponible').hidden=!!disponible;
   if(disponible){configurerFormulaire();document.querySelector('#repondre').hidden=false}else if(configure)document.querySelector('#repondre').hidden=true;
  }catch(e){etat.textContent=e.message||'Impossible de charger votre demande.'}finally{chargement=false}
 }
 charger();if(typeof setInterval==='function')setInterval(()=>{if(!document.hidden&&!termine)charger()},20000);
})();
