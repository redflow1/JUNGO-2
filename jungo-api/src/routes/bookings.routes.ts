import { Router } from 'express';
import { body, query } from 'express-validator';
import prisma from '../config/database';
import paystackService from '../services/paystack.service';
import { authenticateToken, requireRole } from '../middleware/auth.middleware';
import { handleValidationErrors } from '../middleware/validation.middleware';

const router = Router();

// Validation rules
const createBookingValidation = [
  body('listingId').notEmpty().withMessage('ID du listing requis'),
  body('startDate').isISO8601().withMessage('Date de début invalide'),
  body('endDate').isISO8601().withMessage('Date de fin invalide'),
  body('email').isEmail().normalizeEmail().withMessage('Email invalide')
];

/**
 * @route   POST /api/bookings
 * @desc    Créer une réservation avec paiement Paystack
 * @access  Private
 */
router.post('/',
  createBookingValidation,
  handleValidationErrors,
  authenticateToken,
  async (req, res) => {
    try {
      const { listingId, startDate, endDate, email } = req.body;

      // Vérifier que le listing existe et est actif
      const listing = await prisma.listing.findFirst({
        where: {
          id: listingId,
          isActive: true
        },
        include: {
          partner: {
            select: {
              id: true,
              paystackSubaccountId: true
            }
          }
        }
      });

      if (!listing) {
        return res.status(404).json({
          success: false,
          message: 'Listing non trouvé ou non disponible'
        });
      }

      // Vérifier que le partenaire a un sous-compte Paystack
      if (!listing.partner.paystackSubaccountId) {
        return res.status(400).json({
          success: false,
          message: 'Le partenaire n\'a pas configuré son compte de paiement'
        });
      }

      // Vérifier les dates
      const start = new Date(startDate);
      const end = new Date(endDate);
      const now = new Date();

      if (start <= now) {
        return res.status(400).json({
          success: false,
          message: 'La date de début doit être dans le futur'
        });
      }

      if (end <= start) {
        return res.status(400).json({
          success: false,
          message: 'La date de fin doit être après la date de début'
        });
      }

      // Calculer le prix total
      const nights = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      const totalPrice = nights * listing.pricePerNight;

      // Vérifier s'il n'y a pas de conflit de réservation
      const conflictingBooking = await prisma.booking.findFirst({
        where: {
          listingId,
          status: {
            in: ['PENDING', 'CONFIRMED']
          },
          OR: [
            {
              AND: [
                { startDate: { lte: start } },
                { endDate: { gt: start } }
              ]
            },
            {
              AND: [
                { startDate: { lt: end } },
                { endDate: { gte: end } }
              ]
            },
            {
              AND: [
                { startDate: { gte: start } },
                { endDate: { lte: end } }
              ]
            }
          ]
        }
      });

      if (conflictingBooking) {
        return res.status(400).json({
          success: false,
          message: 'Ces dates ne sont pas disponibles'
        });
      }

      // Créer la réservation en statut PENDING
      const booking = await prisma.booking.create({
        data: {
          startDate: start,
          endDate: end,
          totalPrice,
          userId: req.user!.id,
          listingId
        },
        include: {
          listing: {
            select: {
              id: true,
              title: true,
              type: true,
              location: true,
              pricePerNight: true
            }
          },
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true
            }
          }
        }
      });

      // Générer une référence unique pour Paystack
      const paystackReference = `jungo_${booking.id}_${Date.now()}`;

      // Calculer la répartition des paiements
      const { jungoAmount, partnerAmount } = paystackService.calculatePaymentSplit(totalPrice);

      // Initialiser le paiement avec Paystack
      const paymentData = {
        email,
        amount: totalPrice * 100, // Paystack utilise les centimes
        reference: paystackReference,
        callback_url: `${process.env.FRONTEND_URL}/booking/confirmation`,
        metadata: {
          bookingId: booking.id,
          userId: req.user!.id,
          listingId,
          nights,
          jungoAmount,
          partnerAmount
        },
        subaccount: listing.partner.paystackSubaccountId
      };

      const paymentResponse = await paystackService.initializePayment(paymentData);

      // Mettre à jour la réservation avec la référence Paystack
      await prisma.booking.update({
        where: { id: booking.id },
        data: { paystackReference }
      });

      res.status(201).json({
        success: true,
        message: 'Réservation créée avec succès',
        data: {
          booking,
          payment: {
            authorization_url: paymentResponse.authorization_url,
            access_code: paymentResponse.access_code,
            reference: paymentResponse.reference
          },
          pricing: {
            totalPrice,
            nights,
            pricePerNight: listing.pricePerNight,
            jungoCommission: jungoAmount,
            partnerAmount
          }
        }
      });

    } catch (error) {
      console.error('Create booking error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la création de la réservation'
      });
    }
  }
);

/**
 * @route   GET /api/bookings
 * @desc    Récupérer les réservations de l'utilisateur connecté
 * @access  Private
 */
router.get('/',
  [
    query('status').optional().isIn(['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED']).withMessage('Statut invalide'),
    query('page').optional().isInt({ min: 1 }).withMessage('Page invalide'),
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limite invalide')
  ],
  handleValidationErrors,
  authenticateToken,
  async (req, res) => {
    try {
      const { status, page = 1, limit = 10 } = req.query;
      const skip = (Number(page) - 1) * Number(limit);

      const where: any = { userId: req.user!.id };
      if (status) where.status = status;

      const [bookings, total] = await Promise.all([
        prisma.booking.findMany({
          where,
          skip,
          take: Number(limit),
          include: {
            listing: {
              select: {
                id: true,
                title: true,
                type: true,
                location: true,
                pricePerNight: true,
                images: true,
                partner: {
                  select: {
                    companyName: true,
                    isVerified: true
                  }
                }
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          }
        }),
        prisma.booking.count({ where })
      ]);

      res.json({
        success: true,
        data: {
          bookings,
          pagination: {
            page: Number(page),
            limit: Number(limit),
            total,
            pages: Math.ceil(total / Number(limit))
          }
        }
      });

    } catch (error) {
      console.error('Get bookings error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des réservations'
      });
    }
  }
);

/**
 * @route   GET /api/bookings/:id
 * @desc    Récupérer une réservation par ID
 * @access  Private
 */
router.get('/:id',
  authenticateToken,
  async (req, res) => {
    try {
      const { id } = req.params;

      const booking = await prisma.booking.findFirst({
        where: {
          id,
          userId: req.user!.id
        },
        include: {
          listing: {
            include: {
              partner: {
                select: {
                  companyName: true,
                  isVerified: true,
                  user: {
                    select: {
                      firstName: true,
                      lastName: true,
                      phone: true
                    }
                  }
                }
              }
            }
          },
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true
            }
          }
        }
      });

      if (!booking) {
        return res.status(404).json({
          success: false,
          message: 'Réservation non trouvée'
        });
      }

      res.json({
        success: true,
        data: { booking }
      });

    } catch (error) {
      console.error('Get booking error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération de la réservation'
      });
    }
  }
);

/**
 * @route   PUT /api/bookings/:id/cancel
 * @desc    Annuler une réservation
 * @access  Private
 */
router.put('/:id/cancel',
  authenticateToken,
  async (req, res) => {
    try {
      const { id } = req.params;

      const booking = await prisma.booking.findFirst({
        where: {
          id,
          userId: req.user!.id,
          status: {
            in: ['PENDING', 'CONFIRMED']
          }
        }
      });

      if (!booking) {
        return res.status(404).json({
          success: false,
          message: 'Réservation non trouvée ou non annulable'
        });
      }

      // Vérifier si la réservation peut être annulée (au moins 24h avant le début)
      const now = new Date();
      const startDate = new Date(booking.startDate);
      const hoursUntilStart = (startDate.getTime() - now.getTime()) / (1000 * 60 * 60);

      if (hoursUntilStart < 24) {
        return res.status(400).json({
          success: false,
          message: 'Impossible d\'annuler moins de 24h avant le début'
        });
      }

      const updatedBooking = await prisma.booking.update({
        where: { id },
        data: { status: 'CANCELLED' },
        include: {
          listing: {
            select: {
              title: true,
              type: true
            }
          }
        }
      });

      res.json({
        success: true,
        message: 'Réservation annulée avec succès',
        data: { booking: updatedBooking }
      });

    } catch (error) {
      console.error('Cancel booking error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de l\'annulation de la réservation'
      });
    }
  }
);

/**
 * @route   GET /api/bookings/partner/manage
 * @desc    Récupérer les réservations des listings du partenaire
 * @access  Private (PARTENAIRE)
 */
router.get('/partner/manage',
  [
    query('status').optional().isIn(['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED']).withMessage('Statut invalide'),
    query('page').optional().isInt({ min: 1 }).withMessage('Page invalide'),
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limite invalide')
  ],
  handleValidationErrors,
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
      const { status, page = 1, limit = 10 } = req.query;
      const skip = (Number(page) - 1) * Number(limit);

      // Récupérer l'ID du partenaire
      const partnerProfile = await prisma.partnerProfile.findUnique({
        where: { userId: req.user!.id },
        select: { id: true }
      });

      if (!partnerProfile) {
        return res.status(404).json({
          success: false,
          message: 'Profil partenaire non trouvé'
        });
      }

      const where: any = {
        listing: {
          partnerId: partnerProfile.id
        }
      };
      if (status) where.status = status;

      const [bookings, total] = await Promise.all([
        prisma.booking.findMany({
          where,
          skip,
          take: Number(limit),
          include: {
            listing: {
              select: {
                id: true,
                title: true,
                type: true,
                location: true
              }
            },
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          }
        }),
        prisma.booking.count({ where })
      ]);

      res.json({
        success: true,
        data: {
          bookings,
          pagination: {
            page: Number(page),
            limit: Number(limit),
            total,
            pages: Math.ceil(total / Number(limit))
          }
        }
      });

    } catch (error) {
      console.error('Get partner bookings error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des réservations'
      });
    }
  }
);

/**
 * @route   PUT /api/bookings/:id/status
 * @desc    Mettre à jour le statut d'une réservation (partenaire)
 * @access  Private (PARTENAIRE)
 */
router.put('/:id/status',
  [
    body('status').isIn(['CONFIRMED', 'CANCELLED', 'COMPLETED']).withMessage('Statut invalide')
  ],
  handleValidationErrors,
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;

      // Vérifier que la réservation appartient au partenaire
      const booking = await prisma.booking.findFirst({
        where: {
          id,
          listing: {
            partner: {
              userId: req.user!.id
            }
          }
        }
      });

      if (!booking) {
        return res.status(404).json({
          success: false,
          message: 'Réservation non trouvée ou non autorisée'
        });
      }

      const updatedBooking = await prisma.booking.update({
        where: { id },
        data: { status },
        include: {
          listing: {
            select: {
              title: true,
              type: true
            }
          },
          user: {
            select: {
              firstName: true,
              lastName: true,
              email: true
            }
          }
        }
      });

      res.json({
        success: true,
        message: 'Statut de la réservation mis à jour',
        data: { booking: updatedBooking }
      });

    } catch (error) {
      console.error('Update booking status error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la mise à jour du statut'
      });
    }
  }
);

export default router;
