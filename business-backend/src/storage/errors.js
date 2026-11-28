/**
 * Errors a user may see. The provider's own message stays in `cause` for the log and never reaches the
 * answer.
 */
const fail = (statusCode, message, cause) => Object.assign(new Error(message, { cause }), { statusCode });

const unavailable = (cause) => {
  console.error('[storage]', cause?.message || cause);
  return fail(502, 'ফাইল সংরক্ষণ সেবায় সমস্যা হয়েছে, একটু পরে আবার চেষ্টা করুন', cause);
};
const notFound = () => fail(404, 'ফাইল পাওয়া যায়নি');
const badKey = () => fail(400, 'অবৈধ ফাইল ঠিকানা');

module.exports = { unavailable, notFound, badKey };
