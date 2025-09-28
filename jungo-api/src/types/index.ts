export interface PaystackSubaccount {
  id: number;
  subaccount_code: string;
  business_name: string;
  description: string;
  primary_contact_name: string;
  primary_contact_email: string;
  primary_contact_phone: string;
  metadata: any;
  percentage_charge: number;
  settlement_bank: string;
  account_number: string;
  created_at: string;
  updated_at: string;
}

export interface PaystackTransaction {
  id: number;
  domain: string;
  status: string;
  reference: string;
  amount: number;
  message: string;
  gateway_response: string;
  paid_at: string;
  created_at: string;
  channel: string;
  currency: string;
  ip_address: string;
  metadata: any;
  log: any;
  fees: number;
  fees_split: any;
  authorization: any;
  customer: any;
  plan: any;
  split: any;
  order_id: any;
  paidAt: string;
  createdAt: string;
  requested_amount: number;
  pos_transaction_data: any;
  source: any;
  fees_breakdown: any;
  transaction_date: string;
  plan_object: any;
  subaccount: any;
}

export interface PaystackWebhookEvent {
  event: string;
  data: PaystackTransaction;
}

export interface CreateSubaccountData {
  business_name: string;
  settlement_bank: string;
  account_number: string;
  percentage_charge: number;
  primary_contact_name: string;
  primary_contact_email: string;
  primary_contact_phone: string;
  description?: string;
}

export interface InitializePaymentData {
  email: string;
  amount: number;
  reference: string;
  callback_url?: string;
  metadata?: any;
  subaccount?: string;
  split_code?: string;
}

export interface PaymentSplit {
  subaccount: string;
  share: number;
}

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}
