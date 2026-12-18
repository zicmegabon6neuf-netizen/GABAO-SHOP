# GABAO SHOP

Boutique simple pour le Gabon : les clients choisissent leurs articles, et la **commande arrive sur ton WhatsApp** (062 09 88 89). Paiement **uniquement à la livraison**, aucun compte client.

## Fichiers à mettre sur GitHub (remplace les anciens)

`index.html`, `server.js`, `package.json`, `render.yaml`, `README.md`
**Supprime `setup.js`** : il ne sert plus.

## Variables sur Render (Environment)

| Variable | Rôle |
|---|---|
| `APPWRITE_API_KEY` | Clé API Appwrite (droit **Storage** suffit) |
| `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID` | Déjà configurées, ne change rien |
| `ADMIN_PASSWORD` | **Ton mot de passe admin** (6 caractères minimum) |

Tu peux supprimer les anciennes variables `ADMIN_EMAIL`, `ORDERS_CODE`, `PUBLIC_URL`, `ADMIN_FORCE_RESET` : elles ne sont plus utilisées.
Pour changer le mot de passe : modifie `ADMIN_PASSWORD` sur Render, puis redéploie.

## Utilisation

1. Ouvre le site, descends tout en bas et touche **Admin** (ou ajoute `#admin` à l'adresse).
2. Entre ton mot de passe.
3. **Produits** : ajoute, modifie, supprime, ou coche « Épuisé » pour masquer un article.
4. **Affiches** : ajoute jusqu'à 6 images, GIF ou vidéos, choisis l'article ouvert au clic.
5. **Réglages** : nom, slogan, numéro WhatsApp, frais de livraison.

Chaque changement est enregistré tout de suite sur le serveur : il n'y a pas de bouton « Publier ». Les autres appareils se mettent à jour à l'ouverture du site, au retour sur l'onglet, et toutes les 45 secondes.

## Astuce

Sur l'offre gratuite de Render, le site s'endort après 15 min sans visite et met environ une minute à se réveiller. Pour l'éviter, crée un moniteur gratuit sur uptimerobot.com qui visite `https://TON-SITE.onrender.com/healthz` toutes les 5 minutes.
