const axios = require('axios');

const VALID_STATUSES = new Set(['VALID', 'VALIDATED']);

/**
 * Payment Service - SSLCommerz gateway calls only.
 * Business rules (which plan, which tenant, how much) live in the controller,
 * which takes them from our database, never from the browser or the IPN body.
 */
class PaymentService {
  constructor() {
    this.storeId = process.env.SSLCOMMERZ_STORE_ID || '';
    this.storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD || '';
    this.isLive = process.env.SSLCOMMERZ_IS_LIVE === 'true';
    this.baseUrl = this.isLive
      ? 'https://securepay.sslcommerz.com'
      : 'https://sandbox.sslcommerz.com';
  }

  /**
   * Start a gateway session.
   * @param {{tranId: string, amount: number, productName: string,
   *          customer: {name?: string, email?: string, phone?: string, address?: string}}} data
   * @returns {Promise<{paymentUrl: string, tranId: string}>}
   */
  async initiatePayment({ tranId, amount, productName, customer = {} }) {
    if (!this.storeId || !this.storePassword) {
      throw new Error('SSLCommerz configuration is missing');
    }

    const backend = process.env.BACKEND_URL || 'http://localhost:3040';
    const form = new URLSearchParams({
      store_id: this.storeId,
      store_passwd: this.storePassword,
      total_amount: String(amount),
      currency: 'BDT',
      tran_id: tranId,
      success_url: `${backend}/api/v1/payment/return/success`,
      fail_url: `${backend}/api/v1/payment/return/fail`,
      cancel_url: `${backend}/api/v1/payment/return/cancel`,
      ipn_url: `${backend}/api/v1/payment/ipn`,
      cus_name: customer.name || 'Customer',
      cus_email: customer.email || 'noreply@grameenbazaar.com',
      cus_add1: customer.address || 'Bangladesh',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: customer.phone || '',
      shipping_method: 'NO',
      product_name: productName,
      product_category: 'Subscription',
      product_profile: 'general',
    });

    let data;
    try {
      const response = await axios.post(`${this.baseUrl}/gwprocess/v4/api.php`, form.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 30000,
      });
      data = response.data;
    } catch (error) {
      console.error('[Payment] SSLCommerz error:', error.message);
      throw new Error('পেমেন্ট শুরু করতে ব্যর্থ হয়েছে');
    }

    if (typeof data === 'string') {
      const params = new URLSearchParams(data);
      data = { status: params.get('status'), GatewayPageURL: params.get('GatewayPageURL') };
    }
    const paymentUrl = data && (data.GatewayPageURL || data.gatewayPageURL);
    if (!data || String(data.status).toUpperCase() !== 'SUCCESS' || !paymentUrl) {
      throw new Error('পেমেন্ট শুরু করতে ব্যর্থ হয়েছে');
    }
    return { paymentUrl, tranId };
  }

  /**
   * Ask the gateway whether a payment is valid. Everything returned comes from
   * the gateway's validation response, never from the (unauthenticated) IPN body.
   * @returns {Promise<{verified: boolean, data?: {tranId, amount, currency, status, valId}}>}
   */
  async verifyPayment(ipnData = {}) {
    const valId = ipnData.val_id;
    if (!valId) return { verified: false };

    const response = await axios.get(`${this.baseUrl}/validator/api/validationserverAPI.php`, {
      params: { val_id: valId, store_id: this.storeId, store_passwd: this.storePassword, format: 'json' },
      timeout: 30000,
    });

    const body = response && response.data;
    if (!body || !VALID_STATUSES.has(body.status)) return { verified: false };

    return {
      verified: true,
      data: {
        tranId: body.tran_id,
        amount: Number(body.amount),
        currency: body.currency,
        status: body.status,
        valId: body.val_id,
      },
    };
  }
}

module.exports = new PaymentService();
