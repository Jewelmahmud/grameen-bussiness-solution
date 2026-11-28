/**
 * Files on records (Phase 5 S8). Base path: /api/v1/attachments. Every route needs a login.
 *   GET    /?entity_type=&entity_uuid=   Files of one record
 *   POST   /                             Multipart: entity_type, entity_uuid, file (PDF, JPG, PNG, WebP; 5 MB)
 *   GET    /:attachmentUuid/file         The file itself
 *   DELETE /:attachmentUuid              Row and file
 */
const express = require('express');
const multer = require('multer');
const files = require('../controllers/attachmentController');
const { MAX_BYTES } = require('../attachments/attachmentRules');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 5 },
  defParamCharset: 'utf8',
}).single('file');

const oneFile = (req, res, next) => upload(req, res, (err) => {
  if (!err) return next();
  const message = err.code === 'LIMIT_FILE_SIZE' ? 'ফাইল ৫ এমবি-র বেশি হতে পারবে না' : 'ফাইল আপলোড করা যায়নি';
  return res.status(400).json({ success: false, message });
});

router.get('/', files.list);
router.post('/', oneFile, files.create);
router.get('/:attachmentUuid/file', files.download);
router.delete('/:attachmentUuid', files.remove);

module.exports = router;
