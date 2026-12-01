# Prototype 0.1 — La Première
Prototype expérimental, non déployé. Aucun média tiers inclus.
## Installation locale
PHP 8.4, Composer 2. Définir APP_ENV=prod et APP_SECRET avec une valeur aléatoire dans l'environnement. Exécuter composer install puis php -S 127.0.0.1:8080 -t public public/router.php.
Déposer un WebM autorisé dans public/media/ et créer var/schedule.json (dossier à créer), avec une date ISO 8601 explicite :
```json
[{"title":"Test","start":"2026-12-02T20:00:00+01:00","duration":60,"file":"test.webm"}]
```
Adapter la date à l'heure du test et la durée à la durée réelle du fichier. Ouvrir /player.html sur deux navigateurs.
## Recette
Tester le WebM direct dans Media Player Redux, puis la page HTML5 sur une instance de test autorisée. Vérifier son, accès sans patch, décalage entre lecteurs, changement de programme, mire et reconnexion. La page HTML5 n'est pas confirmée compatible avec Media Player.
## Production
Document root public/, PHP 8.4, HTTPS. Ne pas exposer var/ ni les secrets. Confirmer l'autorisation de diffusion auprès de l'hébergeur avant toute mise en service. Pas de test de charge sans accord. Pas de processus permanent requis.
## Limites
Pas encore de base MariaDB, régie, authentification, transcodage, persistance ni habillage final. Mire originale provisoire, pas une PM5544. Le lecteur navigateur démarre en sourdine pour respecter les restrictions autoplay.
