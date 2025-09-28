import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

// Import des routes
import authRoutes from './routes/auth.routes';
import partnerRoutes from './routes/partner.routes';
import listingRoutes from './routes/listings.routes';
import bookingRoutes from './routes/bookings.routes';
import reviewRoutes from './routes/reviews.routes';
import webhookRoutes from './routes/webhooks.routes';

// Configuration
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware de sécurité
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}));

// Middleware pour parser le JSON
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Middleware de logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Routes de santé
app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API Jungo est opérationnelle',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Routes API
app.use('/api/auth', authRoutes);
app.use('/api/partners', partnerRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/webhooks', webhookRoutes);

// Route de documentation API
app.get('/api', (req, res) => {
  res.json({
    success: true,
    message: 'API Jungo - Plateforme de réservation au Cameroun',
    version: '1.0.0',
    endpoints: {
      auth: {
        'POST /api/auth/register': 'Enregistrement utilisateur',
        'POST /api/auth/login': 'Connexion utilisateur',
        'GET /api/auth/me': 'Profil utilisateur connecté',
        'PUT /api/auth/profile': 'Mise à jour profil'
      },
      partners: {
        'POST /api/partners/profile': 'Créer profil partenaire',
        'GET /api/partners/profile': 'Récupérer profil partenaire',
        'PUT /api/partners/profile': 'Mettre à jour profil partenaire',
        'GET /api/partners/dashboard': 'Dashboard partenaire'
      },
      listings: {
        'GET /api/listings': 'Liste des listings (avec filtres)',
        'GET /api/listings/:id': 'Détails d\'un listing',
        'POST /api/listings': 'Créer un listing (partenaire)',
        'PUT /api/listings/:id': 'Mettre à jour un listing',
        'DELETE /api/listings/:id': 'Supprimer un listing',
        'GET /api/listings/partner/my-listings': 'Mes listings (partenaire)'
      },
      bookings: {
        'POST /api/bookings': 'Créer une réservation',
        'GET /api/bookings': 'Mes réservations',
        'GET /api/bookings/:id': 'Détails d\'une réservation',
        'PUT /api/bookings/:id/cancel': 'Annuler une réservation',
        'GET /api/bookings/partner/manage': 'Gérer réservations (partenaire)',
        'PUT /api/bookings/:id/status': 'Mettre à jour statut (partenaire)'
      },
      reviews: {
        'POST /api/reviews': 'Créer un avis',
        'GET /api/reviews/listing/:listingId': 'Avis d\'un listing',
        'GET /api/reviews/user': 'Mes avis',
        'PUT /api/reviews/:id': 'Mettre à jour un avis',
        'DELETE /api/reviews/:id': 'Supprimer un avis'
      },
      webhooks: {
        'POST /api/webhooks/paystack': 'Webhook Paystack',
        'POST /api/webhooks/paystack/verify': 'Vérification manuelle'
      }
    },
    features: [
      'Authentification JWT',
      'Gestion des rôles (VOYAGEUR, PARTENAIRE)',
      'Intégration Paystack avec paiement fractionné',
      'Système de réservation complet',
      'Gestion des avis et notes',
      'Dashboard partenaire',
      'Webhooks sécurisés'
    ]
  });
});

// Middleware de gestion des erreurs
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Erreur interne du serveur',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Middleware pour les routes non trouvées
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route non trouvée',
    path: req.originalUrl
  });
});

// Démarrage du serveur
const startServer = async () => {
  try {
    // Vérifier la connexion à la base de données
    const prisma = new PrismaClient();
    await prisma.$connect();
    console.log('✅ Connexion à la base de données établie');
    await prisma.$disconnect();

    // Démarrer le serveur
    app.listen(PORT, () => {
      console.log(`🚀 Serveur Jungo démarré sur le port ${PORT}`);
      console.log(`📚 Documentation API: http://localhost:${PORT}/api`);
      console.log(`🏥 Health check: http://localhost:${PORT}/health`);
      console.log(`🌍 Environnement: ${process.env.NODE_ENV || 'development'}`);
    });

  } catch (error) {
    console.error('❌ Erreur lors du démarrage du serveur:', error);
    process.exit(1);
  }
};

// Gestion des signaux de fermeture
process.on('SIGINT', () => {
  console.log('\n🛑 Arrêt du serveur...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n🛑 Arrêt du serveur...');
  process.exit(0);
});

// Démarrer le serveur
startServer();

export default app;
