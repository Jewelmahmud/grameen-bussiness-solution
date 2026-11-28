const express = require('express');
const IndustryModel = require('../models/IndustryModel');

const router = express.Router();

// GET /api/v1/industries (public) - industry groups, visible sub-industries, business types & packs
router.get('/', async (req, res) => {
  try {
    const catalog = await IndustryModel.getCatalog();
    return res.json({ success: true, data: catalog });
  } catch (error) {
    console.error('[Industries] catalog error:', error.message);
    return res.status(500).json({ success: false, message: 'ইন্ডাস্ট্রি তালিকা লোড করতে ব্যর্থ' });
  }
});

module.exports = router;
