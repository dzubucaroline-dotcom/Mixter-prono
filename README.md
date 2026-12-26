# MIXTER PRONO — version de démarrage technique

Ce dossier contient une application web Node.js avec :
- interface responsive en français ;
- accès public sans inscription ni connexion ;
- soumission de matchs sans compte ;
- espace API d'administration protégé par rôle ;
- connecteurs serveur préparés pour OpenAI, Anthropic, Gemini et xAI ;
- connecteur préparé pour API-Football ;
- aucune clé secrète intégrée au navigateur.

## Important : ce n'est pas encore un service de production prêt à ouvrir au public

Avant publication, il faut :
1. choisir et payer/configurer un hébergeur Node.js avec stockage persistant ;
2. définir `SESSION_SECRET` avec une valeur aléatoire longue ;
3. ajouter les clés API des fournisseurs IA et sportifs dans les variables secrètes de l'hébergeur ;
4. configurer HTTPS, sauvegardes, surveillance, limites de coûts et politique de confidentialité ;
5. ajouter vérification d'e-mail, récupération de mot de passe et protection anti-abus ;
6. effectuer des tests de sécurité et de qualité des données ;
7. choisir les modèles réellement disponibles sur chaque compte et vérifier les tarifs/conditions des fournisseurs.

Le stockage SQLite convient à une première installation sur un serveur à disque persistant. Pour une plateforme publique avec plusieurs instances, migrer vers PostgreSQL et un magasin de sessions partagé.

## Lancer en local

Prérequis : Node.js 20 ou supérieur.

```bash
npm install
cp .env.example .env
# Modifier .env, au minimum SESSION_SECRET
npm start
```

Ouvrir `http://localhost:3000`.

## Accès administrateur

L'inscription publique et la connexion des visiteurs ont été retirées à la demande du propriétaire. L'administration nécessite encore la mise en place d'une authentification privée séparée avant toute ouverture en production.

## Variables secrètes

Consulter `.env.example`. Les clés ne doivent être placées que dans les variables d'environnement du serveur. Ne les envoyez pas dans le chat.

## À compléter pour une vraie plateforme

- Connexion Google et téléphone/SMS ;
- validation d'e-mail et récupération de compte ;
- tableau de bord administrateur complet ;
- calendrier des championnats et gestion des saisons ;
- historique automatique des scores réels et calcul transparent des performances ;
- moteur statistique calibré (par exemple Poisson, xG, puis modèle entraîné sur historique fiable) ;
- orchestration robuste des quatre IA, journalisation, contrôle des coûts, délais et reprise sur erreur ;
- traductions complètes de l'interface ;
- tests automatisés, audit de sécurité, sauvegardes et conformité légale locale.

Les prédictions ne doivent jamais être présentées comme certaines. Une IA peut se tromper et les paris entraînent un risque de perte.
