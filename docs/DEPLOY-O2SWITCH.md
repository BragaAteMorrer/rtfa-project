# Déploiement RTFA sur o2switch
Le workflow manuel Deploy RTFA to o2switch ne fonctionne que sur main et utilise l'environnement GitHub production. Configurer les secrets SSH_USER, SSH_PRIVATE_KEY et SSH_KNOWN_HOSTS dans cet environnement; ne jamais les commiter. Le port est 22 et l'hôte chips.o2switch.net. Vérifier la clé d'hôte par une source indépendante avant de la stocker. Une clé SSH dédiée n'isole pas le compte Unix; préférer un compte/tiger isolé RTFA et des approbations de déploiement. Ne pas autoriser les workflows non fiables à accéder aux secrets.
## Préparation serveur
Vérifier pwd, echo "$HOME", /opt/alt/php85/usr/bin/php -v et la racine actuelle du domaine. Le chemin communiqué /rtfa/public_html n'est pas modifié par ce script. Créer ~/rtfa-deploy puis configurer la racine web du sous-domaine sur le chemin absolu ~/rtfa-deploy/current/public (si cPanel exige un dossier existant, créer une première version vide dédiée et le lien current vers cette version dans releases/). Ne pas déplacer ou supprimer un public_html existant. Vérifier PHP 8.5 côté web, TLS et prise en charge des liens symboliques. Si cPanel ne permet pas cette racine, arrêter et adapter le déploiement.
Le pare-feu o2switch doit autoriser l'IP du runner. Voir https://faq.o2switch.fr/cpanel/outils/exception-parefeu/ ; aucune clé API cPanel n'est requise par ce workflow et aucune règle existante n'est supprimée.
## Exécution
Actions > Deploy RTFA to o2switch > Run workflow > main. Composer et les tests sont exécutés avant l'envoi. Le serveur conserve les versions précédentes et les médias et le conducteur dans shared/. Le secret applicatif est créé côté serveur. Les vérifications HTTPS incluent l'identifiant de version, l'API, le lecteur et des chemins privés. En cas d'échec après bascule, current revient à son ancienne cible. Aucun effacement de versions automatique, aucune migration de base de données.
## Limites
Le dépôt n'a pas encore de composer.lock versionné : le build en génère un, mais la reproductibilité complète nécessite de le commiter. Ne pas lancer de diffusion publique à forte audience sans accord o2switch. Le déploiement n'est pas validé avant un premier workflow réussi et les tests Media Player restent à faire.

## Relais HLS local (opt-in)
Après accord de l'hébergeur, utiliser Python 3.12 avec Pillow et tzdata et FFmpeg/FFprobe dans ~/.local/bin. Le déploiement ne modifie plus le crontab. Tester d'abord une exécution manuelle, avec une mire PNG réelle (hors document root si possible) :

```bash
export PATH="$HOME/.local/bin:$PATH"
"$HOME/rtfa-deploy/runtime/venv/bin/python" "$HOME/rtfa-deploy/current/tools/broadcast-local.py" --root "$HOME/rtfa-deploy" --mire "$HOME/rtfa-deploy/runtime/mire.png"
```

Le relais prépare une fenêtre de 30 minutes, avec recouvrement de 120 secondes, et publie les segments avant l'index. Une invocation régulière peut préparer la suivante 15 minutes avant expiration. Ne pas activer automatiquement sans validation des quotas et conditions d'utilisation. La radio en direct sur mire n'est pas prise en charge par l'encodage préalable; le mode statique doit être explicitement accepté. Le cache par média, la réconciliation des modifications de conducteur et le nettoyage des anciens segments restent à implémenter. Ne pas supprimer un segment encore référencé par un lecteur.

Le relais local utilise désormais `runtime/hls-cache` pour réutiliser les blocs média identiques (contenu, durée, offset, filtres, logo, effet analogique et version FFmpeg). Les horloges, guides et mires ne sont pas mis en cache. Les blocs partiels différents restent encodés séparément. Aucun nettoyage automatique du cache à ce stade : surveiller le quota avant activation.

### Entretien du cache HLS
Le cache privé est distinct des segments publiés. Après accord de l'hébergeur, utiliser `python tools/broadcast-cache-prune.py --root ~/rtfa-deploy --max-gib 10` pour simuler une purge, puis ajouter `--apply` pour l'exécuter. Les entrées utilisées depuis moins d'une heure sont protégées; le plafond est indicatif si elles occupent trop de place. Les copies déjà publiées ne sont jamais supprimées par cet outil. Aucun cron n'est installé. La purge des fenêtres publiques reste séparée et doit protéger les index actifs et les lecteurs retardés.

### Nettoyage des fenêtres publiques
Le script `tools/broadcast-public-prune.py --root "$HOME/rtfa-deploy"` simule le nettoyage. `--apply` supprime uniquement les fenêtres enregistrées après publication, expirées depuis au moins 24 h et non référencées par les deux index. Les anciens paquets sans historique restent intacts. Ne pas exécuter en parallèle d'un transfert SSH de paquets; aucun cron installé. Le verrou régie protège la publication des index, pas les transferts externes.
