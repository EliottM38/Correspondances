// Mise en forme des notifications de formulaires ; n'envoie aucune donnée à Discord.
// L'appelant doit définir allowed_mentions: { parse: [] } sur chaque message.
function texte(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').replace(/([\\`*_~|>\[\]])/g, '\\$1').replace(/@/g, '@\u200b');
}
function decouper(texteComplet, limite = 1800) {
  const morceaux = [];
  let restant = texteComplet;
  while (restant.length > limite) {
    let coupe = restant.lastIndexOf('\n', limite);
    if (coupe < limite / 2) coupe = limite;
    if (coupe === limite && /[\uD800-\uDBFF]/.test(restant[limite - 1])) coupe--;
    morceaux.push(restant.slice(0, coupe));
    restant = restant.slice(coupe).replace(/^\n+/, '');
  }
  if (restant) morceaux.push(restant);
  return morceaux;
}
function formater({ titre, reponses, date }) {
  if (!Array.isArray(reponses) || !date || Number.isNaN(new Date(date).getTime())) throw new Error('Données de formulaire invalides');
  const lignes = ['**Formulaire : ' + texte(titre) + '**', 'Envoyé : ' + new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' }).format(new Date(date))];
  for (const { question, reponse } of reponses) {
    const valeur = Array.isArray(reponse) ? reponse.join(', ') : reponse;
    lignes.push('**' + texte(question) + '**\n' + texte(valeur || 'Non renseigné'));
  }
  return decouper(lignes.join('\n\n')).map(content => ({ content, allowed_mentions: { parse: [] } }));
}
module.exports = { formater };
