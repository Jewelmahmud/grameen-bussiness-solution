const crypto = require('crypto');
const paymentService = require('../services/paymentService');
const BusinessModel = require('../models/BusinessModel');
const PaymentModel = require('../models/PaymentModel');
const PaymentIntentModel = require('../models/PaymentIntentModel');
const { BILLING_PERIODS } = PaymentIntentModel;
const SubscriptionPlanModel = require('../models/SubscriptionPlanModel');
const SubscriptionLifecycleModel = require('../models/SubscriptionLifecycleModel');
const SubscriptionInvoiceModel = require('../models/SubscriptionInvoiceModel');
const TenantSettingsModel = require('../models/TenantSettingsModel');
const SafeQuery = require('../utils/safeQuery');
const { planSwitchQuote, todayInDhaka } = require('../billing/billingRules');

const CURRENCY = 'BDT';
const newTranId = () => `GB-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
const isTranId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);

/** Frontend page that shows the outcome of a payment (the gateway's return lands here). */
function resultUrl(tranId, outcome) {
  const frontend = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const params = new URLSearchParams();
  if (tranId) params.set('tran_id', tranId);
  if (outcome) params.set('outcome', outcome);
  const query = params.toString();
  return `${frontend}/business/dashboard/payment/result${query ? `?${query}` : ''}`;
}

/**
 * Subscription payments through SSLCommerz.
 * Price, unused-days credit, plan and tenant always come from our database;
 * the IPN is accepted only when the gateway-validated transaction matches an intent we created, once.
 */
class PaymentController {
  /** POST /api/v1/payment/initiate { planCode, period? } (planId accepted for older clients) */
  async initiate(req, res) {
    try {
      const planCode = req.body.planCode || req.body.planId;
      if (!planCode) {
        return res.status(400).json({ success: false, message: 'প্ল্যান নির্বাচন করুন' });
      }

      const plan = await SubscriptionPlanModel.getByCode(String(planCode));
      if (!plan || plan.is_active === false) {
        return res.status(404).json({ success: false, message: 'প্ল্যান পাওয়া যায়নি' });
      }

      const period = req.body.period || 'monthly';
      if (!BILLING_PERIODS.includes(period)) {
        return res.status(400).json({ success: false, message: 'বিলিং মেয়াদ সঠিক নয়' });
      }
      if (!(Number(plan.subscription_amount) > 0)) {
        return res.status(400).json({ success: false, message: 'এই প্ল্যানের জন্য পেমেন্ট প্রয়োজন নেই' });
      }
      const rawAmount = Number(period === 'annual' ? plan.annual_amount : plan.subscription_amount);
      if (!(rawAmount > 0)) {
        return res.status(400).json({ success: false, message: 'এই প্ল্যানের বার্ষিক মূল্য নেই' });
      }

      const tenantUuid = await TenantSettingsModel.getTenantUuidForUser(req.user.id);
      if (!tenantUuid) {
        return res.status(409).json({ success: false, message: 'আগে আপনার ব্যবসা সেটআপ সম্পন্ন করুন' });
      }

      let originalAmount = rawAmount;
      let creditAmount = 0;
      let amount = rawAmount;
      let billingAction = 'upgrade';

      const currentTenant = await SubscriptionLifecycleModel.getCurrentForTenant(tenantUuid);
      if (currentTenant && currentTenant.plan_code) {
        const currentPlan = currentTenant.plan_code === plan.code
          ? plan
          : await SubscriptionPlanModel.getByCode(currentTenant.plan_code);
        const quote = planSwitchQuote({
          currentTenant,
          currentPlan,
          targetPlan: plan,
          targetPeriod: period,
        });
        originalAmount = quote.originalAmount;
        creditAmount = quote.creditAmount;
        amount = quote.netPayable;
        billingAction = quote.action;
      }

      if (!(amount > 0)) {
        return res.status(400).json({
          success: false,
          code: 'CREDIT_COVERS_PLAN',
          message: 'আপনার অব্যবহৃত দিনের ক্রেডিট দিয়েই এই প্ল্যান চালু করা যাবে।',
        });
      }

      const tranId = newTranId();
      await PaymentIntentModel.create({
        tranId,
        tenantUuid,
        userId: req.user.id,
        planCode: plan.code,
        amount,
        originalAmount,
        creditAmount,
        billingAction,
        currency: CURRENCY,
        billingPeriod: period,
      });

      const session = await paymentService.initiatePayment({
        tranId,
        amount,
        productName: `Subscription: ${plan.name || plan.code}`,
        customer: {
          name: [req.user.firstName, req.user.lastName].filter(Boolean).join(' ') || undefined,
          email: req.user.email,
          phone: req.user.phone,
        },
      });

      return res.json({ success: true, data: { paymentUrl: session.paymentUrl, tranId } });
    } catch (error) {
      console.error('[Payment] Initiate error:', error.message);
      return res.status(500).json({ success: false, message: 'পেমেন্ট শুরু করতে ব্যর্থ হয়েছে' });
    }
  }

  /**
   * Applies a payment the gateway confirms, used by both the IPN and the browser's success return.
   * Only tran_id and val_id come from the caller; amount, plan, period and tenant come from the
   * gateway's validation and our intent row. markPaid flips a pending intent once, so whichever
   * of IPN / return arrives second changes nothing.
   * @returns {Promise<'applied'|'already'|'rejected'>}
   */
  async applyVerifiedPayment(postedTranId, valId) {
    if (!postedTranId || !valId) return 'rejected';
    const verification = await paymentService.verifyPayment({ val_id: valId });
    if (!verification.verified) return 'rejected';

    const paid = verification.data;
    if (paid.tranId !== postedTranId) return 'rejected';

    const intent = await PaymentIntentModel.findByTranId(paid.tranId);
    if (!intent) return 'rejected';

    if (paid.currency !== (intent.currency_code || CURRENCY)
      || !(Number(paid.amount) >= Number(intent.amount))) {
      console.warn('[Payment] amount/currency mismatch for', paid.tranId);
      return 'rejected';
    }

    const billingPeriod = intent.billing_period || 'monthly';

    // One transaction: if the plan switch, invoice or payment row fails, the intent stays pending,
    // the IPN is not acknowledged, and the gateway's retry (or the next return) can apply it.
    return SafeQuery.transaction(async (client) => {
      const marked = await PaymentIntentModel.markPaid(paid.tranId, paid.valId || valId, client);
      if (!marked) return 'already';

      const updated = await BusinessModel.updateSubscriptionPlan(
        intent.tenant_uuid,
        intent.plan_code,
        billingPeriod,
        client,
      );
      const synced = await SubscriptionLifecycleModel.syncBillingPeriodAndGrace(
        intent.tenant_uuid,
        billingPeriod,
        client,
      );

      await PaymentModel.ensurePaymentMethod(intent.tenant_uuid, client);
      const paymentMethodUuid = await PaymentModel.getPaymentMethodUuid(intent.tenant_uuid, client);
      await PaymentModel.createPayment({
        tenantUuid: intent.tenant_uuid,
        paymentNumber: `PAY-${Date.now()}`,
        referenceUuid: intent.tenant_uuid,
        amount: Number(intent.amount),
        transactionId: intent.tran_id,
        paymentMethodUuid,
      }, client);

      const periodStart = synced?.subscription_start_date
        || updated?.subscription_start_date
        || todayInDhaka();
      const periodEnd = synced?.subscription_end_date
        || updated?.subscription_end_date
        || null;

      await SubscriptionInvoiceModel.create({
        tenantUuid: intent.tenant_uuid,
        tranId: intent.tran_id,
        planCode: intent.plan_code,
        billingPeriod,
        billingAction: intent.billing_action || 'upgrade',
        originalAmount: Number(intent.original_amount ?? intent.amount),
        creditAmount: Number(intent.credit_amount || 0),
        netAmount: Number(intent.amount),
        currencyCode: intent.currency_code || CURRENCY,
        periodStart,
        periodEnd,
      }, client);

      return 'applied';
    });
  }

  /** POST /api/v1/payment/ipn (called by SSLCommerz; always answers 200) */
  async handleIPN(req, res) {
    try {
      const body = req.body || {};
      const outcome = await this.applyVerifiedPayment(body.tran_id, body.val_id);
      return res.status(200).send(outcome === 'applied' ? 'SUCCESS' : 'FAILED');
    } catch (error) {
      console.error('[Payment] IPN error:', error.message);
      return res.status(200).send('FAILED');
    }
  }

  /**
   * POST /api/v1/payment/return/:outcome (success | fail | cancel; the gateway POSTs the browser here).
   * Success applies a gateway-verified payment; fail/cancel change nothing. Always 303s to the app.
   */
  async handleReturn(req, res, outcome) {
    const body = req.body || {};
    const tranId = isTranId(body.tran_id) ? body.tran_id : null;
    if (outcome === 'success' && tranId) {
      try {
        await this.applyVerifiedPayment(tranId, typeof body.val_id === 'string' ? body.val_id : null);
      } catch (error) {
        console.error('[Payment] return verification error:', error.message);
      }
    }
    return res.redirect(303, resultUrl(tranId, outcome === 'success' ? null : outcome));
  }

  /** GET /api/v1/payment/success?tran_id= (status of the caller's own payment) */
  async success(req, res) {
    try {
      const intent = await PaymentIntentModel.findByTranId(String(req.query.tran_id));
      const tenantUuid = await TenantSettingsModel.getTenantUuidForUser(req.user.id);
      if (!intent || !tenantUuid || intent.tenant_uuid !== tenantUuid) {
        return res.status(404).json({ success: false, message: 'পেমেন্ট পাওয়া যায়নি' });
      }
      return res.json({
        success: true,
        data: {
          tranId: intent.tran_id, status: intent.status, planCode: intent.plan_code, billingPeriod: intent.billing_period || 'monthly',
        },
      });
    } catch (error) {
      console.error('[Payment] Success lookup error:', error.message);
      return res.status(500).json({ success: false, message: 'পেমেন্ট তথ্য লোড করতে ব্যর্থ' });
    }
  }
}

module.exports = new PaymentController();
