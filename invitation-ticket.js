(()=>{
 const raw=location.hash.slice(1);history.replaceState(null,'',location.pathname);let secret='';
 try{if(/^[A-Za-z0-9_-]{43}$/.test(raw)){sessionStorage.setItem('invitation_ticket_secret',raw);secret=raw}else if(!raw)secret=sessionStorage.getItem('invitation_ticket_secret')||''}catch{secret=raw}
 const bouton=document.querySelector('#accepter'),etat=document.querySelector('#etat');
 if(!/^[A-Za-z0-9_-]{43}$/.test(secret)){bouton.disabled=true;etat.textContent='Ce lien est invalide ou expiré.';return}
 bouton.onclick=async()=>{bouton.disabled=true;etat.textContent='Validation…';try{
  const r=await fetch('/api/ticket-invitation',{method:'POST',headers:{Authorization:'Bearer '+secret},cache:'no-store'});if(!r.ok)throw Error();
  try{sessionStorage.setItem('suivi_ticket_secret',secret);sessionStorage.removeItem('invitation_ticket_secret');location.assign('/suivi-ticket.html')}
  catch{location.assign('/suivi-ticket.html#'+secret)}
 }catch{etat.textContent='Invitation indisponible. Vérifiez le lien ou réessayez plus tard.';bouton.disabled=false}};
})();
