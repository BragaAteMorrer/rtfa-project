# Lot 14 — automatisation éditoriale

Depuis la régie, rubrique programmation, ouvrir Automatisation éditoriale.
1. Initialiser les fiches manquantes depuis la grille officielle (droits à vérifier).
2. Confirmer les droits dans Catalogue et détecter les épisodes déjà importés dans la médiathèque. Contrôler les propositions, importer en statut review, valider dans Production.
3. Ajouter la grille hebdomadaire, sélectionner une journée, puis préparer automatiquement les associations. Le moteur existant gère les publicités, les horaires fixes et la continuité. Appliquer les associations au brouillon et construire le conducteur avec les contrôles habituels.
4. Publier ou soumettre via le circuit existant. Aucun changement automatique du direct.

Les fichiers restent à leur emplacement; aucune duplication. Les médias importés via les outils existants peuvent être détectés lors du prochain scan. Les associations manuelles sont préservées. Les droits ne sont jamais confirmés automatiquement. Les rediffusions de série épuisée sont opt-in, respectent le délai minimal et sont désactivées si un plafond de passages est fixé. Le mode serveur produit une proposition privée, jamais une publication automatique. Le journal d'antenne est une observation, pas une preuve de visionnage intégral.

## Exécution sans navigateur
Sur un hôte approuvé avec PHP, Node, Python et ffprobe, lancer `php tools/editorial-generate.php --days=7`. Le résultat est dans var/editorial-proposal.json; les dates déjà programmées sont conservées. Aucune publication, aucune installation cron. Une tâche périodique peut appeler ce script après validation de l'environnement. Les médias manquants restent signalés. La révision de base doit être vérifiée avant tout import.
## Sources
Copier config/editorial-sources.example.json dans un emplacement privé. Chaque entrée: kind (https, ftps, drive), url (ou id Drive), sha256, extension, title, category, authorized=true, maxBytes facultatif. Définir les hôtes autorisés; Drive nécessite RTFA_DRIVE_ACCESS_TOKEN, FTPS peut utiliser netrc_env pointant vers un fichier netrc privé. Exécuter python3 tools/editorial-sync.py --root ~/rtfa-deploy --manifest /chemin/prive.json (simulation), puis --apply sur un hôte autorisé. Les URL sont fournies uniquement par l'opérateur de confiance, pas par le web public; pas de redirections, vérification SHA256, aucune approbation automatique. Ce mode importe une liste explicite de fichiers, pas encore une découverte de dossiers distants. Aucun compte externe configuré.

La présentation quotidienne est générée immédiatement après le générique d'ouverture, à partir de l'horaire d'ouverture de la grille; l'horloge comble le temps restant avant le premier journal. Une ouverture trop longue est refusée plutôt que de déplacer le JT.

## Habillage rétro 14.11
Le départ est calculé à rebours depuis le premier programme. Guide animé et paginé, logo classique configuré dans Identité, fond et audio via les champs existants. Installer la police autorisée dans shared/fonts/eurostile.ttf et définir RTFA_EUROSTILE_FONT pour FFmpeg/Pillow. Aucun média fourni n'est publié dans GitHub. Le guide dure au minimum 34 s et 12 s supplémentaires par page; le réglage de durée supérieur est conservé. Le logo monochrome dédié et aperçu animé dans l'éditeur d'identité restent à intégrer.

Le TTF est détecté automatiquement depuis shared/fonts et reste privé; le navigateur utilise WOFF2. Le logo monochrome facultatif est configurable via Identité et apparaît en sortie. L'aperçu Identité utilise la même chronologie JS.
