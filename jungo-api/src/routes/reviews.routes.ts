import { Router } from 'express';
import { body, query } from 'express-validator';
import prisma from '../config/database';
import { authenticateToken } from '../middleware/auth.middleware';
import { handleValidationErrors } from '../middleware/validation.middleware';

const router = Router();

// Validation rules
const createReviewValidation = [
  body('listingId').notEmpty().withMessage('ID du listing requis'),
  body('rating').isInt({ min: 1, max: 5 }).withMessage('Note invalide (1-5)'),
  body('comment').optional().trim().isLength({ max: 500 }).withMessage('Commentaire trop long (max 500 caractères)')
];

/**
 * @route   POST /api/reviews
 * @desc    Créer un avis
 * @access  Private
 */
router.post('/',
  createReviewValidation,
  handleValidationErrors,
  authenticateToken,
  async (req, res) => {
    try {
      const { listingId, rating, comment } = req.body;

      // Vérifier que le listing existe
      const listing = await prisma.listing.findUnique({
        where: { id: listingId }
      });

      if (!listing) {
        return res.status(404).json({
          success: false,
          message: 'Listing non trouvé'
        });
      }

      // Vérifier que l'utilisateur a une réservation confirmée pour ce listing
      const booking = await prisma.booking.findFirst({
        where: {
          userId: req.user!.id,
          listingId,
          status: 'CONFIRMED'
        }
      });

      if (!booking) {
        return res.status(400).json({
          success: false,
          message: 'Vous devez avoir une réservation confirmée pour laisser un avis'
        });
      }

      // Vérifier si l'utilisateur a déjà laissé un avis pour ce listing
      const existingReview = await prisma.review.findFirst({
        where: {
          userId: req.user!.id,
          listingId
        }
      });

      if (existingReview) {
        return res.status(400).json({
          success: false,
          message: 'Vous avez déjà laissé un avis pour ce listing'
        });
      }

      const review = await prisma.review.create({
        data: {
          rating,
          comment,
          userId: req.user!.id,
          listingId
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true
            }
          },
          listing: {
            select: {
              id: true,
              title: true,
              type: true
            }
          }
        }
      });

      res.status(201).json({
        success: true,
        message: 'Avis créé avec succès',
        data: { review }
      });

    } catch (error) {
      console.error('Create review error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la création de l\'avis'
      });
    }
  }
);

/**
 * @route   GET /api/reviews/listing/:listingId
 * @desc    Récupérer les avis d'un listing
 * @access  Public
 */
router.get('/listing/:listingId',
  [
    query('page').optional().isInt({ min: 1 }).withMessage('Page invalide'),
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limite invalide')
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const { listingId } = req.params;
      const { page = 1, limit = 10 } = req.query;
      const skip = (Number(page) - 1) * Number(limit);

      // Vérifier que le listing existe
      const listing = await prisma.listing.findUnique({
        where: { id: listingId },
        select: { id: true, title: true }
      });

      if (!listing) {
        return res.status(404).json({
          success: false,
          message: 'Listing non trouvé'
        });
      }

      const [reviews, total] = await Promise.all([
        prisma.review.findMany({
          where: { listingId },
          skip,
          take: Number(limit),
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          }
        }),
        prisma.review.count({ where: { listingId } })
      ]);

      // Calculer la note moyenne
      const averageRating = reviews.length > 0
        ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
        : 0;

      res.json({
        success: true,
        data: {
          listing: {
            id: listing.id,
            title: listing.title
          },
          reviews,
          averageRating: Math.round(averageRating * 10) / 10,
          totalReviews: total,
          pagination: {
            page: Number(page),
            limit: Number(limit),
            total,
            pages: Math.ceil(total / Number(limit))
          }
        }
      });

    } catch (error) {
      console.error('Get listing reviews error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des avis'
      });
    }
  }
);

/**
 * @route   GET /api/reviews/user
 * @desc    Récupérer les avis de l'utilisateur connecté
 * @access  Private
 */
router.get('/user',
  [
    query('page').optional().isInt({ min: 1 }).withMessage('Page invalide'),
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limite invalide')
  ],
  handleValidationErrors,
  authenticateToken,
  async (req, res) => {
    try {
      const { page = 1, limit = 10 } = req.query;
      const skip = (Number(page) - 1) * Number(limit);

      const [reviews, total] = await Promise.all([
        prisma.review.findMany({
          where: { userId: req.user!.id },
          skip,
          take: Number(limit),
          include: {
            listing: {
              select: {
                id: true,
                title: true,
                type: true,
                location: true,
                images: true
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          }
        }),
        prisma.review.count({ where: { userId: req.user!.id } })
      ]);

      res.json({
        success: true,
        data: {
          reviews,
          pagination: {
            page: Number(page),
            limit: Number(limit),
            total,
            pages: Math.ceil(total / Number(limit))
          }
        }
      });

    } catch (error) {
      console.error('Get user reviews error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des avis'
      });
    }
  }
);

/**
 * @route   PUT /api/reviews/:id
 * @desc    Mettre à jour un avis
 * @access  Private (propriétaire)
 */
router.put('/:id',
  [
    body('rating').optional().isInt({ min: 1, max: 5 }).withMessage('Note invalide (1-5)'),
    body('comment').optional().trim().isLength({ max: 500 }).withMessage('Commentaire trop long (max 500 caractères)')
  ],
  handleValidationErrors,
  authenticateToken,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { rating, comment } = req.body;

      // Vérifier que l'avis existe et appartient à l'utilisateur
      const existingReview = await prisma.review.findFirst({
        where: {
          id,
          userId: req.user!.id
        }
      });

      if (!existingReview) {
        return res.status(404).json({
          success: false,
          message: 'Avis non trouvé ou non autorisé'
        });
      }

      const updateData: any = {};
      if (rating !== undefined) updateData.rating = rating;
      if (comment !== undefined) updateData.comment = comment;

      const review = await prisma.review.update({
        where: { id },
        data: updateData,
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true
            }
          },
          listing: {
            select: {
              id: true,
              title: true,
              type: true
            }
          }
        }
      });

      res.json({
        success: true,
        message: 'Avis mis à jour avec succès',
        data: { review }
      });

    } catch (error) {
      console.error('Update review error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la mise à jour de l\'avis'
      });
    }
  }
);

/**
 * @route   DELETE /api/reviews/:id
 * @desc    Supprimer un avis
 * @access  Private (propriétaire)
 */
router.delete('/:id',
  authenticateToken,
  async (req, res) => {
    try {
      const { id } = req.params;

      // Vérifier que l'avis existe et appartient à l'utilisateur
      const existingReview = await prisma.review.findFirst({
        where: {
          id,
          userId: req.user!.id
        }
      });

      if (!existingReview) {
        return res.status(404).json({
          success: false,
          message: 'Avis non trouvé ou non autorisé'
        });
      }

      await prisma.review.delete({
        where: { id }
      });

      res.json({
        success: true,
        message: 'Avis supprimé avec succès'
      });

    } catch (error) {
      console.error('Delete review error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la suppression de l\'avis'
      });
    }
  }
);

export default router;
