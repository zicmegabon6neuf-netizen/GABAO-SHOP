# GABAO SHOP

Boutique en ligne pour le Gabon. Tout le monde peut commander (sans compte) ; l'administrateur se connecte avec son **e-mail + mot de passe** et reçoit les commandes dans son tableau de bord.

## Variables à définir sur Render (Environment)

| Variable | Rôle |
|---|---|
| `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY` | Connexion à Appwrite (clé API avec droits Users, Databases, Storage) |
| `ADMIN_EMAIL` | **Votre e-mail administrateur** (créé automatiquement au démarrage) |
| `ADMIN_PASSWORD` | **Votre mot de passe administrateur** (8 caractères minimum) |
| `PUBLIC_URL` | Adresse du site, ex. `https://gabao-shop.onrender.com` |
| `ORDERS_CODE` | Facultatif : uniquement pour la page de diagnostic `/api/diag?code=...` |
| `ADMIN_FORCE_RESET` | Facultatif : mettre `1` pour réinitialiser le mot de passe admin avec `ADMIN_PASSWORD` au prochain démarrage (mot de passe oublié) |

## Utilisation

1. Ouvrez le site, touchez la roue ⚙ en haut à droite.
2. Connectez-vous avec `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
3. **Commandes** : chaque commande d'un client arrive automatiquement (vérification toutes les 10 s), avec une pastille rouge sur la roue ⚙, une alerte et, si vous les avez activées, une notification du navigateur.
4. Changez l'état de la commande, archivez, exportez en CSV. Le client suit son colis dans « Suivre mon colis ».
5. Le mot de passe se change dans **Contact et paiement**. Le bouton **Déconnexion** est en haut de l'espace admin.

Les commandes sont enregistrées sur le serveur (Appwrite) : vous les retrouvez depuis n'importe quel téléphone ou ordinateur.
