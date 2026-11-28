/**
 * One multipart file in `field`, held in memory, at most 5 MB. The content is checked by whoever stores
 * it; the sender's file name and type are not trusted here.
 */
const multer = require('multer');
const { MAX_BYTES } = require('../attachments/attachmentRules');

function singleFile(field) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_BYTES, files: 1, fields: 20 },
    defParamCharset: 'utf8',
  }).single(field);

  return (req, res, next) => upload(req, res, (err) => {
    if (!err) return next();
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'ফাইল ৫ এমবি-র বেশি হতে পারবে না' : 'ফাইল আপলোড করা যায়নি';
    return res.status(400).json({ success: false, message });
  });
}

module.exports = { singleFile };
