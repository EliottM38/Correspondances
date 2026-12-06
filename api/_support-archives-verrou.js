// Bail court partagé entre instances : le processus Vercel est limité à 60 s.
const crypto=require('node:crypto');
async function prendre({base,headers,envoyer=fetch}){
 const racine=base+'/rest/v1/discord_config',cle='support_archives_verrou';
 const init=await envoyer(racine+'?on_conflict=cle',{method:'POST',headers:{...headers,Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({cle,valeur:'libre'}),signal:AbortSignal.timeout(8000)});
 if(!init.ok)throw Error('initialisation verrou');
 const lire=await envoyer(racine+'?'+new URLSearchParams({select:'valeur',cle:'eq.'+cle,limit:'1'}),{headers,signal:AbortSignal.timeout(8000)});
 if(!lire.ok)throw Error('lecture verrou');const lignes=await lire.json(),avant=lignes?.[0]?.valeur;
 if(typeof avant!=='string')throw Error('verrou absent');
 const match=/^verrou:([0-9a-f-]{36}):(\d+)$/.exec(avant);
 if(avant!=='libre'&&(!match||Number(match[2])>Date.now()))return null;
 const valeur='verrou:'+crypto.randomUUID()+':'+(Date.now()+180000);
 async function remplacer(attendu,nouveau){
  const query=new URLSearchParams({cle:'eq.'+cle,valeur:'eq.'+attendu,select:'cle'});
  const r=await envoyer(racine+'?'+query,{method:'PATCH',headers:{...headers,Prefer:'return=representation'},body:JSON.stringify({valeur:nouveau}),signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('mise à jour verrou');const rows=await r.json();return Array.isArray(rows)&&rows.length===1;
 }
 if(!await remplacer(avant,valeur))return null;
 return async()=>{await remplacer(valeur,'libre')};
}
module.exports={prendre};
