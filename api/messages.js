const limiter = require('./_rate-limit');
const { formater } = require('./_discord-formulaires');
const { destination } = require('./_discord-formulaires-prive');
const crypto = require('node:crypto');
// Messages du formulaire de contact, pour l'espace interne.
// Le jeton de session est vérifié auprès de la fonction « admin » existante (action « moi »).
// Variable à créer dans Vercel : SUPABASE_SERVICE_ROLE_KEY (secrète, jamais envoyée au navigateur).
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ erreur: 'Méthode non autorisée' }); return; }
  const b = typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : (req.body || {});
  if (b.action === 'signaler' || b.action === 'contact' || b.action === 'formulaire') {
    try {
      if (!await limiter(req, 'messages-minute', 60, 5) || !await limiter(req, 'messages-jour', 86400, 40))
        return res.status(429).json({ erreur: 'Trop de messages. Réessayez plus tard.' });
    } catch { return res.status(503).json({ erreur: 'Service temporairement indisponible.' }); }
    const email = String(b.email || '').trim().toLowerCase();
    let message = String(b.message || '').trim();
    let notificationDiscord = null;
    const contexte = String(b.contexte || '').trim().slice(0, 300);
    const types = ['Information incorrecte', 'Information manquante', 'Modification d’une information', 'Bug de l’application'];
    let type = b.type == null ? 'Un bug' : String(b.type);
    if (b.action === 'signaler' && b.type != null && !types.includes(type)) return res.status(400).json({ erreur: 'Type de signalement invalide.' });
    if (b.action === 'contact') type = ['Une question','Une idée','Un bug','Autre'].includes(b.type) ? b.type : 'Contact';
    if (b.action === 'formulaire') {
      if (!/^[a-z0-9-]{1,50}$/.test(String(b.formulaire || '')) || !Array.isArray(b.reponses)) return res.status(400).json({ erreur: 'Formulaire invalide.' });
      const api = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), key = process.env.SUPABASE_ANON_KEY || '';
      try {
        const r = await fetch(api + '/rest/v1/site_content?select=value&key=eq.' + encodeURIComponent('formulaire.' + b.formulaire), { headers: { apikey: key, Authorization: 'Bearer ' + key } });
        const rows = await r.json(); const f = JSON.parse(rows?.[0]?.value || '{}');
        if (!r.ok || f.actif !== true || !Array.isArray(f.questions) || !f.questions.length || f.questions.length > 20 || b.reponses.length !== f.questions.length) throw Error();
        const canal = b.canal === 'app' ? 'app' : 'site';
        if (f.canal && f.canal !== 'les-deux' && f.canal !== canal) throw Error();
        const visibles=[];
        const champsDiscord = [];
        const lignes = f.questions.map((q,i)=>{
          if(q.condition){const j=f.questions.findIndex((x,k)=>k<i&&x.qid===q.condition.question);visibles[i]=j>=0&&visibles[j]&&b.reponses[j]===q.condition.valeur;}else visibles[i]=true;
          if(!visibles[i]) return null;
          const valeur=b.reponses[i], multiple=q.type==='multiple';
          if (multiple && !Array.isArray(valeur)) throw Error();
          if (!multiple && typeof valeur !== 'string') throw Error();
          const liste=multiple?valeur.map(x=>String(x).trim()):[valeur.trim()];
          if (liste.length>20 || liste.some(x=>x.length>500)) throw Error();
          const rempli=liste.some(Boolean); if (q.requis!==false && !rempli) throw Error();
          if (rempli && ['choix','multiple','liste'].includes(q.type) && liste.some(x=>!(q.options||[]).includes(x))) throw Error();
          if (rempli && q.type==='etoiles' && !/^[1-5]$/.test(liste[0])) throw Error();
          if (rempli && q.type==='echelle' && !/^(10|[0-9])$/.test(liste[0])) throw Error();
          if (rempli && q.type==='nombre' && !Number.isFinite(Number(liste[0]))) throw Error();
          if (rempli && q.type==='date' && !/^\d{4}-\d{2}-\d{2}$/.test(liste[0])) throw Error();
          if (rempli && q.type==='email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(liste[0])) throw Error();
          const question=String(q.titre||'').slice(0,160), reponse=rempli?liste.join(', '):'Non renseigné';
          champsDiscord.push({question,reponse});
          return (i+1)+'. '+question+'\n'+reponse;
        });
        type = 'Formulaire · ' + String(f.titre || '').slice(0,120); message = lignes.filter(Boolean).join('\n\n');
        if (f.discord_reponses === true) notificationDiscord = formater({titre:String(f.titre || '').slice(0,120),reponses:champsDiscord,date:new Date().toISOString()});
      } catch { return res.status(400).json({ erreur: 'Formulaire indisponible ou réponses incomplètes.' }); }
    }
    const appareil = type === 'Bug de l’application' ? String(b.appareil || '').trim().slice(0, 160) : '';
    const versionApp = type === 'Bug de l’application' ? String(b.versionApp || '').trim().slice(0, 40) : '';
    const technique = [appareil && 'Appareil : ' + appareil, versionApp && 'Version de l’application : ' + versionApp].filter(Boolean).join('\n');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || message.length < (b.action === 'formulaire' ? 1 : 10) || message.length > (b.action === 'formulaire' ? 14000 : 3500) || b.accord !== true)
      return res.status(400).json({ erreur: 'Vérifiez votre adresse, votre message et votre accord.' });
    const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!base || !key) return res.status(503).json({ erreur: 'Service temporairement indisponible.' });
    try {
      const messageComplet='[' + type + ']\n' + (contexte ? 'Fiche concernée : ' + contexte + '\n\n' : '') + message + (technique ? '\n\n' + technique : '');
      if(notificationDiscord && process.env.FORM_DISCORD_QUEUE_READY==='true'){
        const id=b.submission_id==null?crypto.randomUUID():String(b.submission_id);
        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return res.status(400).json({erreur:'Identifiant invalide.'});
        const saved=await fetch(base+'/rest/v1/rpc/formulaire_enregistrer',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({p_id:id,p_email:email,p_message:messageComplet,p_notifications:notificationDiscord}),signal:AbortSignal.timeout(8000)});
        if(!saved.ok)return res.status(502).json({erreur:'Envoi impossible. Réessayez plus tard.'});
        return res.status(200).json({ok:true});
      }
      const r = await fetch(base + '/rest/v1/contact_messages', { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ nom: b.action === 'contact' ? String(b.nom || '').trim().slice(0, 80) : '', email, message: messageComplet }) });
      if (!r.ok) return res.status(502).json({ erreur: 'Envoi impossible. Réessayez plus tard.' });
      if (notificationDiscord) {
        // Le formulaire reste enregistré même si Discord est indisponible.
        try {
          const url = await destination();
          for (const payload of notificationDiscord) {
            const rep = await fetch(url, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(5000)});
            if (!rep.ok) throw new Error('Envoi Discord impossible');
          }
        } catch { console.error('Notification de formulaire Discord non envoyée : réponse conservée dans la messagerie.'); }
      }
      return res.status(200).json({ ok: true });
    } catch { return res.status(502).json({ erreur: 'Envoi impossible. Réessayez plus tard.' }); }
  }
  const base = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const sk = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !sk) { res.status(500).json({ erreur: 'Variable SUPABASE_SERVICE_ROLE_KEY manquante dans Vercel.' }); return; }
  const auth = req.headers.authorization || '';
  if (!/^Bearer \S+$/.test(auth)) { res.status(401).json({ erreur: 'Non connecté' }); return; }
  let me;
  try {
    const r = await fetch(base + '/functions/v1/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth, apikey: process.env.SUPABASE_ANON_KEY || '' }, body: JSON.stringify({ action: 'moi' }) });
    if (r.status===401 || r.status===403) { res.status(401).json({ erreur: 'Session expirée' }); return; }
    if (!r.ok) { res.status(503).json({ erreur: 'Vérification des droits temporairement indisponible.' }); return; }
    me = await r.json();
  } catch (e) { res.status(502).json({ erreur: 'Vérification impossible' }); return; }
  if (!['proprietaire', 'administrateur'].includes(me.role)) { res.status(403).json({ erreur: 'Accès réservé aux administrateurs.' }); return; }
  const mod = ['proprietaire', 'administrateur', 'moderateur'].includes(me.role);
  const H = { apikey: sk, Authorization: 'Bearer ' + sk, 'Content-Type': 'application/json' };
  const T = base + '/rest/v1/contact_messages';
  try {
    if (b.action === 'lire') {
      const avant = b.avant == null ? null : Number(b.avant);
      if (avant !== null && (!Number.isSafeInteger(avant) || avant < 1)) return res.status(400).json({ erreur: 'Page invalide.' });
      const r = await fetch(T + '?select=*&order=id.desc&limit=101' + (avant === null ? '' : '&id=lt.' + avant), { headers: H });
      if (!r.ok) throw new Error('Lecture des messages impossible.');
      const messages = await r.json();
      const suite = messages.length > 100;
      res.status(200).json({ messages: messages.slice(0, 100), suite });
    } else if (b.action === 'lu' && Number.isInteger(+b.id) && me.role !== 'lecture') {
      const r = await fetch(T + '?id=eq.' + (+b.id), { method: 'PATCH', headers: H, body: JSON.stringify({ lu: b.lu !== false }) });
      if (!r.ok) throw new Error('Modification du message impossible.');
      res.status(200).json({ ok: true });
    } else if (b.action === 'supprimer' && Number.isInteger(+b.id) && mod) {
      const r = await fetch(T + '?id=eq.' + (+b.id), { method: 'DELETE', headers: H });
      if (!r.ok) throw new Error('Suppression du message impossible.');
      res.status(200).json({ ok: true });
    } else res.status(403).json({ erreur: 'Action non autorisée' });
  } catch (e) { res.status(500).json({ erreur: e.message || 'Erreur' }); }
};
