/* L'équipe de coachs : messages, briefs, débriefs et discussion. Réponses écrites à l'avance, calculées avec tes données. */
(function (root) {
  'use strict';
  const E = root.TrailEngine || require('./engine.js');
  const num = E.num;

  const TEAM = {
    max: { name: 'Max', role: 'Coach principal', skin: '#c98e66', hair: '#2a1c16', shirt: '#ff3148', bg: '#5a1620',
      intro: 'Je construis ta semaine et je la réécris quand la vie s\'en mêle. Demande-moi pourquoi une séance est là.',
      asks: ['Quelle séance aujourd\'hui ?', 'Pourquoi cette semaine ?', 'J\'ai raté une séance', 'Je manque de motivation'] },
    lina: { name: 'Lina', role: 'Préparation physique', skin: '#a96c4a', hair: '#140f0d', shirt: '#2fe08a', bg: '#12402c',
      intro: 'Mon travail : que tes chevilles, tes mollets et tes quadriceps tiennent jusqu\'à la dernière descente.',
      asks: ['J\'ai mal au mollet', 'Comment mieux descendre ?', 'Je suis fatigué', 'Quel renfo faire ?'] },
    sam: { name: 'Sam', role: 'Données et nutrition', skin: '#e4b58f', hair: '#8a5a2b', shirt: '#3987e5', bg: '#14304f',
      intro: 'Je lis tes chiffres : allures, fréquence cardiaque, charge. Et je m\'occupe de ce que tu manges en route.',
      asks: ['Quelles sont mes allures ?', 'Quelle est ma charge ?', 'Que manger en sortie longue ?', 'Comment envoyer à ma montre ?'] }
  };

  const BRIEFS = {
    test: ['Six minutes à fond pour connaître ton niveau.', 'Pars régulier : trop vite au début, et le résultat est faussé.', 'Relève la distance des 6 minutes seules, sans l\'échauffement.'],
    long: ['La sortie qui fait le traileur. Du temps sur les jambes, pas de la vitesse.', 'Pars plus lentement que tu n\'en as envie : la réussite se juge sur la dernière demi-heure.', 'Eau toutes les 15 minutes, sucre dès la première heure.'],
    hillsShort: ['Des montées courtes pour la puissance. C\'est ton moteur de relance.', 'Chaque répétition à la même intensité, la dernière aussi propre que la première.', 'Redescends vraiment tranquille : la qualité vient de la récupération.'],
    hillsLong: ['On apprend à tenir un effort dans la pente.', 'Vise un effort que tu pourrais prolonger de deux minutes à la fin de chaque montée.', 'En descente, regard loin et petits appuis.'],
    hike: ['Marcher vite est une arme en trail, pas un aveu de faiblesse.', 'Mains sur les cuisses, grands pas, puis relance immédiate en haut.', 'C\'est la relance qui compte : ne traîne pas au sommet.'],
    vma: ['On ouvre le moteur. Court, vif, précis.', 'Régulier du premier au dernier. Partir trop vite, c\'est rater la séance.', 'Échauffe-toi vraiment avant la première répétition.'],
    threshold: ['Le travail qui te fait tenir vite plus longtemps.', 'Effort « confortablement difficile » : quelques mots, pas une phrase.', 'Si tu dois grimacer, tu es au-dessus.'],
    fartlek: ['Jouer avec le terrain : accélère quand le sentier t\'y invite.', 'Relance sur les bosses, récupère librement.', 'Amuse-toi, c\'est la consigne principale.'],
    easy: ['Un footing vivant : foulée dynamique, sans te cramer.', 'Reste dans la fourchette d\'allure sans fixer ta montre : écoute tes sensations.', 'Tu dois finir avec l\'envie d\'en refaire.'],
    strength: ['Vingt minutes qui t\'évitent des semaines d\'arrêt.', 'Lent et contrôlé, surtout à la descente.', 'Pas besoin de salle : un tapis et une marche suffisent.'],
    flat: ['On garde le mouvement sans provoquer la douleur.', 'Terrain plat et souple. Tu t\'arrêtes si ta foulée change.', 'Dis-moi comment ça s\'est passé après.'],
    recovery: ['Aujourd\'hui, récupérer est la séance.', 'Si tu hésites sur l\'allure, ralentis.', ''],
    cross: ['On entretient le cardio sans impact.', 'Uniquement si c\'est indolore.', ''],
    rest: ['Le repos fait partie de l\'entraînement.', 'Consulte si la douleur reste présente au quotidien.', '']
  };
  const brief = s => BRIEFS[s.kind] || BRIEFS.easy;

  const rpeLabel = r => r <= 2 ? 'Très facile' : r <= 4 ? 'Facile' : r <= 6 ? 'Soutenu' : r <= 8 ? 'Difficile' : r === 9 ? 'Très dur' : 'Maximal';
  const plannedRpe = s => s.kind === 'strength' ? 5 : s.kind === 'long' ? 5 : ['vma', 'hillsShort'].includes(s.kind) ? 8 : s.hard ? 7 : s.kind === 'recovery' ? 2 : 3;

  function homeMessage(ctx) {
    const { week, entryFor, today, alerts } = ctx;
    if (alerts.length) return { who: 'lina', text: alerts[0] + ' On lève le pied ?', action: { label: 'Alléger ma semaine', act: 'fatigue' } };
    const dated = week.sessions.map(s => ({ s, date: E.toISO(E.addDays(week.monday, s.day)) }));
    const now = dated.find(x => x.date === today);
    if (now && !entryFor(now.s.id)) return { who: 'max', text: 'Aujourd\'hui : ' + now.s.name + '. ' + brief(now.s)[1], action: { label: 'Voir la séance', act: 'open', id: now.s.id } };
    if (now) return { who: 'max', text: 'Séance du jour dans la poche. Bois, mange, dors : c\'est là que tu progresses.' };
    const next = dated.find(x => x.date > today && !entryFor(x.s.id));
    if (next) return { who: 'max', text: 'Pas de séance aujourd\'hui. Prochain rendez-vous ' + ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'][next.s.day] + ' : ' + next.s.name + '.', action: { label: 'La découvrir', act: 'open', id: next.s.id } };
    return { who: 'max', text: 'La semaine est bouclée. La prochaine est déjà prête.', action: { label: 'Voir la suite', act: 'next' } };
  }

  function debrief(session, entry, profile) {
    const lines = [];
    const rpe = num(entry.rpe), min = num(entry.min), pain = num(entry.pain);
    let action = null, title = 'Séance validée';
    if (session) {
      const planned = plannedRpe(session);
      const ratio = session.min ? min / session.min : 1;
      if (ratio < 0.8) lines.push('Tu as fait ' + min + ' min sur ' + session.min + ' prévues. Rien à rattraper : la régularité compte plus que la séance parfaite.');
      else if (ratio > 1.25) lines.push('Nettement plus long que prévu (' + min + ' min contre ' + session.min + '). Garde de la marge pour la suite.');
      else lines.push('Durée respectée : ' + min + ' min pour ' + session.min + ' prévues.');
      if (rpe >= planned + 2) { title = 'Séance coûteuse'; lines.push('Ressenti ' + rpe + '/10 alors que j\'attendais autour de ' + planned + '. Chaleur, sommeil ou départ trop rapide ? Surveille la prochaine.'); action = { label: 'Adoucir ma semaine', act: 'softer' }; }
      else if (rpe <= planned - 2) { title = 'Tu avais de la marge'; lines.push('Ressenti ' + rpe + '/10 pour une séance que j\'estimais à ' + planned + '. On peut mettre un peu plus de rythme.'); action = { label: 'Ajouter du rythme', act: 'faster' }; }
      else lines.push('Le ressenti colle à l\'objectif de la séance. Exactement ce qu\'on voulait.');
    } else lines.push('Sortie libre ajoutée : elle compte dans ta charge.');
    const hr = E.hrRange(profile, session && session.hard ? 'threshold' : 'easy');
    if (session && !session.hard && hr && num(entry.hrAvg) > hr[1] + 5) lines.push('FC moyenne ' + num(entry.hrAvg) + ', au-dessus de ta zone facile (' + hr[0] + '-' + hr[1] + ').');
    const drift = E.drift(entry);
    if (drift !== null) lines.push('Dérive cardiaque ' + drift.toFixed(1) + ' % : ' + (drift > 7 ? 'élevée, hydrate-toi et pars plus doucement.' : 'bien maîtrisée.'));
    if (num(entry.km) && min) lines.push('Allure moyenne ' + E.fmtPace(min * 60 / num(entry.km)) + '/km' + (num(entry.dplus) ? ', avec ' + num(entry.dplus) + ' m de D+.' : '.'));
    if (pain >= 4) { title = 'On protège ça'; lines.push('Douleur ' + pain + '/10 : je préfère adapter la semaine maintenant que t\'arrêter un mois.'); action = { label: 'Adapter ma semaine', act: 'pain' }; }
    else if (pain > 0) lines.push('Petite gêne notée (' + pain + '/10). Redis-le-moi si elle revient.');
    return { who: pain >= 4 ? 'lina' : 'max', title, lines, action };
  }

  const clean = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function reply(text, ctx) {
    const t = clean(text), { week, state, today, alerts } = ctx, p = state.profile;
    const has = re => re.test(t);
    const pace = z => { const r = E.paceRange(p, z, 0); return r ? E.fmtPace(r[0]) + ' à ' + E.fmtPace(r[1]) : ''; };
    const say = (who, message, action) => ({ who, text: message, action: action || null });
    if (has(/(douleur|mal |mal$|blesse|tendin|entorse|gonfl)/)) return say('lina', 'Ne cours pas par-dessus une douleur. Dis-moi où et à quel point, je réécris la semaine. Douleur vive, gonflement ou boiterie : médecin ou kiné, sans attendre.', { label: 'Déclarer ma douleur', act: 'pain' });
    if (has(/recuper/)) return say('lina', 'Après une séance dure : 10 minutes très tranquilles, un repas avec protéines et glucides, une nuit complète. Le lendemain, repos ou footing facile.');
    if (has(/(fatigu|creve|epuise|dormi|sommeil|malade)/)) return say('lina', 'Fatigué, on allège : 30 % de volume en moins et une seule séance intense. Avec de la fièvre, c\'est repos complet.', { label: 'Alléger ma semaine', act: 'fatigue' });
    if (has(/(rate|manque une|saute|pas pu|pas le temps|deborde)/)) return say('max', 'Une séance ratée ne se rattrape pas, elle s\'oublie. Si la semaine est chargée, je garde l\'essentiel.', { label: 'Compresser ma semaine', act: 'time' });
    if (has(/(motiv|envie|flemme|dur de)/)) return say('max', 'Fais juste les 10 premières minutes. Si à la dixième tu veux rentrer, rentre : la plupart du temps tu continues. Et choisis un sentier que tu aimes.', { label: 'Voir ma prochaine séance', act: 'nextSession' });
    if (has(/(descen)/)) return say('lina', 'Regarde 3 à 4 mètres devant, augmente la cadence, garde les genoux souples et les bras écartés pour l\'équilibre. Le squat excentrique et les step-ups préparent tes quadriceps.', { label: 'Ouvrir le renfo', act: 'renfo' });
    if (has(/(mont|grimp|cote)/)) return say('max', 'Petits pas, buste droit, respiration régulière. Quand tu marches aussi vite qu\'en courant, marche : mains sur les cuisses et grands pas.');
    if (has(/(renfo|muscu|ppg|gainage|mobilite)/)) return say('lina', 'Une à deux fois 20 minutes par semaine, loin de la veille de ta sortie longue. J\'ai quatre routines prêtes.', { label: 'Ouvrir le renfo', act: 'renfo' });
    if (has(/(mang|nutri|gel|hydrat|boire|petit dej|avant la)/)) return say('sam', 'Repères généraux : repas digeste 2 à 3 h avant. Au-delà d\'une heure d\'effort, 30 à 60 g de glucides par heure et de l\'eau par petites gorgées régulières. Teste tout à l\'entraînement, jamais le jour J.');
    if (has(/(chaussure|basket|equipement|sac|baton)/)) return say('sam', 'Semelle à crampons adaptée à ton terrain, change de paire quand l\'accroche ou l\'amorti s\'en vont. Sac et flasques dès que tu dépasses une heure sans point d\'eau.');
    if (has(/(montre|garmin|fenix|fit)/)) return say('sam', 'Ouvre une séance et touche « Envoyer à ma montre », puis copie le fichier dans GARMIN/NewFiles/ par USB.', { label: 'Guide Fenix 6X Pro', act: 'watchGuide' });
    if (has(/(allure|vma|vitesse|rythme|lent|vite|chrono)/)) return say('sam', p.noPace ? 'Je ne connais pas encore tes allures : fais le test ou note un footing avec sa distance.' : 'Sur plat : tranquille ' + pace('easy') + '/km, rapide ' + pace('threshold') + '/km, très rapide ' + pace('vma') + '/km. En trail on oublie l\'allure : on se fie à la respiration.');
    if (has(/(fc|cardiaque|coeur|zone|bpm)/)) { const r = E.hrRange(p, 'easy'), s = E.hrRange(p, 'threshold'); return say('sam', r ? 'Tranquille ' + r[0] + '-' + r[1] + ' bpm, rapide ' + s[0] + '-' + s[1] + ' bpm. ' + E.hrMethod(p) + '.' : 'Je n\'ai pas ta FC max, et je ne veux pas les inventer. Ajoute-les et je calcule tes zones.', r ? null : { label: 'Ajouter ma FC', act: 'settings' }); }
    if (has(/(charge|forme|progres|statist|volume|combien)/)) { const w = E.weekStats(state.journal, E.mondayOf(E.fromISO(today))); return say('sam', 'Cette semaine : ' + w.count + ' séance(s), ' + Math.round(w.runMin) + ' min de course, ' + w.km.toFixed(1) + ' km, ' + Math.round(w.dplus) + ' m de D+.' + (alerts.length ? ' Attention : ' + alerts[0] : ' Aucun signal d\'alerte.'), { label: 'Voir mes progrès', act: 'progress' }); }
    if (has(/(pourquoi|semaine|plan|objectif)/)) return say('max', 'Cette semaine, dominante « ' + E.THEMES[week.theme] + ' »' + (week.cycle.deload ? ', en allègement : c\'est là que le corps encaisse.' : ', semaine ' + (week.cycle.index + 1) + ' sur ' + week.cycle.len + ' du cycle : on monte progressivement, puis on relâche.'), { label: 'Voir le plan', act: 'planTab' });
    if (has(/(aujourd|seance|demain|quoi faire|prochaine)/)) { const m = homeMessage(ctx); return say(m.who, m.text, m.action); }
    if (has(/(salut|bonjour|hello|coucou|merci)/)) return say('max', 'Avec plaisir. Dis-moi comment vont les jambes.');
    return say('max', 'Je n\'ai pas de réponse toute prête à ça. Je sais parler de ta séance, de tes allures, de la fatigue, d\'une douleur, de nutrition, de renfo ou de ta montre.');
  }

  const api = { TEAM, brief, rpeLabel, plannedRpe, homeMessage, debrief, reply };
  root.TrailCoach = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
