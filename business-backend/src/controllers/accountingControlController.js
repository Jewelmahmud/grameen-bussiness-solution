const TenantContext = require('../utils/tenantContext');
const AccountingControlModel = require('../models/AccountingControlModel');

function scopeFrom(ctx) {
  return { tenantUuid: ctx.tenantUuid, businessUuid: ctx.businessUuid };
}

class AccountingControlController {
  async listFiscalPeriods(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.listFiscalPeriods(scopeFrom(ctx));
      return res.json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'অর্থবছরের তালিকা লোড করতে ব্যর্থ');
    }
  }

  async createFiscalPeriod(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.createFiscalPeriod(scopeFrom(ctx), req.body || {});
      return res.status(201).json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'মেয়াদ তৈরি করতে ব্যর্থ');
    }
  }

  async closeFiscalPeriod(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.closeFiscalPeriod(scopeFrom(ctx), req.params.periodUuid, {
        postClosingEntry: req.body?.post_closing_entry !== false,
        userUuid: ctx.userUuid,
      });
      return res.json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'মেয়াদ বন্ধ করতে ব্যর্থ');
    }
  }

  async listBankAccounts(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.listBankAccounts(scopeFrom(ctx));
      return res.json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'ব্যাংক অ্যাকাউন্ট লোড করতে ব্যর্থ');
    }
  }

  async createBankAccount(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.createBankAccount(scopeFrom(ctx), req.body || {}, ctx.userUuid);
      return res.status(201).json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'ব্যাংক অ্যাকাউন্ট তৈরি করতে ব্যর্থ');
    }
  }

  async getBankBook(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.getBankBook(scopeFrom(ctx), req.params.bankAccountUuid, {
        startDate: req.query.start_date,
        endDate: req.query.end_date,
      });
      return res.json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'ব্যাংক বুক লোড করতে ব্যর্থ');
    }
  }

  async reconcileBankAccount(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.reconcileBankAccount(
        scopeFrom(ctx),
        req.params.bankAccountUuid,
        req.body || {},
        ctx.userUuid,
      );
      return res.status(201).json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'ব্যাংক রিকনসিলিয়েশন সংরক্ষণ করতে ব্যর্থ');
    }
  }

  async listCheques(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.listCheques(scopeFrom(ctx), {
        status: req.query.status,
        direction: req.query.direction,
      });
      return res.json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'চেক তালিকা লোড করতে ব্যর্থ');
    }
  }

  async createCheque(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.createCheque(scopeFrom(ctx), req.body || {}, ctx.userUuid);
      return res.status(201).json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'চেক সংরক্ষণ করতে ব্যর্থ');
    }
  }

  async updateChequeStatus(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.updateChequeStatus(
        scopeFrom(ctx),
        req.params.chequeUuid,
        {
          status: req.body?.status,
          clearedDate: req.body?.cleared_date,
          notes: req.body?.notes,
        },
        ctx.userUuid,
      );
      return res.json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'চেকের স্ট্যাটাস পরিবর্তন করতে ব্যর্থ');
    }
  }

  async listPettyCash(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.listPettyCash(scopeFrom(ctx));
      return res.json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'পেটি ক্যাশ লোড করতে ব্যর্থ');
    }
  }

  async createPettyCashVoucher(req, res) {
    try {
      const ctx = await TenantContext.resolve(req);
      const data = await AccountingControlModel.createPettyCashVoucher(scopeFrom(ctx), req.body || {}, ctx.userUuid);
      return res.status(201).json({ success: true, data });
    } catch (err) {
      return TenantContext.sendError(res, err, 'পেটি ক্যাশ ভাউচার তৈরি করতে ব্যর্থ');
    }
  }
}

module.exports = new AccountingControlController();
