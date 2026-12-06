(()=>{
 const etat=document.querySelector('#etat'),liste=document.querySelector('#conversation');
 const raw=location.hash.slice(1);history.replaceState(null,'',location.pathname);let secret='';
 try{if(/^[A-Za-z0-9_-]{43}$/.test(raw)){sessionStorage.setItem('suivi_ticket_secret',raw);secret=raw}else if(!raw)secret=sessionStorage.getItem('suivi_ticket_secret')||''}catch{secret=raw}
 if(!/^[A-Za-z0-9_-]{43}$/.test(secret)){etat.textContent='Ce lien est invalide. Ouvrez le dernier lien reçu par e-mail.';return}
 let configure=false,termine=false,chargement=false,reponsesDisponibles=false;
 const questionPrefix="[QUESTION OUI/NON] ";
 function afficherMessage(message){
  const article=document.createElement('article'),titre=document.createElement('h2'),contenu=document.createElement('p'),date=document.createElement('time');
  titre.textContent=message.origine==='usager'?'Vous':message.origine==='systeme'?'Information':'Équipe Correspondances';
  const question=message.origine!=='usager'&&typeof message.corps==='string'&&message.corps.startsWith(questionPrefix)?message.corps.slice(questionPrefix.length):null;
  contenu.textContent=question===null?message.corps:question;contenu.style.whiteSpace='pre-wrap';const d=new Date(message.cree_a);if(!Number.isNaN(d.getTime())){date.dateTime=d.toISOString();date.textContent=d.toLocaleString('fr-FR')}
  article.append(titre,date,contenu);
  if(question!==null&&reponsesDisponibles){
   const actions=document.createElement('div'),statut=document.createElement('p');statut.setAttribute('role','status');let tentative='',identifiant='';
   for(const choix of ['Oui','Non']){const bouton=document.createElement('button');bouton.type='button';bouton.textContent=choix;bouton.onclick=async()=>{
    const texte=choix+' — '+question;if(tentative!==texte){tentative=texte;identifiant=crypto.randomUUID()}
    for(const b of actions.children)b.disabled=true;statut.textContent='Envoi…';
    try{const r=await fetch('/api/ticket',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify({action:'repondre',message:texte,message_id:identifiant}),cache:'no-store'});if(!r.ok)throw Error();statut.textContent='Réponse enregistrée.';await charger()}
    catch{statut.textContent='Envoi impossible. Vous pouvez réessayer.';for(const b of actions.children)b.disabled=false}
   };actions.append(bouton)}article.append(actions,statut);
  }
  if(message.piece&&/^[0-9a-f-]{36}$/i.test(message.id||'')){const b=document.createElement('button');b.type='button';b.textContent='Afficher l’image';b.onclick=async()=>{b.disabled=true;try{const r=await fetch('/api/ticket',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},body:JSON.stringify({action:'piece',message_id:message.id}),cache:'no-store'});if(!r.ok)throw Error();const p=await r.json();if(!['image/jpeg','image/png'].includes(p.type)||typeof p.image!=='string')throw Error();const img=document.createElement('img');img.alt='Image jointe';img.style.maxWidth='100%';img.src='data:'+p.type+';base64,'+p.image.replace(/\s/g,'');article.append(img);b.hidden=true}catch{b.textContent='Image indisponible, réessayer'}finally{b.disabled=false}};article.append(b)}liste.append(article);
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
   etat.textContent='Statut : '+({'ouvert':'ouvert','pris_en_charge':'pris en charge','attente':'en attente','resolu':'résolu','refuse':'refusé','ferme':'fermé'}[data.ticket.statut]||'en cours');
   if(typeof liste.replaceChildren==='function')liste.replaceChildren();else liste.textContent='';
   const disponible=data.reponses_disponibles&&data.ticket.statut!=='ferme'&&data.ticket.statut!=='resolu';reponsesDisponibles=!!disponible;
   (Array.isArray(data.messages)?data.messages:[]).forEach(afficherMessage);document.querySelector('#indisponible').hidden=!!disponible;
   if(disponible){configurerFormulaire();document.querySelector('#repondre').hidden=false}else if(configure)document.querySelector('#repondre').hidden=true;
  }catch(e){etat.textContent=e.message||'Impossible de charger votre demande.'}finally{chargement=false}
 }
 charger();if(typeof setInterval==='function')setInterval(()=>{if(!document.hidden&&!termine)charger()},20000);
})();
