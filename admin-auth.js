// La vérification à deux facteurs est effectuée par Supabase avant l'échange du jeton.
window.creerConnexionGestion=async function creerConnexionGestion(cfg){
 if(!cfg?.url||!cfg?.key)throw Error('Connexion indisponible.');
 if(!window.supabase){
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/vendor/supabase/supabase-2.49.8.min.js';script.onload=resolve;script.onerror=()=>reject(Error('Connexion indisponible.'));document.head.appendChild(script)});
 }
 const client=window.supabase.createClient(cfg.url,cfg.key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:false,detectSessionInUrl:true,storage:window.sessionStorage,storageKey:'correspondances-admin-auth-pkce'}});
 const api=cfg.url+'/functions/v1/admin';
 let facteur=null;
 async function echanger(session){
  if(!session?.access_token)throw Error('Connexion expirée. Réessayez.');
  try{
   const rep=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'auth_echanger'})});
   const data=await rep.json().catch(()=>({}));if(!rep.ok||typeof data.token!=='string')throw Error(data.erreur||'Connexion impossible.');
   return {token:data.token};
  }finally{await client.auth.signOut({scope:'local'}).catch(()=>{})}
 }
 async function continuer(){
  const assurance=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(assurance.error||!assurance.data)throw Error('Impossible de vérifier la sécurité du compte. Réessayez.');
  if(assurance.data.nextLevel==='aal2'&&assurance.data.currentLevel!=='aal2'){
   const facteurs=await client.auth.mfa.listFactors();
   if(facteurs.error)throw Error('Impossible de vérifier les méthodes de connexion. Réessayez.');
   const totp=(facteurs.data?.totp||[]).find(f=>f.status==='verified');
   if(!totp)throw Error('Aucune application d’authentification disponible pour ce compte.');
   facteur=totp.id;return {mfa:true};
  }
  facteur=null;
  const utilisateur=await client.auth.getUser();if(utilisateur.error||!utilisateur.data?.user)throw Error('Connexion impossible.');
  if((utilisateur.data.user.identities||[]).some(x=>x.provider==='discord')){
   const session=await client.auth.getSession();if(session.error)throw Error('Connexion expirée. Réessayez.');
   return echanger(session.data.session);
  }
  const lien=await client.auth.linkIdentity({provider:'discord',options:{redirectTo:window.location.origin+'/espace-9xk4',skipBrowserRedirect:true}});
  if(lien.error||!lien.data?.url)throw Error('Impossible de lier Discord. Vérifiez la configuration ou contactez l’administrateur.');
  const cible=new URL(lien.data.url);if(cible.protocol!=='https:'||(cible.origin!==new URL(cfg.url).origin&&cible.origin!=='https://discord.com'))throw Error('Liaison Discord indisponible.');
  window.location.assign(cible.href);return {redirection:true};
 }
 async function connecter(email,password){
  facteur=null;
  const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});if(error||!data?.session)throw Error('Adresse ou mot de passe incorrect, ou service indisponible.');
  return continuer();
 }
 async function verifierCode(code){
  if(!facteur)throw Error('La vérification a expiré. Reconnectez-vous.');
  if(!/^\d{6}$/.test(code))throw Error('Saisissez le code à 6 chiffres de votre application.');
  const {error}=await client.auth.mfa.challengeAndVerify({factorId:facteur,code});
  if(error)throw Error('Code incorrect ou expiré. Réessayez avec un nouveau code.');
  return continuer();
 }
 async function annuler(){facteur=null;await client.auth.signOut({scope:'local'}).catch(()=>{})}
 async function reprendre(){
  const url=new URL(window.location.href);if(!url.searchParams.has('code'))return null;
  const {data,error}=await client.auth.getSession();if(error||!data?.session)throw Error('Liaison Discord impossible ou expirée. Réessayez.');
  history.replaceState(null,'',url.pathname+url.hash);return continuer();
 }
 return {connecter,verifierCode,annuler,reprendre};
};
