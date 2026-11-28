/** Images of one product. The catalog router has already checked the login and that the tenant owns it. */
const ProductImageModel = require('../models/ProductImageModel');
const TenantContext = require('../utils/tenantContext');

const FAILED = 'ছবির কাজটি করা যায়নি';
const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

/** The product to change. Staff tied to one shop cannot change another shop's product. */
async function changeable(req) {
  const product = await ProductImageModel.productOf(req.params.productUuid);
  const member = await TenantContext.memberOf(req);
  if (member?.business_uuid && member.business_uuid !== product.businessUuid) {
    throw fail(403, 'এই ব্যবসায় আপনার প্রবেশাধিকার নেই');
  }
  return product;
}

/** Errors with a status are for the user; anything else is logged and answered with a general message. */
const handle = (work, status = 200) => async (req, res) => {
  try {
    res.status(status).json({ success: true, data: await work(req) });
  } catch (error) {
    if (!error.statusCode) console.error('[product-images]', error.message);
    res.status(error.statusCode || 500).json({ success: false, message: error.statusCode ? error.message : FAILED });
  }
};

module.exports = {
  list: handle((req) => ProductImageModel.list(req.params.productUuid)),

  add: handle(async (req) => {
    const product = await changeable(req);
    if (!req.file) throw fail(400, 'ছবি বেছে নিন');
    return ProductImageModel.add(product, req.file.buffer, req.user.id);
  }, 201),

  reorder: handle(async (req) => {
    const product = await changeable(req);
    return ProductImageModel.reorder(product.productUuid, req.body?.image_ids);
  }),

  remove: handle(async (req) => {
    const product = await changeable(req);
    await ProductImageModel.remove(product.productUuid, req.params.imageId);
    return { image_id: req.params.imageId };
  }),
};
