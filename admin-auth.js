// Connexion de gestion : mot de passe géré par Supabase Auth ; le mot de passe
// n'est jamais transmis à la fonction admin ni conservé par cette page.
window.creerConnexionGestion=async function creerConnexionGestion(cfg){
 if(!cfg?.url||!cfg?.key)throw Error('Connexion indisponible.');
 if(!window.supabase){
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/vendor/supabase/supabase-2.49.8.min.js';script.onload=resolve;script.onerror=()=>reject(Error('Connexion indisponible.'));document.head.appendChild(script)});
 }
 const client=window.supabase.createClient(cfg.url,cfg.key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:false,detectSessionInUrl:true,storage:window.sessionStorage,storageKey:'correspondances-admin-auth-pkce'}});
 const api=cfg.url+'/functions/v1/admin';
 async function echanger(session){
  if(!session?.access_token)throw Error('Connexion expirée. Réessayez.');
  try{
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
