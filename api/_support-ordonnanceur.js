// Point d'entrée unique pour un ordonnanceur externe ou Vercel Cron.
// Aucun contenu des tickets ni secret n'est retourné ou journalisé.
const crypto=require('node:crypto');
const workers=[['salons',require('./_support-salons')],['archives',require('./_support-archives')],['forums',require('./_support-forums')],['livraisons',require('./_support-livraisons')],['reception',require('./_support-reception')],['presentation',require('./_discord-presentation')],['suggestions',require('./_suggestions-discord')],['formulaires',require('./_formulaires-livraisons')],['emails',require('./_support-emails')]];
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({erreur:'Méthode non autorisée.'});
 if(!autorise(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
 if(process.env.SUPPORT_WORKERS_READY!=='true'||!process.env.SUPPORT_CRON_SECRET||process.env.SUPPORT_CRON_SECRET.length<32)return res.status(503).json({erreur:'Synchronisation non activée.'});
 const executer=async ([nom,worker])=>{
  let statut=500,details;const reponse={setHeader(){},status(s){statut=s;return this},json(d){details=d;return this}};
  try{await worker({method:'POST',headers:{authorization:'Bearer '+process.env.SUPPORT_CRON_SECRET}},reponse)}catch{statut=500}
  return [nom,statut>=200&&statut<300?'ok':'erreur',nom==='archives'&&statut===200?details:undefined];
 };
 // Les livraisons ne peuvent cibler un salon qu'après son enregistrement.
 const salons=await executer(workers[0]);
 const executions=[salons,...await Promise.all(workers.slice(1).map(executer))];
 const resultats=Object.fromEntries(executions.map(([nom,etat])=>[nom,etat])),echec=executions.some(([,etat])=>etat==='erreur');
 const archives=executions.find(([nom])=>nom==='archives')?.[2];
 return res.status(echec?503:200).json({resultats,archives});
};
