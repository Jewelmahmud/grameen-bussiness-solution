/**
 * What the header bell can tell a person. Each kind needs a plan feature and, for staff, the right to read
 * its module. Approvals have no module: the owner and managers (who may be approvers) see them.
 */
const { can } = require('../auth/permissions');

const ALERTS = Object.freeze([
  { type: 'approvals', title: 'অনুমোদনের অপেক্ষায়', path: '/business/dashboard/approvals' },
  { type: 'low_stock', title: 'স্টক কম', path: '/business/dashboard/stock?tab=reports', module: 'inventory', feature: 'inventory' },
  { type: 'customer_overdue', title: 'মেয়াদ পেরোনো ক্রেতার বাকি', path: '/business/dashboard/halkhata?tab=ageing', module: 'halkhata', feature: 'khata' },
  { type: 'supplier_due', title: 'সরবরাহকারীকে পরিশোধের সময় হয়েছে', path: '/business/dashboard/purchase?tab=payables', module: 'purchasing', feature: 'purchasing' },
  { type: 'expiring_batches', title: 'মেয়াদ শেষ বা শেষ হতে যাওয়া ব্যাচ', path: '/business/dashboard/batch-expiry', module: 'inventory', feature: 'batch_expiry' },
]);

/**
 * @param {{member: ?{role: string}, features: string[]}} who `member` is null for the owner and platform admins
 * @returns {string[]} the kinds to work out, in bell order
 */
function allowedTypes({ member = null, features = [] } = {}) {
  return ALERTS.filter((a) => {
    if (a.feature && !features.includes(a.feature)) return false;
    if (!member) return true;
    return a.module ? can(member.role, a.module, 'read') : member.role === 'manager';
  }).map((a) => a.type);
}

const alertOf = (type) => ALERTS.find((a) => a.type === type);

module.exports = { ALERTS, allowedTypes, alertOf };
