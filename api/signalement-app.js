// Même boîte de réception que le formulaire de contact, sans clé privilégiée dans l'app.
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée.' });
  const b = typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : (req.body || {});
  const email = String(b.email || '').trim().toLowerCase();
  const message = String(b.message || '').trim();
  const contexte = String(b.contexte || '').trim().slice(0, 300);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || message.length < 10 || message.length > 3500 || b.accord !== true)
    return res.status(400).json({ erreur: 'Vérifiez votre adresse, votre message et votre accord.' });
  const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) return res.status(503).json({ erreur: 'Service temporairement indisponible.' });
  try {
    const r = await fetch(base + '/rest/v1/messages', { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ nom: '', email, sujet: 'Un bug', message: (contexte ? 'Fiche concernée : ' + contexte + '\n\n' : '') + message }) });
    if (!r.ok) return res.status(502).json({ erreur: 'Envoi impossible. Réessayez plus tard.' });
    return res.status(200).json({ ok: true });
  } catch { return res.status(502).json({ erreur: 'Envoi impossible. Réessayez plus tard.' }); }
};
