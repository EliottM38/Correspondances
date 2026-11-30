const { createHmac, isIP } = (() => {
  const crypto = require('node:crypto');
  return { createHmac: crypto.createHmac, isIP: require('node:net').isIP };
})();

// Vercel remplace X-Forwarded-For par l'IP du client ; ne pas utiliser derrière un proxy non fiable.
module.exports = async (req, categorie, secondes, maximum) => {
  const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (!base || !key || !isIP(ip)) throw new Error('Limitation indisponible');
  const empreinte = createHmac('sha256', key).update(ip).digest('hex');
  const r = await fetch(base + '/rest/v1/rpc/site_rate_limit_consumer', {
    method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_cle: categorie + ':' + empreinte, p_secondes: secondes, p_max: maximum })
  });
  if (!r.ok) throw new Error('Limitation indisponible');
  const autorise = await r.json();
  if (typeof autorise !== 'boolean') throw new Error('Réponse invalide');
  return autorise;
};
