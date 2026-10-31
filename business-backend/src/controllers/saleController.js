const SaleModel = require('../models/SaleModel');
const TenantContext = require('../utils/tenantContext');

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
      businessUuid: body.business_uuid || body.businessUuid || null,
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
      notes: body.notes || null,
    };
  }

  /**
   * POST /api/v1/sales/pos and /api/v1/pos/sales
   * Route sets req.autoDeductInventory to decide stock behaviour.
   */
  async createPosSale(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const parsed = SaleController.parseSaleBody(req);

      const order = await SaleModel.createOrder({
        tenantUuid,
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
      };

      return res.status(201).json({
        success: true,
        data: result,
        message: 'বিক্রয় সফলভাবে সম্পন্ন হয়েছে',
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'বিক্রয় সম্পন্ন করতে ব্যর্থ');
    }
  }

  /**
   * POST /api/v1/sales/pos/batch and /api/v1/pos/sync/offline-sales
   * Body: { sales: [ {...saleBody} ] } or a bare array (for POS desktop sync).
   */
  async batchCreateSales(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const body = req.body || {};
      const sales = Array.isArray(body) ? body : body.sales;

      if (!Array.isArray(sales) || sales.length === 0) {
        return res.status(400).json({ success: false, message: 'sales array is required' });
      }

      const results = [];
      for (const sale of sales) {
        try {
          const order = await SaleModel.createOrder({
            tenantUuid,
            userId: req.user?.id || sale.cashierId || sale.cashier_id || null,
            deductInventory: true,
            businessUuid: sale.business_uuid || sale.businessUuid || null,
            warehouseUuid: sale.warehouse_uuid || sale.warehouseUuid || null,
            items: sale.items || [],
            totalAmount: sale.total_amount !== undefined ? Number(sale.total_amount) : sale.totalAmount,
            paymentMethod: sale.payment_method || sale.paymentMethod || sale.payment_type || sale.paymentType || 'cash',
            status: sale.status || 'completed',
            saleType: sale.sale_type || sale.saleType || 'pos',
            customerInfo: sale.customer_info || sale.customerInfo || null,
            customerId: sale.customer_uuid || sale.customerId || null,
            notes: sale.notes || 'offline_sync',
          });
          results.push({ success: true, id: order.order_uuid, order_uuid: order.order_uuid, order_number: order.order_number });
        } catch (saleError) {
          results.push({ success: false, error: saleError.message });
        }
      }

      const createdCount = results.filter((item) => item.success).length;
      return res.status(createdCount === sales.length ? 201 : 207).json({
        success: true,
        created: createdCount,
        failed: sales.length - createdCount,
        results,
        message: `${createdCount}/${sales.length} বিক্রয় সিঙ্ক হয়েছে`,
      });
    } catch (error) {
      return TenantContext.sendError(res, error, 'অফলাইন বিক্রয় সিঙ্ক করতে ব্যর্থ');
    }
  }

  /** GET /sales and GET /pos/sales */
  async listSales(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const limit = Math.min(Number(req.query.limit) || 20, 200);
      const offset = Number(req.query.offset) || 0;
      const sales = await SaleModel.listOrders({
        tenantUuid,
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
      const { tenantUuid } = await TenantContext.resolve(req);
      const sale = await SaleModel.getOrderByUuid(tenantUuid, req.params.saleId);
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
      const { tenantUuid } = await TenantContext.resolve(req);
      const status = req.body?.status;
      if (!status) {
        return res.status(400).json({ success: false, message: 'status প্রয়োজন' });
      }
      const updated = await SaleModel.updateOrderStatus(tenantUuid, req.params.saleId, status);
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
      const { tenantUuid } = await TenantContext.resolve(req);
      const result = await SaleModel.deductInventoryForOrder(
        tenantUuid,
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
      const { tenantUuid } = await TenantContext.resolve(req);
      const products = await SaleModel.getPosProductsWithStock({
        tenantUuid,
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
      const { tenantUuid } = await TenantContext.resolve(req);
      const product = await SaleModel.getPosProductByBarcode(tenantUuid, req.params.barcode);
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
      const { tenantUuid } = await TenantContext.resolve(req);
      const raw = req.query.productIds || req.query.product_ids || null;
      const productIds = raw
        ? String(raw).split(',').map((id) => id.trim()).filter(Boolean)
        : [];
      const levels = await SaleModel.getStockLevels(tenantUuid, productIds);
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
      const { tenantUuid } = await TenantContext.resolve(req);
      const productId = req.body?.productId || req.body?.product_id || req.body?.productUuid;
      const quantity = Number(req.body?.quantity ?? 1);
      if (!productId) {
        return res.status(400).json({ success: false, message: 'productId প্রয়োজন' });
      }
      const result = await SaleModel.checkStock(tenantUuid, productId, quantity);
      return res.json({ success: true, ...result });
    } catch (error) {
      return TenantContext.sendError(res, error, 'স্টক যাচাই করতে ব্যর্থ');
    }
  }

  /** GET /pos/reports/sales?startDate&endDate */
  async salesReport(req, res) {
    try {
      const { tenantUuid } = await TenantContext.resolve(req);
      const report = await SaleModel.getSalesReport({
        tenantUuid,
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
      const { tenantUuid } = await TenantContext.resolve(req);
      const report = await SaleModel.getInventoryMovementReport({
        tenantUuid,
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
      const { tenantUuid } = await TenantContext.resolve(req);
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
            tenantUuid,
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
