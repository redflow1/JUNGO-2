import { Router } from 'express';
import { body } from 'express-validator';
import prisma from '../config/database';
import paystackService from '../services/paystack.service';
import { authenticateToken, requireRole } from '../middleware/auth.middleware';
import { handleValidationErrors } from '../middleware/validation.middleware';

const router = Router();

// Validation rules
const createPartnerProfileValidation = [
  body('companyName').notEmpty().trim().withMessage('Nom de l\'entreprise requis'),
  body('businessName').notEmpty().trim().withMessage('Nom commercial requis'),
  body('settlementBank').notEmpty().trim().withMessage('Banque de règlement requise'),
  body('accountNumber').notEmpty().trim().withMessage('Numéro de compte requis'),
  body('primaryContactName').notEmpty().trim().withMessage('Nom du contact principal requis'),
  body('primaryContactEmail').isEmail().normalizeEmail().withMessage('Email du contact principal invalide'),
  body('primaryContactPhone').isMobilePhone().withMessage('Téléphone du contact principal invalide'),
  body('description').optional().trim()
];

/**
 * @route   POST /api/partners/profile
 * @desc    Créer un profil partenaire avec sous-compte Paystack
 * @access  Private (PARTENAIRE)
 */
router.post('/profile', 
  createPartnerProfileValidation,
  handleValidationErrors,
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
      const {
        companyName,
        businessName,
        settlementBank,
        accountNumber,
        primaryContactName,
        primaryContactEmail,
        primaryContactPhone,
        description
      } = req.body;

      // Vérifier si l'utilisateur a déjà un profil partenaire
      const existingProfile = await prisma.partnerProfile.findUnique({
        where: { userId: req.user!.id }
      });

      if (existingProfile) {
        return res.status(400).json({
          success: false,
          message: 'Profil partenaire déjà existant'
        });
      }

      // Créer le sous-compte Paystack
      const subaccountData = {
        business_name: businessName,
        settlement_bank: settlementBank,
        account_number: accountNumber,
        percentage_charge: 90, // 90% pour le partenaire, 10% pour Jungo
        primary_contact_name: primaryContactName,
        primary_contact_email: primaryContactEmail,
        primary_contact_phone: primaryContactPhone,
        description: description || `Profil partenaire pour ${companyName}`
      };

      const paystackSubaccount = await paystackService.createSubaccount(subaccountData);

      // Créer le profil partenaire
      const partnerProfile = await prisma.partnerProfile.create({
        data: {
          userId: req.user!.id,
          companyName,
          paystackSubaccountId: paystackSubaccount.subaccount_code
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              phone: true
            }
          }
        }
      });

      res.status(201).json({
        success: true,
        message: 'Profil partenaire créé avec succès',
        data: {
          partnerProfile,
          paystackSubaccount: {
            subaccount_code: paystackSubaccount.subaccount_code,
            business_name: paystackSubaccount.business_name,
            percentage_charge: paystackSubaccount.percentage_charge
          }
        }
      });

    } catch (error) {
      console.error('Create partner profile error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la création du profil partenaire'
      });
    }
  }
);

/**
 * @route   GET /api/partners/profile
 * @desc    Récupérer le profil partenaire
 * @access  Private (PARTENAIRE)
 */
router.get('/profile', 
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
      const partnerProfile = await prisma.partnerProfile.findUnique({
        where: { userId: req.user!.id },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              phone: true
            }
          },
          listings: {
            select: {
              id: true,
              title: true,
              type: true,
              pricePerNight: true,
              location: true,
              isActive: true,
              createdAt: true
            }
          }
        }
      });

      if (!partnerProfile) {
        return res.status(404).json({
          success: false,
          message: 'Profil partenaire non trouvé'
        });
      }

      res.json({
        success: true,
        data: { partnerProfile }
      });

    } catch (error) {
      console.error('Get partner profile error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération du profil partenaire'
      });
    }
  }
);

/**
 * @route   PUT /api/partners/profile
 * @desc    Mettre à jour le profil partenaire
 * @access  Private (PARTENAIRE)
 */
router.put('/profile',
  [
    body('companyName').optional().trim().notEmpty().withMessage('Nom de l\'entreprise invalide')
  ],
  handleValidationErrors,
  authenticateToken,
  requireRole(['PARTENAIRE']),
  async (req, res) => {
    try {
      const { companyName } = req.body;
      const updateData: any = {};

      if (companyName) updateData.companyName = companyName;

      const partnerProfile = await prisma.partnerProfile.update({
        where: { userId: req.user!.id },
        data: updateData,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              phone: true
            }
          }
        }
      });

      res.json({
        success: true,
        message: 'Profil partenaire mis à jour avec succès',
        data: { partnerProfile }
      });

    } catch (error) {
      console.error('Update partner profile error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la mise à jour du profil partenaire'
      });
    }
  }
);

/**
 * @route   GET /api/partners/dashboard
 * @desc    Récupérer les statistiques du dashboard partenaire
 * @access  Private (PARTENAIRE)
 */
router.get('/dashboard',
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

      // Statistiques des listings
      const totalListings = await prisma.listing.count({
        where: { partnerId: partnerProfile.id }
      });

      const activeListings = await prisma.listing.count({
        where: { 
          partnerId: partnerProfile.id,
          isActive: true 
        }
      });

      // Statistiques des réservations
      const totalBookings = await prisma.booking.count({
        where: {
          listing: {
            partnerId: partnerProfile.id
          }
        }
      });

      const confirmedBookings = await prisma.booking.count({
        where: {
          listing: {
            partnerId: partnerProfile.id
          },
          status: 'CONFIRMED'
        }
      });

      const pendingBookings = await prisma.booking.count({
        where: {
          listing: {
            partnerId: partnerProfile.id
          },
          status: 'PENDING'
        }
      });

      // Revenus (calculés à partir des réservations confirmées)
      const revenueData = await prisma.booking.aggregate({
        where: {
          listing: {
            partnerId: partnerProfile.id
          },
          status: 'CONFIRMED'
        },
        _sum: {
          totalPrice: true
        }
      });

      const totalRevenue = revenueData._sum.totalPrice || 0;
      const partnerRevenue = (totalRevenue * 90) / 100; // 90% pour le partenaire

      res.json({
        success: true,
        data: {
          listings: {
            total: totalListings,
            active: activeListings,
            inactive: totalListings - activeListings
          },
          bookings: {
            total: totalBookings,
            confirmed: confirmedBookings,
            pending: pendingBookings,
            cancelled: totalBookings - confirmedBookings - pendingBookings
          },
          revenue: {
            total: totalRevenue,
            partner: partnerRevenue,
            jungo: totalRevenue - partnerRevenue
          }
        }
      });

    } catch (error) {
      console.error('Get dashboard error:', error);
      res.status(500).json({
        success: false,
        message: 'Erreur lors de la récupération des statistiques'
      });
    }
  }
);

export default router;
