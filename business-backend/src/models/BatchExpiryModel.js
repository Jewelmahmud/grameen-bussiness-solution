const crypto = require('crypto');
const SafeQuery = require('../utils/safeQuery');
const SecurityUtils = require('../utils/security');
const StockLedger = require('../inventory/stockLedger');
const Bookkeeper = require('../finance/bookkeeper');
const { ACCOUNT } = require('../finance/defaultChart');
const { assertScope } = require('../utils/businessScope');
const { todayInDhaka } = require('../warranty/warrantyRules');
const {
  classifyBatchExpiry,
  normalizeBatches,
  sortFefo,
  earliestActiveBatch,
  validateBatchInput,
  summarizeBatches,
  round2,
} = require('../inventory/batchRules');

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

class BatchExpiryModel {
  static async listBatches(scope, { status = 'all', days = 30, search = '', warehouseUuid = null } = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    const today = todayInDhaka();
    const soonDays = Math.max(1, Math.min(365, Number(days) || 30));

    const [prodRes, whRes] = await Promise.all([
      SafeQuery.execute(
        `SELECT p.product_uuid, p.name AS product_name, p.sku, p.cost_price, COALESCE(p.selling_price, 0) AS price,
                p.batch_number, p.manufacture_date::text AS manufacture_date,
                p.expiry_date::text AS expiry_date, p.attributes, p.created_at,
                COALESCE(SUM(s.quantity), 0) AS stock_quantity
         FROM catalog.products p
         LEFT JOIN inventory.stock s
           ON s.product_uuid = p.product_uuid
          AND s.tenant_uuid = p.tenant_uuid
          AND s.business_uuid = p.business_uuid
         WHERE p.tenant_uuid = $1 AND p.business_uuid = $2 AND p.is_active = true
         GROUP BY p.product_uuid, p.name, p.sku, p.cost_price, p.selling_price,
                  p.batch_number, p.manufacture_date, p.expiry_date, p.attributes, p.created_at`,
        [tenantUuid, businessUuid],
      ),
      SafeQuery.execute(
        `SELECT warehouse_uuid, name FROM inventory.warehouses WHERE tenant_uuid = $1 AND business_uuid = $2`,
        [tenantUuid, businessUuid],
      ),
    ]);

    const whNames = new Map(whRes.rows.map((w) => [w.warehouse_uuid, w.name]));
    const allRows = [];

    for (const p of prodRes.rows) {
      const batches = normalizeBatches(p);
      for (const b of batches) {
        const cls = classifyBatchExpiry(b.expiry_date, today, soonDays);
        const qty = round2(b.quantity);
        const costPrice = round2(p.cost_price || 0);
        allRows.push({
          ...b,
          product_uuid: p.product_uuid,
          product_name: p.product_name,
          sku: p.sku || '',
          cost_price: costPrice,
          stock_value: round2(qty * costPrice),
          warehouse_name: b.warehouse_uuid ? (whNames.get(b.warehouse_uuid) || null) : null,
          status: cls.status,
          days_remaining: cls.days_remaining,
        });
      }
    }

    const sortedAll = sortFefo(allRows);
    const summary = summarizeBatches(sortedAll);
    const term = String(search || '').trim().toLowerCase();

    const filtered = sortedAll.filter((r) => {
      if (status && status !== 'all' && r.status !== status) return false;
      if (warehouseUuid && SecurityUtils.isValidUUID(warehouseUuid) && r.warehouse_uuid !== warehouseUuid) return false;
      if (term) {
        const hay = `${r.product_name} ${r.sku} ${r.batch_number}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });

    return { today, soon_days: soonDays, summary, items: filtered };
  }

  static async _resolveWarehouse(client, scope, preferredUuid = null) {
    const { tenantUuid, businessUuid } = scope;
    if (preferredUuid) {
      const check = await client.query(
        `SELECT warehouse_uuid, name FROM inventory.warehouses
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND warehouse_uuid = $3 LIMIT 1`,
        [tenantUuid, businessUuid, preferredUuid],
      );
      if (!check.rows[0]) throw fail(404, 'নির্বাচিত গুদাম পাওয়া যায়নি');
      return check.rows[0];
    }
    const def = await client.query(
      `SELECT warehouse_uuid, name FROM inventory.warehouses
       WHERE tenant_uuid = $1 AND business_uuid = $2 AND is_active = true
       ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
      [tenantUuid, businessUuid],
    );
    return def.rows[0] || null;
  }

  static async addBatch(scope, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(data.product_uuid)) {
      throw fail(400, 'অবৈধ পণ্য UUID');
    }
    const clean = validateBatchInput(data);
    const today = todayInDhaka();

    return SafeQuery.transaction(async (client) => {
      const prodRes = await client.query(
        `SELECT product_uuid, name, sku, cost_price, batch_number,
                manufacture_date::text AS manufacture_date, expiry_date::text AS expiry_date, attributes
         FROM catalog.products
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = $3
         FOR UPDATE`,
        [tenantUuid, businessUuid, data.product_uuid],
      );
      const product = prodRes.rows[0];
      if (!product) throw fail(404, 'পণ্য পাওয়া যায়নি');

      const existing = normalizeBatches(product);
      if (existing.some((b) => b.batch_number.toLowerCase() === clean.batch_number.toLowerCase())) {
        throw fail(409, 'এই পণ্যে এই ব্যাচ নম্বরটি আগেই আছে');
      }

      const wh = await this._resolveWarehouse(client, scope, clean.warehouse_uuid);
      if (clean.quantity > 0 && data.sync_stock !== false && !wh) {
        throw fail(400, 'স্টক যোগ করার জন্য আগে একটি গুদাম তৈরি করুন');
      }

      const newBatch = {
        batch_id: crypto.randomUUID(),
        batch_number: clean.batch_number,
        manufacture_date: clean.manufacture_date,
        expiry_date: clean.expiry_date,
        quantity: clean.quantity,
        warehouse_uuid: wh ? wh.warehouse_uuid : clean.warehouse_uuid,
        notes: clean.notes ?? null,
        created_at: new Date().toISOString(),
      };

      const nextList = sortFefo([...existing, newBatch]);
      const primary = earliestActiveBatch(nextList);
      const nextAttrs = { ...(product.attributes || {}), batches: nextList };

      await client.query(
        `UPDATE catalog.products
         SET attributes = $1::jsonb,
             batch_number = $4,
             manufacture_date = $5::date,
             expiry_date = $6::date,
             updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $2 AND product_uuid = $3`,
        [
          JSON.stringify(nextAttrs),
          tenantUuid,
          product.product_uuid,
          primary ? primary.batch_number : null,
          primary ? primary.manufacture_date : null,
          primary ? primary.expiry_date : null,
        ],
      );

      if (clean.quantity > 0 && data.sync_stock !== false && wh) {
        await StockLedger.applyDelta(client, {
          tenantUuid,
          businessUuid,
          productUuid: product.product_uuid,
          warehouseUuid: wh.warehouse_uuid,
          delta: clean.quantity,
          type: 'opening',
          referenceType: 'batch',
          referenceUuid: newBatch.batch_id,
          notes: `ব্যাচ যোগ: ${newBatch.batch_number}`,
          userId: userId || null,
        });
      }

      return {
        ...newBatch,
        product_uuid: product.product_uuid,
        product_name: product.name,
        warehouse_name: wh ? wh.name : null,
        ...classifyBatchExpiry(newBatch.expiry_date, today),
      };
    });
  }

  static async updateBatch(scope, productUuid, batchId, data = {}) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(productUuid)) throw fail(400, 'অবৈধ পণ্য UUID');
    if (batchId !== 'primary' && !SecurityUtils.isValidUUID(batchId)) throw fail(400, 'অবৈধ ব্যাচ আইডি');

    const clean = validateBatchInput(data, { partial: true });

    return SafeQuery.transaction(async (client) => {
      const prodRes = await client.query(
        `SELECT product_uuid, name, batch_number,
                manufacture_date::text AS manufacture_date, expiry_date::text AS expiry_date, attributes
         FROM catalog.products
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = $3
         FOR UPDATE`,
        [tenantUuid, businessUuid, productUuid],
      );
      const product = prodRes.rows[0];
      if (!product) throw fail(404, 'পণ্য পাওয়া যায়নি');

      const existing = normalizeBatches(product);
      const idx = existing.findIndex((b) => b.batch_id === batchId);
      if (idx === -1) throw fail(404, 'ব্যাচ পাওয়া যায়নি');

      const cur = existing[idx];
      const nextNum = clean.batch_number || cur.batch_number;
      if (existing.some((b, i) => i !== idx && b.batch_number.toLowerCase() === nextNum.toLowerCase())) {
        throw fail(409, 'এই পণ্যে এই ব্যাচ নম্বরটি আগেই আছে');
      }

      const nextMfg = clean.manufacture_date !== undefined ? clean.manufacture_date : cur.manufacture_date;
      const nextExp = clean.expiry_date !== undefined ? clean.expiry_date : cur.expiry_date;
      if (nextMfg && nextExp && nextMfg > nextExp) {
        throw fail(400, 'উৎপাদনের তারিখ মেয়াদ শেষের তারিখের পরে হতে পারবে না');
      }

      const updated = {
        ...cur,
        batch_id: cur.batch_id === 'primary' ? crypto.randomUUID() : cur.batch_id,
        batch_number: nextNum,
        manufacture_date: nextMfg,
        expiry_date: nextExp,
        notes: clean.notes !== undefined ? clean.notes : cur.notes,
      };
      const nextList = sortFefo(existing.map((b, i) => (i === idx ? updated : b)));
      const primary = earliestActiveBatch(nextList);
      const nextAttrs = { ...(product.attributes || {}), batches: nextList };

      await client.query(
        `UPDATE catalog.products
         SET attributes = $1::jsonb,
             batch_number = $4,
             manufacture_date = $5::date,
             expiry_date = $6::date,
             updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $2 AND product_uuid = $3`,
        [
          JSON.stringify(nextAttrs),
          tenantUuid,
          product.product_uuid,
          primary ? primary.batch_number : null,
          primary ? primary.manufacture_date : null,
          primary ? primary.expiry_date : null,
        ],
      );

      return { ...updated, ...classifyBatchExpiry(updated.expiry_date, todayInDhaka()) };
    });
  }

  static async writeOffBatch(scope, productUuid, batchId, data = {}, userId = null) {
    const { tenantUuid, businessUuid } = assertScope(scope);
    if (!SecurityUtils.isValidUUID(productUuid)) throw fail(400, 'অবৈধ পণ্য UUID');
    if (batchId !== 'primary' && !SecurityUtils.isValidUUID(batchId)) throw fail(400, 'অবৈধ ব্যাচ আইডি');

    return SafeQuery.transaction(async (client) => {
      const prodRes = await client.query(
        `SELECT product_uuid, name, sku, cost_price, batch_number,
                manufacture_date::text AS manufacture_date, expiry_date::text AS expiry_date, attributes
         FROM catalog.products
         WHERE tenant_uuid = $1 AND business_uuid = $2 AND product_uuid = $3
         FOR UPDATE`,
        [tenantUuid, businessUuid, productUuid],
      );
      const product = prodRes.rows[0];
      if (!product) throw fail(404, 'পণ্য পাওয়া যায়নি');

      const existing = normalizeBatches(product);
      const idx = existing.findIndex((b) => b.batch_id === batchId);
      if (idx === -1) throw fail(404, 'ব্যাচ পাওয়া যায়নি');

      const target = existing[idx];
      const available = round2(target.quantity);
      const reqQty = data.quantity !== undefined && data.quantity !== '' ? Number(data.quantity) : available;
      if (!Number.isFinite(reqQty) || reqQty <= 0 || reqQty > available) {
        throw fail(400, `বাতিল করার পরিমাণ ১ থেকে ${available}-এর মধ্যে হতে হবে`);
      }
      const writeOffQty = round2(reqQty);
      const remainingQty = round2(available - writeOffQty);

      const wh = await this._resolveWarehouse(client, scope, data.warehouse_uuid || target.warehouse_uuid);
      if (!wh) throw fail(400, 'গুদাম পাওয়া যায়নি');

      const updatedBatch = {
        ...target,
        batch_id: target.batch_id === 'primary' ? crypto.randomUUID() : target.batch_id,
        quantity: remainingQty,
        written_off_at: remainingQty === 0 ? new Date().toISOString() : target.written_off_at,
      };
      const nextList = sortFefo(existing.map((b, i) => (i === idx ? updatedBatch : b)));
      const primary = earliestActiveBatch(nextList);
      const nextAttrs = { ...(product.attributes || {}), batches: nextList };

      await client.query(
        `UPDATE catalog.products
         SET attributes = $1::jsonb,
             batch_number = $4,
             manufacture_date = $5::date,
             expiry_date = $6::date,
             updated_at = CURRENT_TIMESTAMP
         WHERE tenant_uuid = $2 AND product_uuid = $3`,
        [
          JSON.stringify(nextAttrs),
          tenantUuid,
          product.product_uuid,
          primary ? primary.batch_number : null,
          primary ? primary.manufacture_date : null,
          primary ? primary.expiry_date : null,
        ],
      );

      const reason = data.reason
        ? SecurityUtils.sanitizeString(String(data.reason), { maxLength: 300 })
        : `মেয়াদোত্তীর্ণ ব্যাচ বাতিল: ${target.batch_number}`;

      await StockLedger.applyDelta(client, {
        tenantUuid,
        businessUuid,
        productUuid: product.product_uuid,
        warehouseUuid: wh.warehouse_uuid,
        delta: -writeOffQty,
        type: 'damage',
        referenceType: 'batch_write_off',
        referenceUuid: updatedBatch.batch_id,
        notes: reason,
        userId: userId || null,
      });

      const writeOffValue = round2(writeOffQty * Number(product.cost_price || 0));
      if (writeOffValue > 0 && (await Bookkeeper.enabled(client, tenantUuid))) {
        await Bookkeeper.post(client, scope, {
          date: todayInDhaka(),
          description: reason,
          referenceType: 'batch_write_off',
          referenceNumber: target.batch_number,
          lines: [
            { code: ACCOUNT.DAMAGED_LOSS, debit: writeOffValue, credit: 0 },
            { code: ACCOUNT.INVENTORY, debit: 0, credit: writeOffValue },
          ],
        }, { referenceUuid: updatedBatch.batch_id, userId });
      }

      return {
        batch: { ...updatedBatch, ...classifyBatchExpiry(updatedBatch.expiry_date, todayInDhaka()) },
        written_off_quantity: writeOffQty,
        write_off_value: writeOffValue,
      };
    });
  }
}

module.exports = BatchExpiryModel;
