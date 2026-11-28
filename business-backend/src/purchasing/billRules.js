/** Pure rules of supplier bills: a record kept for checking against what was received. */
const { isRealDate } = require('../finance/expenseRules');
const { round2 } = require('./purchaseRules');

const bad = (message) => Object.assign(new Error(message), { statusCode: 400 });
const MAX_AMOUNT = 999999999999;

function planBill(data = {}, { today }) {
  const billNumber = String(data.bill_number || '').trim().slice(0, 80);
  if (!billNumber) throw bad('সরবরাহকারীর বিল নম্বর লিখুন (bill_number)');
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) throw bad('বিলের পরিমাণ শূন্যের বেশি হতে হবে (amount)');
  const billDate = String(data.bill_date || today).slice(0, 10);
  if (!isRealDate(billDate)) throw bad('বিলের তারিখ অবৈধ (bill_date)');
  const dueDate = data.due_date ? String(data.due_date).slice(0, 10) : null;
  if (dueDate && !isRealDate(dueDate)) throw bad('পরিশোধের তারিখ অবৈধ (due_date)');
  if (dueDate && dueDate < billDate) throw bad('পরিশোধের তারিখ বিলের তারিখের আগে হতে পারে না');
  return {
    billNumber,
    amount: round2(amount),
    billDate,
    dueDate,
    notes: data.notes ? String(data.notes).trim().slice(0, 1000) || null : null,
  };
}

/** What the goods received on an order are worth. Everything received: the order's own total. */
function receivedValue(order, items = []) {
  if (order.status === 'received') return round2(Number(order.total_amount || 0));
  return round2(items.reduce((sum, i) => {
    const ordered = Number(i.quantity || 0);
    const share = ordered > 0 ? Math.min(Number(i.received_quantity || 0) / ordered, 1) : 0;
    return sum + Number(i.total || 0) * share;
  }, 0));
}

function billCheck(received, billed) {
  const difference = round2(billed - received);
  return { received_value: round2(received), billed_total: round2(billed), difference, matches: Math.abs(difference) < 0.01 };
}

module.exports = { planBill, receivedValue, billCheck };
