// Rapprochements indicatifs uniquement : ne fusionne ni ne supprime aucun signalement.
const VIDES=new Set(['avec','dans','pour','mais','sans','sur','les','des','une','est','pas','app','application','depuis','quand','pourquoi']);
function mots(texte){return new Set(String(texte||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z0-9]{3,}/g)?.filter(x=>!VIDES.has(x))||[])}
function chercher(titre,bugs){
  const termes=mots(titre);if(!termes.size||!Array.isArray(bugs))return [];
  return bugs.map(b=>{const autres=mots(b.titre);let commun=0;for(const m of termes)if(autres.has(m))commun++;return {bug:b,commun,score:commun/Math.max(termes.size,autres.size,1)}})
    .filter(x=>x.commun>=1&&x.score>=0.25).sort((a,b)=>b.score-a.score||b.commun-a.commun).slice(0,5).map(x=>x.bug);
}
module.exports={chercher};
