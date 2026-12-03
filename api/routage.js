// Point d'entrée partagé : les contrôles d'accès restent dans chaque fonction.
const routes={
 'robots':require('./_robots'),
 'sitemap':require('./_sitemap'),
 'ticket':require('./_ticket'),
 'ticket-invitation':require('./_ticket-invitation'),
 'bugs-publics':require('./_bugs-publics'),
 'support-equipe':require('./_support-equipe'),
 'support-ordonnanceur':require('./_support-ordonnanceur'),
};
module.exports=(req,res)=>{
 const nom=req.query?.__route;
 if(typeof nom!=='string'||!Object.hasOwn(routes,nom))return res.status(404).json({erreur:'Route introuvable.'});
 return routes[nom](req,res);
};
