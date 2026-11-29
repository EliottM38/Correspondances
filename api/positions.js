// Coordonnées WGS84 publiques, indépendantes du moteur de carte iOS ou Android.
const { get } = require('./_sb');
module.exports = async (req, res) => {
  if (req.method === 'POST') {
    res.setHeader('Cache-Control', 'no-store');
    const auth = req.headers.authorization || '', base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
    if (!/^Bearer \S+$/.test(auth)) return res.status(401).json({ erreur: 'Non connecté.' });
    try {
      const me = await fetch(base + '/functions/v1/admin', {method:'POST',headers:{'Content-Type':'application/json',Authorization:auth,apikey:process.env.SUPABASE_ANON_KEY||''},body:JSON.stringify({action:'moi'})});
      if (!me.ok) return res.status(401).json({ erreur: 'Session expirée.' });
      const identite=await me.json();
      if (!['proprietaire','administrateur','moderateur'].includes(identite.role)) return res.status(403).json({ erreur: 'Accès réservé à l’équipe de modération.' });
      const b=typeof req.body==='string'?JSON.parse(req.body||'{}'):(req.body||{}), lat=Number(b.lat),lon=Number(b.lon),rayon=Math.min(30000,Math.max(1000,Number(b.rayon)||10000));
      if (!Number.isFinite(lat)||!Number.isFinite(lon)||lat<41||lat>52||lon< -6||lon>10) return res.status(400).json({erreur:'Zone invalide.'});
      const r=await fetch(base+'/functions/v1/partage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'vehicules_proches_v2',p_lat:lat,p_lon:lon,p_rayon:rayon})});
      if(!r.ok) return res.status(502).json({erreur:'Véhicules momentanément indisponibles.'});
      const donnees=await r.json(); return res.status(200).json({vehicules:Array.isArray(donnees)?donnees:[]});
    } catch {return res.status(502).json({erreur:'Carte momentanément indisponible.'});}
  }
  if (req.method !== 'GET') return res.status(405).json({ erreur: 'Méthode non autorisée' });
  try {
    const rows = await get('site_content?select=key,value&key=like.app.*&limit=10000');
    const positions = {};
    for (const row of rows) {
      const m = /^app\.(arret|parking|agence)\.([A-Za-z0-9_:-]{1,100})$/.exec(row.key || '');
      if (!m || !row.value) continue;
      try {
        const v = JSON.parse(row.value);
        if (Number.isFinite(v.latitude) && Number.isFinite(v.longitude) && Math.abs(v.latitude) <= 90 && Math.abs(v.longitude) <= 180) {
          positions[`${m[1]}|${m[2]}`] = { latitude: v.latitude, longitude: v.longitude };
        }
      } catch { /* une fiche invalide ne masque pas les autres */ }
    }
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    return res.status(200).json(positions);
  } catch { return res.status(502).json({ erreur: 'Positions indisponibles' }); }
};
