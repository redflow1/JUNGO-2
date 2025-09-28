import axios, { AxiosResponse } from 'axios';
import { 
  PaystackSubaccount, 
  PaystackTransaction, 
  CreateSubaccountData, 
  InitializePaymentData,
  PaymentSplit 
} from '../types';

class PaystackService {
  private baseURL = 'https://api.paystack.co';
  private secretKey: string;
  private publicKey: string;

  constructor() {
    this.secretKey = process.env.PAYSTACK_SECRET_KEY || '';
    this.publicKey = process.env.PAYSTACK_PUBLIC_KEY || '';
    
    if (!this.secretKey || !this.publicKey) {
      throw new Error('Paystack keys are required');
    }
  }

  private getHeaders() {
    return {
      'Authorization': `Bearer ${this.secretKey}`,
      'Content-Type': 'application/json'
    };
  }

  /**
   * Crée un sous-compte Paystack pour un partenaire
   */
  async createSubaccount(partnerInfo: CreateSubaccountData): Promise<PaystackSubaccount> {
    try {
      const response: AxiosResponse<{ status: boolean; data: PaystackSubaccount }> = 
        await axios.post(`${this.baseURL}/subaccount`, partnerInfo, {
          headers: this.getHeaders()
        });

      if (!response.data.status) {
        throw new Error('Failed to create subaccount');
      }

      return response.data.data;
    } catch (error: any) {
      console.error('Error creating Paystack subaccount:', error.response?.data || error.message);
      throw new Error(`Failed to create subaccount: ${error.response?.data?.message || error.message}`);
    }
  }

  /**
   * Récupère les détails d'un sous-compte
   */
  async getSubaccount(subaccountCode: string): Promise<PaystackSubaccount> {
    try {
      const response: AxiosResponse<{ status: boolean; data: PaystackSubaccount }> = 
        await axios.get(`${this.baseURL}/subaccount/${subaccountCode}`, {
          headers: this.getHeaders()
        });

      if (!response.data.status) {
        throw new Error('Failed to get subaccount');
      }

      return response.data.data;
    } catch (error: any) {
      console.error('Error getting Paystack subaccount:', error.response?.data || error.message);
      throw new Error(`Failed to get subaccount: ${error.response?.data?.message || error.message}`);
    }
  }

  /**
   * Initialise un paiement avec split automatique
   */
  async initializePayment(paymentData: InitializePaymentData): Promise<{ authorization_url: string; access_code: string; reference: string }> {
    try {
      const response: AxiosResponse<{ 
        status: boolean; 
        data: { 
          authorization_url: string; 
          access_code: string; 
          reference: string 
        } 
      }> = await axios.post(`${this.baseURL}/transaction/initialize`, paymentData, {
        headers: this.getHeaders()
      });

      if (!response.data.status) {
        throw new Error('Failed to initialize payment');
      }

      return response.data.data;
    } catch (error: any) {
      console.error('Error initializing payment:', error.response?.data || error.message);
      throw new Error(`Failed to initialize payment: ${error.response?.data?.message || error.message}`);
    }
  }

  /**
   * Vérifie le statut d'une transaction
   */
  async verifyTransaction(reference: string): Promise<PaystackTransaction> {
    try {
      const response: AxiosResponse<{ status: boolean; data: PaystackTransaction }> = 
        await axios.get(`${this.baseURL}/transaction/verify/${reference}`, {
          headers: this.getHeaders()
        });

      if (!response.data.status) {
        throw new Error('Failed to verify transaction');
      }

      return response.data.data;
    } catch (error: any) {
      console.error('Error verifying transaction:', error.response?.data || error.message);
      throw new Error(`Failed to verify transaction: ${error.response?.data?.message || error.message}`);
    }
  }

  /**
   * Crée un code de split pour la répartition automatique des paiements
   */
  async createSplitCode(subaccountCode: string, splitPercentage: number): Promise<string> {
    try {
      const splitData = {
        name: `Jungo Split - ${subaccountCode}`,
        type: 'percentage',
        currency: 'XOF',
        subaccounts: [
          {
            subaccount: subaccountCode,
            share: splitPercentage
          }
        ]
      };

      const response: AxiosResponse<{ status: boolean; data: { split_code: string } }> = 
        await axios.post(`${this.baseURL}/split`, splitData, {
          headers: this.getHeaders()
        });

      if (!response.data.status) {
        throw new Error('Failed to create split code');
      }

      return response.data.data.split_code;
    } catch (error: any) {
      console.error('Error creating split code:', error.response?.data || error.message);
      throw new Error(`Failed to create split code: ${error.response?.data?.message || error.message}`);
    }
  }

  /**
   * Calcule la répartition des paiements (10% Jungo, 90% partenaire)
   */
  calculatePaymentSplit(totalAmount: number): { jungoAmount: number; partnerAmount: number } {
    const commissionPercentage = parseFloat(process.env.JUNGO_COMMISSION_PERCENTAGE || '10');
    const jungoAmount = (totalAmount * commissionPercentage) / 100;
    const partnerAmount = totalAmount - jungoAmount;

    return {
      jungoAmount: Math.round(jungoAmount),
      partnerAmount: Math.round(partnerAmount)
    };
  }

  /**
   * Valide la signature du webhook Paystack
   */
  validateWebhookSignature(payload: string, signature: string): boolean {
    const crypto = require('crypto');
    const webhookSecret = process.env.PAYSTACK_WEBHOOK_SECRET || '';
    
    if (!webhookSecret) {
      console.warn('PAYSTACK_WEBHOOK_SECRET not configured');
      return false;
    }

    const hash = crypto
      .createHmac('sha512', webhookSecret)
      .update(payload)
      .digest('hex');

    return hash === signature;
  }
}

export default new PaystackService();
