# API Jungo - Plateforme de Réservation au Cameroun

API RESTful complète pour la plateforme de réservation "Jungo" avec intégration Paystack pour le paiement fractionné.

## 🚀 Fonctionnalités

- **Authentification JWT** avec gestion des rôles (VOYAGEUR, PARTENAIRE)
- **Intégration Paystack** avec paiement fractionné automatique (10% Jungo, 90% partenaire)
- **Gestion des réservations** complète avec statuts
- **Système d'avis et notes** pour les listings
- **Dashboard partenaire** avec statistiques
- **Webhooks sécurisés** pour les événements Paystack
- **API RESTful** avec validation des données

## 🛠 Technologies

- **Backend**: Node.js + Express.js + TypeScript
- **Base de données**: PostgreSQL + Prisma ORM
- **Authentification**: JWT (jsonwebtoken)
- **Paiement**: Paystack API
- **Validation**: express-validator
- **Sécurité**: Helmet, CORS

## 📋 Prérequis

- Node.js (v18+)
- PostgreSQL
- Compte Paystack avec clés API

## 🔧 Installation

1. **Cloner le projet**
```bash
git clone <repository-url>
cd jungo-api
```

2. **Installer les dépendances**
```bash
npm install
```

3. **Configuration de l'environnement**
```bash
cp .env.example .env
```

4. **Configurer les variables d'environnement**
```env
# Base de données
DATABASE_URL="postgresql://username:password@localhost:5432/jungo_db"

# JWT
JWT_SECRET="your-super-secret-jwt-key"
JWT_EXPIRES_IN="7d"

# Paystack
PAYSTACK_SECRET_KEY="sk_test_your_paystack_secret_key"
PAYSTACK_PUBLIC_KEY="pk_test_your_paystack_public_key"
PAYSTACK_WEBHOOK_SECRET="your_webhook_secret"

# Serveur
PORT=3000
NODE_ENV=development
FRONTEND_URL="http://localhost:3000"

# Application
JUNGO_COMMISSION_PERCENTAGE=10
```

5. **Configuration de la base de données**
```bash
# Générer le client Prisma
npm run db:generate

# Appliquer les migrations
npm run db:push

# Ou créer une migration
npm run db:migrate
```

6. **Démarrer le serveur**
```bash
# Développement
npm run dev

# Production
npm run build
npm start
```

## 📚 Documentation API

### Base URL
```
http://localhost:3000/api
```

### Authentification

#### Enregistrement
```http
POST /api/auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123",
  "firstName": "John",
  "lastName": "Doe",
  "phone": "+237123456789",
  "role": "VOYAGEUR"
}
```

#### Connexion
```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123"
}
```

### Listings

#### Récupérer tous les listings
```http
GET /api/listings?type=LOGEMENT&location=Douala&minPrice=10000&maxPrice=50000&page=1&limit=10
```

#### Créer un listing (Partenaire)
```http
POST /api/listings
Authorization: Bearer <token>
Content-Type: application/json

{
  "title": "Villa de luxe à Douala",
  "description": "Magnifique villa avec piscine",
  "pricePerNight": 25000,
  "location": "Douala, Cameroun",
  "type": "LOGEMENT",
  "images": ["image1.jpg", "image2.jpg"],
  "amenities": ["Piscine", "WiFi", "Parking"]
}
```

### Réservations

#### Créer une réservation
```http
POST /api/bookings
Authorization: Bearer <token>
Content-Type: application/json

{
  "listingId": "listing_id",
  "startDate": "2024-01-15T00:00:00.000Z",
  "endDate": "2024-01-20T00:00:00.000Z",
  "email": "user@example.com"
}
```

### Partenaires

#### Créer un profil partenaire
```http
POST /api/partners/profile
Authorization: Bearer <token>
Content-Type: application/json

{
  "companyName": "Mon Entreprise",
  "businessName": "Business Name",
  "settlementBank": "Banque Atlantique",
  "accountNumber": "1234567890",
  "primaryContactName": "John Doe",
  "primaryContactEmail": "contact@example.com",
  "primaryContactPhone": "+237123456789",
  "description": "Description de l'entreprise"
}
```

## 🔐 Sécurité

- **JWT** pour l'authentification
- **Validation** des données d'entrée
- **Helmet** pour les en-têtes de sécurité
- **CORS** configuré
- **Validation des webhooks** Paystack

## 💳 Intégration Paystack

### Configuration des sous-comptes
Chaque partenaire obtient automatiquement un sous-compte Paystack lors de la création de son profil.

### Paiement fractionné
- **10%** pour Jungo (commission)
- **90%** pour le partenaire

### Webhooks
Les webhooks Paystack sont sécurisés par signature et gèrent :
- `charge.success` : Confirmation de réservation
- `charge.failed` : Annulation de réservation
- `transfer.success` : Transfert réussi vers le partenaire
- `transfer.failed` : Échec de transfert

## 🗄 Base de données

### Modèles principaux
- **User** : Utilisateurs (VOYAGEUR, PARTENAIRE)
- **PartnerProfile** : Profils partenaires avec sous-compte Paystack
- **Listing** : Annonces (LOGEMENT, VOITURE, ACTIVITE)
- **Booking** : Réservations avec statuts
- **Review** : Avis et notes

## 🚀 Déploiement

### Variables d'environnement de production
```env
NODE_ENV=production
DATABASE_URL="postgresql://..."
JWT_SECRET="production-secret"
PAYSTACK_SECRET_KEY="sk_live_..."
PAYSTACK_PUBLIC_KEY="pk_live_..."
PAYSTACK_WEBHOOK_SECRET="production-webhook-secret"
```

### Build et démarrage
```bash
npm run build
npm start
```

## 📊 Monitoring

### Health Check
```http
GET /health
```

### Logs
Les logs incluent :
- Requêtes HTTP
- Erreurs de base de données
- Événements Paystack
- Erreurs d'authentification

## 🤝 Contribution

1. Fork le projet
2. Créer une branche feature
3. Commit les changements
4. Push vers la branche
5. Ouvrir une Pull Request

## 📄 Licence

MIT License - voir le fichier LICENSE pour plus de détails.

## 📞 Support

Pour toute question ou problème :
- Email : support@jungo.cm
- Documentation : `/api` endpoint
