import { Router, Request, Response } from 'express';
import prisma from '../config/database';
import paystackService from '../services/paystack.service';

const router = Router();

/**
 * @route   POST /api/webhooks/paystack
 * @desc    Webhook Paystack pour traiter les événements de paiement
 * @access  Public (sécurisé par signature Paystack)
 */
router.post('/paystack', async (req: Request, res: Response) => {
  try {
    const signature = req.headers['x-paystack-signature'] as string;
    const payload = JSON.stringify(req.body);

    // Valider la signature du webhook
    if (!paystackService.validateWebhookSignature(payload, signature)) {
      console.error('Invalid Paystack webhook signature');
      return res.status(400).json({ success: false, message: 'Signature invalide' });
    }

    const event = req.body;

    console.log('Paystack webhook received:', event.event);

    switch (event.event) {
      case 'charge.success':
        await handleChargeSuccess(event.data);
        break;
      
      case 'charge.failed':
        await handleChargeFailed(event.data);
        break;
      
      case 'transfer.success':
        await handleTransferSuccess(event.data);
        break;
      
      case 'transfer.failed':
        await handleTransferFailed(event.data);
        break;
      
      default:
        console.log('Unhandled Paystack event:', event.event);
    }

    res.status(200).json({ success: true, message: 'Webhook traité avec succès' });

  } catch (error) {
    console.error('Webhook processing error:', error);
    res.status(500).json({ success: false, message: 'Erreur lors du traitement du webhook' });
  }
});

/**
 * Gère l'événement de paiement réussi
 */
async function handleChargeSuccess(transactionData: any) {
  try {
    const { reference, amount, status, metadata } = transactionData;

    console.log('Processing successful charge:', reference);

    // Trouver la réservation correspondante
    const booking = await prisma.booking.findFirst({
      where: { paystackReference: reference },
      include: {
        listing: {
          include: {
            partner: {
              select: {
                id: true,
                paystackSubaccountId: true
              }
            }
          }
        }
      }
    });

    if (!booking) {
      console.error('Booking not found for reference:', reference);
      return;
    }

    // Vérifier que le paiement est bien réussi
    if (status !== 'success') {
      console.error('Transaction not successful:', status);
      return;
    }

    // Vérifier le montant
    const expectedAmount = booking.totalPrice * 100; // Convertir en centimes
    if (amount !== expectedAmount) {
      console.error('Amount mismatch:', { expected: expectedAmount, received: amount });
      return;
    }

    // Mettre à jour le statut de la réservation
    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: 'CONFIRMED' }
    });

    console.log('Booking confirmed:', booking.id);

    // TODO: Envoyer des notifications email/SMS
    // TODO: Créer un transfert automatique vers le partenaire si nécessaire

  } catch (error) {
    console.error('Error handling charge success:', error);
  }
}

/**
 * Gère l'événement de paiement échoué
 */
async function handleChargeFailed(transactionData: any) {
  try {
    const { reference } = transactionData;

    console.log('Processing failed charge:', reference);

    // Trouver la réservation correspondante
    const booking = await prisma.booking.findFirst({
      where: { paystackReference: reference }
    });

    if (!booking) {
      console.error('Booking not found for reference:', reference);
      return;
    }

    // Mettre à jour le statut de la réservation
    await prisma.booking.update({
      where: { id: booking.id },
      data: { status: 'CANCELLED' }
    });

    console.log('Booking cancelled due to failed payment:', booking.id);

    // TODO: Envoyer des notifications email/SMS

  } catch (error) {
    console.error('Error handling charge failed:', error);
  }
}

/**
 * Gère l'événement de transfert réussi
 */
async function handleTransferSuccess(transferData: any) {
  try {
    const { reference, amount, recipient } = transferData;

    console.log('Transfer successful:', reference);

    // TODO: Mettre à jour le statut du transfert dans la base de données
    // TODO: Notifier le partenaire du transfert réussi

  } catch (error) {
    console.error('Error handling transfer success:', error);
  }
}

/**
 * Gère l'événement de transfert échoué
 */
async function handleTransferFailed(transferData: any) {
  try {
    const { reference, reason } = transferData;

    console.log('Transfer failed:', reference, reason);

    // TODO: Mettre à jour le statut du transfert dans la base de données
    // TODO: Notifier l'équipe de support

  } catch (error) {
    console.error('Error handling transfer failed:', error);
  }
}

/**
 * @route   POST /api/webhooks/paystack/verify
 * @desc    Vérifier manuellement le statut d'une transaction
 * @access  Private
 */
router.post('/paystack/verify', async (req: Request, res: Response) => {
  try {
    const { reference } = req.body;

    if (!reference) {
      return res.status(400).json({
        success: false,
        message: 'Référence de transaction requise'
      });
    }

    // Vérifier la transaction avec Paystack
    const transaction = await paystackService.verifyTransaction(reference);

    // Trouver la réservation correspondante
    const booking = await prisma.booking.findFirst({
      where: { paystackReference: reference },
      include: {
        listing: {
          select: {
            title: true,
            type: true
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

    // Mettre à jour le statut selon la réponse de Paystack
    let newStatus = booking.status;
    if (transaction.status === 'success') {
      newStatus = 'CONFIRMED';
    } else if (transaction.status === 'failed') {
      newStatus = 'CANCELLED';
    }

    if (newStatus !== booking.status) {
      await prisma.booking.update({
        where: { id: booking.id },
        data: { status: newStatus }
      });
    }

    res.json({
      success: true,
      data: {
        transaction,
        booking: {
          ...booking,
          status: newStatus
        }
      }
    });

  } catch (error) {
    console.error('Manual verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Erreur lors de la vérification'
    });
  }
});

export default router;
