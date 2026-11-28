const SaleModel = require('../models/SaleModel');
const TenantContext = require('../utils/tenantContext');
const { buildOfflineBatchSale, summarizeBatchResults } = require('../pos/posSyncRules');

/**
 * Sale Controller - /sales and /pos/* endpoints
 *
 * Consumed by:
 * - business-mobile  POST /sales/pos (checkout), GET /sales
 * - business-frontend posService POST/GET /pos/sales, check-stock, sync, reports
 * - business-pos (WPF) GET /pos/products, GET /pos/products/barcode/:barcode,
 *                      POST /sales/pos, POST /sales/pos/batch
 */
class SaleController {
  /**
   * Shared body parser for sale creation payloads (union of client shapes).
   */
  static parseSaleBody(req) {
    const body = req.body || {};
    return {
      warehouseUuid: body.warehouse_uuid || body.warehouseUuid || null,
      items: body.items || [],
      subtotal: body.subtotal !== undefined ? Number(body.subtotal) : null,
      discountAmount: Number(body.discount_amount ?? body.discountAmount ?? 0) || 0,
      taxAmount: Number(body.tax_amount ?? body.taxAmount ?? 0) || 0,
      totalAmount:
        body.total_amount !== undefined
          ? Number(body.total_amount)
          : body.totalAmount !== undefined
            ? Number(body.totalAmount)
            : null,
      paymentMethod: body.payment_method || body.paymentMethod || body.payment_type || body.paymentType || 'cash',
      status: body.status || 'completed',
      saleType: body.sale_type || body.saleType || 'pos',
      customerInfo: body.customer_info || body.customerInfo || body.customer || null,
      customerId: body.customer_uuid || body.customerId || body.customer_id || null,
      dueDate: body.due_date || body.dueDate || null,
      loyaltyRedeemPoints: Number(body.loyalty_redeem_points ?? body.loyaltyRedeemPoints ?? 0) || 0,
      notes: body.notes || null,
      salespersonUuid: body.salesperson_uuid || body.salespersonUuid || null,
      ...SaleController.parseChannel(req, body),
    };
  }

  /** Sales channel (routes may force one) and the client-generated sale id for idempotent uploads. */
  static parseChannel(req, body) {
    return {
      channel: req.forceChannel || body.channel || 'pos',
      clientUuid: body.client_uuid || body.clientUuid || body.client_id || body.clientId || null,
    };
  }

  /**
   * POST /api/v1/sales/pos and /api/v1/pos/sales
   * Route sets req.autoDeductInventory to decide stock behaviour.
   */
  async createPosSale(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const parsed = SaleController.parseSaleBody(req);

      const order = await SaleModel.createOrder({
        ...scope,
        userId: req.user?.id || null,
        deductInventory: req.autoDeductInventory === true,
        ...parsed,
      });

      // Response shape kept backward-friendly for C#/mobile clients
      const result = {
        id: order.order_uuid,
        order_uuid: order.order_uuid,
        order_number: order.order_number,
        total_amount: Number(order.total_amount),
        paid_amount: Number(order.paid_amount),
        due_amount: Number(order.due_amount),
        status: order.status,
        payment_status: order.payment_status,
        created_at: order.created_at,
        items: order.items,
        ...(order.loyalty ? { loyalty: order.loyalty } : {}),
        duplicate: Boolean(order.duplicate),
      };

      // A retried upload of a sale that is already stored is not a new sale.
      return res.status(order.duplicate ? 200 : 201).json({
        success: true,
        data: result,
        message: order.duplicate ? 'এই বিক্রয় আগেই সংরক্ষিত হয়েছে' : 'বিক্রয় সফলভাবে সম্পন্ন হয়েছে',
      });
    } catch (error) {
      // Model 4xx messages (serial / IMEI problems) reach the cashier; DB errors never do.
      if (!error || !error.statusCode) {
        console.error('[Sale] create failed:', error && error.message);
        return res.status(500).json({ success: false, message: 'বিক্রয় সম্পন্ন করতে ব্যর্থ' });
      }
      return TenantContext.sendError(res, error, 'বিক্রয় সম্পন্ন করতে ব্যর্থ');
    }
  }

  /**
   * POST /api/v1/sales/pos/batch and /api/v1/pos/sync/offline-sales
   * Body: { sales: [ {...saleBody} ] } or a bare array (for POS desktop sync).
   */
  async batchCreateSales(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const body = req.body || {};
      const sales = Array.isArray(body) ? body : body.sales;

      if (!Array.isArray(sales) || sales.length === 0) {
        return res.status(400).json({ success: false, message: 'sales array is required' });
      }

      const results = [];
      for (const sale of sales) {
        const prepared = buildOfflineBatchSale(sale, req);
        try {
          const order = await SaleModel.createOrder({
            ...scope,
            userId: req.user?.id || sale.cashierId || sale.cashier_id || null,
            deductInventory: true,
            ...prepared,
          });
          results.push({
            success: true,
            duplicate: Boolean(order.duplicate),
            client_uuid: prepared.clientUuid,
            id: order.order_uuid,
            order_uuid: order.order_uuid,
            order_number: order.order_number,
          });
        } catch (saleError) {
          if (!saleError || !saleError.statusCode) console.error('[Sale] batch item failed:', saleError && saleError.message);
          results.push({
            success: false,
            client_uuid: prepared.clientUuid,
            error: saleError && saleError.statusCode ? saleError.message : 'বিক্রয় সংরক্ষণ ব্যর্থ',
          });
        }
      }

      const summary = summarizeBatchResults(results);
      return res.status(summary.statusCode).json({
        success: true,
        created: summary.created,
        duplicates: summary.duplicates,
        failed: summary.failed,
        results,
        message: `${summary.created}/${sales.length} বিক্রয় সিঙ্ক হয়েছে`,
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'অফলাইন বিক্রয় সিঙ্ক করতে ব্যর্থ');
    }
  }

  /** GET /sales and GET /pos/sales */
  async listSales(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const limit = Math.min(Number(req.query.limit) || 20, 200);
      const offset = Number(req.query.offset) || 0;
      const sales = await SaleModel.listOrders({
        ...scope,
        limit,
        offset,
        startDate: req.query.start_date || req.query.startDate || null,
        endDate: req.query.end_date || req.query.endDate || null,
      });
      return res.json({
        success: true,
        data: sales.map((order) => ({
          ...order,
          total_amount: Number(order.total_amount),
          paid_amount: Number(order.paid_amount),
          due_amount: Number(order.due_amount),
        })),
        meta: { limit, offset, count: sales.length },
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বিক্রয় তালিকা লোড করতে ব্যর্থ');
    }
  }

  /** GET /pos/sales/:saleId */
  async getSale(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const sale = await SaleModel.getOrderByUuid(scope, req.params.saleId || req.params.orderUuid);
      if (!sale) {
        return res.status(404).json({ success: false, message: 'বিক্রয় পাওয়া যায়নি' });
      }
      return res.json({ success: true, data: sale });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বিক্রয় লোড করতে ব্যর্থ');
    }
  }

  /** PATCH /pos/sales/:saleId/status */
  async updateSaleStatus(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const status = req.body?.status;
      if (!status) {
        return res.status(400).json({ success: false, message: 'status প্রয়োজন' });
      }
      const updated = await SaleModel.updateOrderStatus(scope, req.params.saleId, status);
      if (!updated) {
        return res.status(404).json({ success: false, message: 'বিক্রয় পাওয়া যায়নি' });
      }
      return res.json({ success: true, data: updated, message: 'স্ট্যাটাস আপডেট হয়েছে' });
    } catch (error) {
      return TenantContext.sendError(res, error, 'স্ট্যাটাস আপডেট করতে ব্যর্থ');
    }
  }

  /** POST /pos/sales/:saleId/update-inventory */
  async updateInventoryAfterSale(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const result = await SaleModel.deductInventoryForOrder(
        scope,
        req.params.saleId,
        req.user?.id || null,
      );
      return res.json({
        success: true,
        data: result,
        message: 'ইনভেন্টরি আপডেট সফল হয়েছে',
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ইনভেন্টরি আপডেট করতে ব্যর্থ');
    }
  }

  /** GET /pos/products (supports category + search) */
  async getPosProducts(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const products = await SaleModel.getPosProductsWithStock({
        ...scope,
        categoryUuid: req.query.category || req.query.category_uuid || req.query.categoryUuid || null,
        search: req.query.search || null,
        limit: Math.min(Number(req.query.limit) || 100, 500),
        offset: Number(req.query.offset) || 0,
      });
      return res.json({
        success: true,
        data: products.map((p) => ({
          ...p,
          selling_price: Number(p.selling_price),
          stock_quantity: Number(p.stock_quantity) || 0,
        })),
        meta: { count: products.length },
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'পণ্য লোড করতে ব্যর্থ');
    }
  }

  /** GET /pos/products/barcode/:barcode */
  async getPosProductByBarcode(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const product = await SaleModel.getPosProductByBarcode(scope, req.params.barcode);
      if (!product) {
        return res.status(404).json({ success: false, message: 'বারকোডে পণ্য পাওয়া যায়নি' });
      }
      return res.json({
        success: true,
        data: { ...product, selling_price: Number(product.selling_price), stock_quantity: Number(product.stock_quantity) || 0 },
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বারকোডে পণ্য পাওয়া যায়নি');
    }
  }

  /** GET /pos/inventory?productIds=uuid,uuid */
  async getInventory(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const raw = req.query.productIds || req.query.product_ids || null;
      const productIds = raw
        ? String(raw).split(',').map((id) => id.trim()).filter(Boolean)
        : [];
      const levels = await SaleModel.getStockLevels(scope, productIds);
      return res.json({
        success: true,
        data: levels.map((level) => ({
          ...level,
          stockLevel: Number(level.stock_quantity) || 0,
          reorderPoint: Number(level.reorder_point) ?? 10,
          stock_quantity: Number(level.stock_quantity) || 0,
        })),
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'স্টক লেভেল লোড করতে ব্যর্থ');
    }
  }

  /** POST /pos/check-stock { productId, quantity } */
  async checkStock(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const productId = req.body?.productId || req.body?.product_id || req.body?.productUuid;
      const quantity = Number(req.body?.quantity ?? 1);
      if (!productId) {
        return res.status(400).json({ success: false, message: 'productId প্রয়োজন' });
      }
      const result = await SaleModel.checkStock(scope, productId, quantity);
      return res.json({ success: true, ...result });
    } catch (error) {
      return TenantContext.sendError(res, error, 'স্টক যাচাই করতে ব্যর্থ');
    }
  }

  /** GET /pos/reports/sales?startDate&endDate */
  async salesReport(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const report = await SaleModel.getSalesReport({
        ...scope,
        startDate: req.query.startDate || req.query.start_date || null,
        endDate: req.query.endDate || req.query.end_date || null,
      });
      return res.json({
        success: true,
        totalSales: report.total_sales,
        totalTransactions: report.total_transactions,
        data: report.daily,
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বিক্রয় রিপোর্ট লোড করতে ব্যর্থ');
    }
  }

  /** GET /pos/reports/inventory-movement?startDate&endDate */
  async inventoryMovementReport(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const report = await SaleModel.getInventoryMovementReport({
        ...scope,
        startDate: req.query.startDate || req.query.start_date || null,
        endDate: req.query.endDate || req.query.end_date || null,
      });
      return res.json({
        success: true,
        data: report.map((row) => ({
          ...row,
          movement_out: Number(row.movement_out),
          movement_in: Number(row.movement_in),
        })),
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ইনভেন্টরি মুভমেন্ট রিপোর্ট লোড করতে ব্যর্থ');
    }
  }

  /** POST /pos/sync/inventory { changes: [ { productId, absolute? number, delta? number } ] } */
  async syncInventory(req, res) {
    try {
      const scope = await TenantContext.resolveScope(req);
      const changes = req.body?.changes;
      if (changes === undefined || changes === null) {
        // Empty sync is valid (POSDashboardInventorySync sends [])
        return res.json({ success: true, applied: 0 });
      }
      if (!Array.isArray(changes)) {
        return res.status(400).json({ success: false, message: 'changes array প্রয়োজন' });
      }
      if (changes.length === 0) {
        return res.json({ success: true, applied: 0 });
      }

      let applied = 0;
      const errors = [];
      for (const change of changes) {
        const productId = change?.productId || change?.product_id || change?.productUuid;
        try {
          if (!productId) throw new Error('productId প্রয়োজন');
          await SaleModel.applyInventoryChange({
            ...scope,
            productUuid: productId,
            change: {
              absolute: change.absolute,
              delta: change.delta,
            },
          });
          applied += 1;
        } catch (changeError) {
          errors.push({ productId: productId || null, error: changeError.message });
        }
      }
      return res.json({ success: true, applied, failed: errors.length, errors });
    } catch (error) {
      return TenantContext.sendError(res, error, 'ইনভেন্টরি সিঙ্ক করতে ব্যর্থ');
    }
  }
}

module.exports = new SaleController();
