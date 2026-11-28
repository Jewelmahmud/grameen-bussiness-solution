const { singleFile } = require('./singleFile');

/** Module category image: one file in field 'image'. The content is checked when it is stored. */
const uploadCategoryImage = singleFile('image');

module.exports = { uploadCategoryImage };
