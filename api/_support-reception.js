// Récupération périodique des seuls salons de ticket connus. Les messages ne sont pas journalisés.
const crypto=require('node:crypto');
const traiter=require('./_support-discord');
const {verifier}=require('./_discord-canal-prive');
const ID=/^\d{17,20}$/;
function autorise(auth,secret){if(typeof secret!=='string'||secret.length<32||typeof auth!=='string')return false;const a=Buffer.from(auth),b=Buffer.from('Bearer '+secret);return a.length===b.length&&crypto.timingSafeEqual(a,b)}
module.exports=async function(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({erreur:'Méthode non autorisée.'});
  if(!autorise(req.headers.authorization,process.env.SUPPORT_CRON_SECRET))return res.status(401).json({erreur:'Non autorisé.'});
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY,bot=process.env.DISCORD_BOT_TOKEN,gateway=process.env.SUPPORT_GATEWAY_SECRET,guild=process.env.DISCORD_GUILD_ID||'1550504027966668952';
  const app=process.env.DISCORD_CLIENT_ID,roles=(process.env.DISCORD_SUPPORT_ROLE_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(!base||!key||!bot||!gateway||gateway.length<32||!ID.test(guild)||!ID.test(app||'')||!roles.length)return res.status(503).json({erreur:'Service indisponible.'});
  const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  try{
    const r=await fetch(base+'/rest/v1/support_tickets?select=discord_channel_id,discord_cursor&statut=neq.ferme&discord_cursor=not.is.null&order=discord_sync_a.asc&limit=3',{headers,signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error();const tickets=await r.json();if(!Array.isArray(tickets))throw Error();
    let salons=0,echecs=0;
    for(const t of tickets){
      const canal=t.discord_channel_id,curseur=t.discord_cursor;
      try{if(!ID.test(canal||'')||!ID.test(curseur||''))throw Error();
      if(!await verifier({base,key,botToken:bot,guild,canal,bot:app,roles}))throw Error();
      const messages=[];let before='',termine=false;
      for(let page=0;page<5;page++){
        const url='https://discord.com/api/v10/channels/'+canal+'/messages?limit=100'+(before?'&before='+before:'');
        const response=await fetch(url,{headers:{Authorization:'Bot '+bot},signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error();
        const lot=await response.json();if(!Array.isArray(lot))throw Error();
        if(!lot.length){termine=true;break;}
        for(const m of lot){if(!ID.test(m.id||''))throw Error();if(BigInt(m.id)>BigInt(curseur))messages.push(m)}
        const plusAncien=lot.reduce((v,m)=>BigInt(m.id)<BigInt(v)?m.id:v,lot[0].id);
        if(BigInt(plusAncien)<=BigInt(curseur)||lot.length<100){termine=true;break;}
        if(before&&BigInt(plusAncien)>=BigInt(before))throw Error();before=plusAncien;
      }
      // Ne pas avancer le curseur si l'historique excède la limite de sécurité.
      if(!termine)throw Error();
      messages.sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0);
      // Borner le travail par exécution : les messages restants seront relus au prochain passage.
      const lotATraiter=messages.slice(0,5);
      for(const m of lotATraiter){
        if(m.author?.bot||m.webhook_id)continue;
        // Un contenu vide peut indiquer que l'accès Message Content n'est pas activé.
        // Ne pas ignorer silencieusement les pièces jointes ou messages illisibles.
        if(typeof m.content!=='string'||(!m.content.trim()&&!(Array.isArray(m.attachments)&&m.attachments.length)))throw Error();
        let statut=500;const fauxRes={setHeader(){},status(s){statut=s;return this},json(){return this}};
        await traiter({method:'POST',headers:{authorization:'Bearer '+gateway},body:{...m,guild_id:guild,channel_id:canal}},fauxRes);
        if(statut!==200)throw Error();
      }
      const dernier=lotATraiter.length?lotATraiter[lotATraiter.length-1].id:curseur;
      const ack=await fetch(base+'/rest/v1/rpc/support_avancer_discord',{method:'POST',headers,body:JSON.stringify({p_canal:canal,p_ancien:curseur,p_nouveau:dernier}),signal:AbortSignal.timeout(8000)});
      if(!ack.ok||await ack.json()!==true)throw Error();salons++;
      }catch{
        echecs++;
        // Faire tourner la sélection sans modifier le curseur : un salon en panne
        // ne doit pas empêcher indéfiniment les autres d'être synchronisés.
        if(ID.test(canal||'')&&ID.test(curseur||'')){
          try{await fetch(base+'/rest/v1/rpc/support_avancer_discord',{method:'POST',headers,body:JSON.stringify({p_canal:canal,p_ancien:curseur,p_nouveau:curseur}),signal:AbortSignal.timeout(8000)})}catch{}
        }
      }
    }
    return res.status(echecs?503:200).json({salons,echecs});
  }catch{return res.status(503).json({erreur:'Synchronisation interrompue ; le point de reprise est conservé.'});}
};
