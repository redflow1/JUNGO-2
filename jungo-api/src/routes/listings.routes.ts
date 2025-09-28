import { Router } from 'express';
import { body, query } from 'express-validator';
import prisma from '../config/database';
import { authenticateToken, requireRole } from '../middleware/auth.middleware';
import { handleValidationErrors } from '../middleware/validation.middleware';

const router = Router();

// Validation rules
const createListingValidation = [
  body('title').notEmpty().trim().withMessage('Titre requis'),
  body('description').notEmpty().trim().withMessage('Description requise'),
  body('pricePerNight').isFloat({ min: 0 }).withMessage('Prix par nuit invalide'),
  body('location').notEmpty().trim().withMessage('Localisation requise'),
  body('type').isIn(['LOGEMENT', 'VOITURE', 'ACTIVITE']).withMessage('Type de listing invalide'),
  body('images').isArray({ min: 1 }).withMessage('Au moins une image requise'),
  body('amenities').optional().isArray().withMessage('Équipements invalides')
];

const updateListingValidation = [
  body('title').optional().trim().notEmpty().withMessage('Titre invalide'),
  body('description').optional().trim().notEmpty().withMessage('Description invalide'),
  body('pricePerNight').optional().isFloat({ min: 0 }).withMessage('Prix par nuit invalide'),
  body('location').optional().trim().notEmpty().withMessage('Localisation invalide'),
  body('images').optional().isArray({ min: 1 }).withMessage('Au moins une image requise'),
  body('amenities').optional().isArray().withMessage('Équipements invalides'),
  body('isActive').optional().isBoolean().withMessage('Statut actif invalide')
];

/**
 * @route   GET /api/listings
 * @desc    Récupérer tous les listings avec filtres
 * @access  Public
 */
router.get('/', 
  [
    query('type').optional().isIn(['LOGEMENT', 'VOITURE', 'ACTIVITE']).withMessage('Type invalide'),
    query('location').optional().trim().notEmpty().withMessage('Localisation invalide'),
    query('minPrice').optional().isFloat({ min: 0 }).withMessage('Prix minimum invalide'),
    query('maxPrice').optional().isFloat({ min: 0 }).withMessage('Prix maximum invalide'),
    query('page').optional().isInt({ min: 1 }).withMessage('Page invalide'),
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limite invalide')
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const {
        type,
        location,
        minPrice,
        maxPrice,
        page = 1,
        limit = 10
      } = req.query;

      const skip = (Number(page) - 1) * Number(limit);
      const where: any = { isActive: true };

      // Appliquer les filtres
      if (type) where.type = type;
      if (location) where.location = { contains: location as string, mode: 'insensitive' };
      if (minPrice || maxPrice) {
        where.pricePerNight = {};
        if (minPrice) where.pricePerNight.gte = Number(minPrice);
        if (maxPrice) where.pricePerNight.lte = Number(maxPrice);
      }

      const [listings, total] = await Promise.all([
        prisma.listing.findMany({
          where,
          skip,
          take: Number(limit),
          include: {
            partner: {
              select: {
                id: true,
                companyName: true,
                isVerified: true,
                user: {
                  select: {
                    firstName: true,
                    lastName: true
                  }
                }
              }
            },
            reviews: {
              select: {
                rating: true
              }
            },
            _count: {
              select: {
                reviews: true
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          }
        }),
        prisma.listing.count({ where })
      ]);

      // Calculer la note moyenne pour chaque listing
      const listingsWithRating = listings.map(listing => {
        const avgRating = listing.reviews.length > 0
          ? listing.reviews.reduce((sum, review) => sum + review.rating, 0) / listing.reviews.length
          : 0;

        return {
          ...listing,
          averageRating: Math.round(avgRating * 10) / 10,
          reviewCount: listing._count.reviews,
          reviews: undefined,
          _count: undefined
        };
      });

      res.json({
        success: true,
        data: {
          listings: listingsWithRating,
          pagination: {
            page: Number(page),
            limit: Number(limit),
            total,
            pages: Math.ceil(total / Number(limit))
          }
        }
      });

    } catch (error) {
      console.error('Get listings error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des listings'
      });
    }
  }
);

/**
 * @route   GET /api/listings/:id
 * @desc    Récupérer un listing par ID
 * @access  Public
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const listing = await prisma.listing.findUnique({
      where: { id },
      include: {
        partner: {
          select: {
            id: true,
            companyName: true,
            isVerified: true,
            user: {
              select: {
                firstName: true,
                lastName: true
              }
            }
          }
        },
        reviews: {
          include: {
            user: {
              select: {
                firstName: true,
                lastName: true
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          }
        },
        _count: {
          select: {
            reviews: true
          }
        }
      }
    });

    if (!listing) {
      return res.status(404).json({
        success: false,
        message: 'Listing non trouvé'
      });
    }

    // Calculer la note moyenne
    const avgRating = listing.reviews.length > 0
      ? listing.reviews.reduce((sum, review) => sum + review.rating, 0) / listing.reviews.length
      : 0;

    const listingWithRating = {
      ...listing,
      averageRating: Math.round(avgRating * 10) / 10,
      reviewCount: listing._count.reviews,
      _count: undefined
    };

    res.json({
      success: true,
      data: { listing: listingWithRating }
    });

  } catch (error) {
    console.error('Get listing error:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur lors de la récupération du listing'
    });
  }
});

/**
 * @route   POST /api/listings
 * @desc    Créer un nouveau listing
 * @access  Private (PARTENAIRE)
 */
router.post('/',
  createListingValidation,
  handleValidationErrors,
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
      const {
        title,
        description,
        pricePerNight,
        location,
        type,
        images,
        amenities = []
      } = req.body;

      // Vérifier que l'utilisateur a un profil partenaire
      const partnerProfile = await prisma.partnerProfile.findUnique({
        where: { userId: req.user!.id }
      });

      if (!partnerProfile) {
        return res.status(400).json({
          success: false,
          message: 'Profil partenaire requis pour créer un listing'
        });
      }

      const listing = await prisma.listing.create({
        data: {
          title,
          description,
          pricePerNight,
          location,
          type,
          images,
          amenities,
          partnerId: partnerProfile.id
        },
        include: {
          partner: {
            select: {
              id: true,
              companyName: true,
              isVerified: true
            }
          }
        }
      });

      res.status(201).json({
        success: true,
        message: 'Listing créé avec succès',
        data: { listing }
      });

    } catch (error) {
      console.error('Create listing error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la création du listing'
      });
    }
  }
);

/**
 * @route   PUT /api/listings/:id
 * @desc    Mettre à jour un listing
 * @access  Private (PARTENAIRE - propriétaire)
 */
router.put('/:id',
  updateListingValidation,
  handleValidationErrors,
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
      const { id } = req.params;
      const updateData = req.body;

      // Vérifier que le listing existe et appartient au partenaire
      const existingListing = await prisma.listing.findFirst({
        where: {
          id,
          partner: {
            userId: req.user!.id
          }
        }
      });

      if (!existingListing) {
        return res.status(404).json({
          success: false,
          message: 'Listing non trouvé ou non autorisé'
        });
      }

      const listing = await prisma.listing.update({
        where: { id },
        data: updateData,
        include: {
          partner: {
            select: {
              id: true,
              companyName: true,
              isVerified: true
            }
          }
        }
      });

      res.json({
        success: true,
        message: 'Listing mis à jour avec succès',
        data: { listing }
      });

    } catch (error) {
      console.error('Update listing error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la mise à jour du listing'
      });
    }
  }
);

/**
 * @route   DELETE /api/listings/:id
 * @desc    Supprimer un listing
 * @access  Private (PARTENAIRE - propriétaire)
 */
router.delete('/:id',
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
      const { id } = req.params;

      // Vérifier que le listing existe et appartient au partenaire
      const existingListing = await prisma.listing.findFirst({
        where: {
          id,
          partner: {
            userId: req.user!.id
          }
        }
      });

      if (!existingListing) {
        return res.status(404).json({
          success: false,
          message: 'Listing non trouvé ou non autorisé'
        });
      }

      await prisma.listing.delete({
        where: { id }
      });

      res.json({
        success: true,
        message: 'Listing supprimé avec succès'
      });

    } catch (error) {
      console.error('Delete listing error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la suppression du listing'
      });
    }
  }
);

/**
 * @route   GET /api/listings/partner/my-listings
 * @desc    Récupérer les listings du partenaire connecté
 * @access  Private (PARTENAIRE)
 */
router.get('/partner/my-listings',
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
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

      const listings = await prisma.listing.findMany({
        where: { partnerId: partnerProfile.id },
        include: {
          _count: {
            select: {
              bookings: true,
              reviews: true
            }
          }
        },
        orderBy: {
          createdAt: 'desc'
        }
      });

      res.json({
        success: true,
        data: { listings }
      });

    } catch (error) {
      console.error('Get partner listings error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des listings'
      });
    }
  }
);

export default router;
