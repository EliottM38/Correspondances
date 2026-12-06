// Connexion de gestion : mot de passe géré par Supabase Auth ; le mot de passe
// n'est jamais transmis à la fonction admin ni conservé par cette page.
window.creerConnexionGestion=async function creerConnexionGestion(cfg){
 if(!cfg?.url||!cfg?.key)throw Error('Connexion indisponible.');
 if(!window.supabase){
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/vendor/supabase/supabase-2.49.8.min.js';script.onload=resolve;script.onerror=()=>reject(Error('Connexion indisponible.'));document.head.appendChild(script)});
 }
 const client=window.supabase.createClient(cfg.url,cfg.key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:false,detectSessionInUrl:true,storage:window.sessionStorage,storageKey:'correspondances-admin-auth-pkce'}});
 const api=cfg.url+'/functions/v1/admin';
 async function demanderCode(facteur, nouveau){
  return await new Promise((resolve,reject)=>{
   const dialogue=document.createElement('dialog'), formulaire=document.createElement('form');
   formulaire.style.cssText='display:grid;gap:12px;max-width:360px;padding:20px';
   const titre=document.createElement('h2');titre.textContent=nouveau?'Configurer l’application d’authentification':'Vérification de sécurité';formulaire.appendChild(titre);
   if(nouveau){
    const texte=document.createElement('p');texte.textContent='Scannez ce code avec Google Authenticator ou une application compatible, puis saisissez le code à six chiffres.';formulaire.appendChild(texte);
    const image=document.createElement('img');image.alt='Code QR de configuration';image.width=200;image.height=200;
    if(typeof facteur.totp?.qr_code==='string' && facteur.totp.qr_code.startsWith('data:image/'))image.src=facteur.totp.qr_code;
    else if(typeof facteur.totp?.qr_code==='string' && facteur.totp.qr_code.startsWith('<svg'))image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(facteur.totp.qr_code);
    formulaire.appendChild(image);const secret=document.createElement('p');secret.textContent='Clé de configuration manuelle : '+String(facteur.totp?.secret||'');formulaire.appendChild(secret);
   }else{const texte=document.createElement('p');texte.textContent='Saisissez le code affiché dans votre application d’authentification.';formulaire.appendChild(texte)}
   const code=document.createElement('input');code.type='text';code.inputMode='numeric';code.autocomplete='one-time-code';code.pattern='[0-9]{6}';code.required=true;code.placeholder='Code à 6 chiffres';code.setAttribute('aria-label','Code à 6 chiffres');formulaire.appendChild(code);
   const erreur=document.createElement('p');erreur.setAttribute('role','alert');formulaire.appendChild(erreur);
   const valider=document.createElement('button');valider.type='submit';valider.textContent='Vérifier';formulaire.appendChild(valider);
   const annuler=document.createElement('button');annuler.type='button';annuler.textContent='Annuler';formulaire.appendChild(annuler);
   const fermer=()=>{dialogue.close();dialogue.remove()};annuler.onclick=()=>{fermer();reject(Error('Vérification annulée.'))};
   dialogue.addEventListener('cancel',e=>{e.preventDefault();annuler.click()});
   formulaire.onsubmit=async e=>{e.preventDefault();valider.disabled=true;erreur.textContent='';try{const {error}=await client.auth.mfa.challengeAndVerify({factorId:facteur.id,code:code.value.trim()});if(error)throw error;fermer();resolve()}catch{erreur.textContent='Code invalide ou expiré. Réessayez.';valider.disabled=false}};
   dialogue.appendChild(formulaire);document.body.appendChild(dialogue);dialogue.showModal();code.focus();
  });
 }
 async function assurerMfa(){
  if(cfg.adminMfa!==true)return;
  const niveau=await client.auth.mfa.getAuthenticatorAssuranceLevel();if(niveau.error)throw Error('Vérification de sécurité indisponible.');if(niveau.data.currentLevel==='aal2')return;
  const facteurs=await client.auth.mfa.listFactors();if(facteurs.error)throw Error('Vérification de sécurité indisponible.');
  let facteur=(facteurs.data.totp||[]).find(x=>x.status==='verified'), nouveau=false;
  if(!facteur){
   for(const ancien of (facteurs.data.all||[]).filter(x=>x.factor_type==='totp'&&x.status==='unverified')){const r=await client.auth.mfa.unenroll({factorId:ancien.id});if(r.error)throw Error('Configuration de sécurité indisponible.');}
   const r=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Correspondances admin',issuer:'Correspondances admin'});if(r.error||!r.data)throw Error('Configuration de sécurité indisponible.');facteur=r.data;nouveau=true;
  }
  await demanderCode(facteur,nouveau);
 }
 async function echanger(session){
  if(!session?.access_token)throw Error('Connexion expirée. Réessayez.');
  try{
   await assurerMfa();
   if(cfg.adminMfa===true){const actuelle=await client.auth.getSession();if(actuelle.error||!actuelle.data?.session)throw Error('Connexion expirée.');session=actuelle.data.session}
   const rep=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'auth_echanger'})});
   const data=await rep.json().catch(()=>({}));if(!rep.ok||typeof data.token!=='string')throw Error(data.erreur||'Connexion impossible.');
   return data.token;
  }finally{await client.auth.signOut({scope:'local'}).catch(()=>{})}
 }
 async function connecter(email,password){
  const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});if(error||!data?.session)throw Error('Adresse ou mot de passe incorrect, ou service indisponible.');
  const utilisateur=await client.auth.getUser();if(utilisateur.error||!utilisateur.data?.user){await client.auth.signOut({scope:'local'});throw Error('Connexion impossible.');}
  const identites=utilisateur.data.user.identities||[];
  if(identites.some(x=>x.provider==='discord'))return {token:await echanger(data.session)};
  const lien=await client.auth.linkIdentity({provider:'discord',options:{redirectTo:window.location.origin+'/espace-9xk4',skipBrowserRedirect:true}});
  if(lien.error||!lien.data?.url){await client.auth.signOut({scope:'local'});throw Error('Impossible de lier Discord. Vérifiez la configuration ou contactez l’administrateur.');}
  const cible=new URL(lien.data.url);if(cible.protocol!=='https:'||(cible.origin!==new URL(cfg.url).origin&&cible.origin!=='https://discord.com')){await client.auth.signOut({scope:'local'});throw Error('Liaison Discord indisponible.');}
  window.location.assign(cible.href);return {redirection:true};
 }
 async function reprendre(){
  const url=new URL(window.location.href);if(!url.searchParams.has('code'))return null;
  const {data,error}=await client.auth.getSession();if(error||!data?.session)throw Error('Liaison Discord impossible ou expirée. Réessayez.');
  return await echanger(data.session);
 }
 return {connecter,reprendre};
};
