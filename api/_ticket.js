// Accès au ticket par un lien personnel : seuls les condensats sont stockés en base.
const crypto = require('node:crypto');
const limiter = require('./_rate-limit');
module.exports = async function ticket(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method !== 'POST') return res.status(405).json({ erreur: 'Méthode non autorisée.' });
  const auth = req.headers.authorization || '';
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(auth);
  if (!match) return res.status(401).json({ erreur: 'Accès au ticket invalide ou expiré.' });
  try { if (!await limiter(req, 'ticket-minute', 60, 30)) return res.status(429).json({ erreur: 'Trop de demandes.' }); }
  catch { return res.status(503).json({ erreur: 'Service temporairement indisponible.' }); }
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return res.status(503).json({ erreur: 'Service temporairement indisponible.' });
  const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  const hash=crypto.createHash('sha256').update(match[1],'ascii').digest('hex');
  try {
    const r=await fetch(base+'/rest/v1/support_jetons?select=ticket_id,participant_id,expire_a,revoque_a&empreinte=eq.'+hash+'&limit=1',{headers});
    if (!r.ok) throw Error('lookup');
    const token=(await r.json())[0];
    if (!token || token.revoque_a || !Number.isFinite(Date.parse(token.expire_a)) || Date.parse(token.expire_a)<=Date.now()) return res.status(401).json({ erreur: 'Accès au ticket invalide ou expiré.' });
    const id=token.ticket_id;
    if (typeof id!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw Error('id');
    if (token.participant_id) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token.participant_id)) throw Error('participant');
      const p=await fetch(base+'/rest/v1/support_participants?select=statut&id=eq.'+token.participant_id+'&ticket_id=eq.'+id+'&limit=1',{headers});
      if (!p.ok) throw Error('participant');
      if ((await p.json())[0]?.statut !== 'accepte') return res.status(401).json({ erreur:'Accès au ticket invalide ou expiré.' });
    }
    const t=await fetch(base+'/rest/v1/support_tickets?select=statut,cree_a&id=eq.'+id+'&limit=1',{headers});
    if (!t.ok) throw Error('ticket');
    const ticket=(await t.json())[0];
    if (!ticket) return res.status(401).json({ erreur: 'Accès au ticket invalide ou expiré.' });
    const body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{});
    if (body.action==='lire') {
      const m=await fetch(base+'/rest/v1/rpc/support_lire_par_jeton',{method:'POST',headers,body:JSON.stringify({p_empreinte:hash})});
      if (!m.ok) throw Error('messages');
      const lecture=await m.json();if(!lecture||!lecture.ticket||!Array.isArray(lecture.messages))throw Error('messages');
      return res.status(200).json({ ticket:lecture.ticket, messages:lecture.messages, reponses_disponibles:process.env.SUPPORT_REPLIES_READY === 'true' });
    }
    if (body.action==='piece') {
      if(process.env.SUPPORT_IMAGES_READY!=='true'||typeof body.message_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.message_id))return res.status(400).json({erreur:'Image indisponible.'});
      const m=await fetch(base+'/rest/v1/support_messages?select=id&id=eq.'+body.message_id+'&ticket_id=eq.'+id+'&limit=1',{headers});if(!m.ok)throw Error('message');if(!(await m.json()).length)return res.status(404).json({erreur:'Image introuvable.'});
      const r=await fetch(base+'/rest/v1/rpc/support_piece_lire_par_message',{method:'POST',headers,body:JSON.stringify({p_message_id:body.message_id})});if(!r.ok)throw Error('image');const image=await r.json();if(!image)return res.status(404).json({erreur:'Image introuvable.'});return res.status(200).json(image);
    }
    if (body.action==='repondre') {
      if (ticket.statut==='ferme') return res.status(409).json({ erreur:'Ce ticket est fermé.' });
      if (typeof body.message!=='string' || !body.message.trim() || body.message.trim().length>3500) return res.status(400).json({ erreur:'Message invalide.' });
      // Garder fermé tant que la base, la file et le traitement Discord ne sont pas déployés et vérifiés.
      if (process.env.SUPPORT_REPLIES_READY !== 'true') return res.status(503).json({ erreur:'Les réponses ne sont pas encore disponibles.' });
      if (typeof body.message_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.message_id)) return res.status(400).json({erreur:'Identifiant de message invalide.'});
      const saved=await fetch(base+'/rest/v1/rpc/support_repondre_par_jeton',{method:'POST',headers,body:JSON.stringify({p_empreinte:hash,p_message_id:body.message_id,p_corps:body.message.trim()})});
      if (!saved.ok) throw Error('reply');
      return res.status(202).json({ ok:true, livraison:'en_attente' });
    }
    return res.status(400).json({ erreur:'Action inconnue.' });
  } catch { return res.status(503).json({ erreur:'Service temporairement indisponible.' }); }
};
