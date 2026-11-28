'use strict';

const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Allowed types (PDF, Excel, images) mapped to the extension we store them
// under. The browser-supplied MIME type is only used to pick from this list;
// the original file extension is checked too and never reused, so a file
// can't be smuggled in as e.g. "evil.html" with an image MIME type.
const ALLOWED_TYPES = {
  'application/pdf'                                                   : { ext: '.pdf',  accept: ['.pdf'] },
  'application/vnd.ms-excel'                                          : { ext: '.xls',  accept: ['.xls'] },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : { ext: '.xlsx', accept: ['.xlsx'] },
  'image/jpeg'                                                        : { ext: '.jpg',  accept: ['.jpg', '.jpeg'] },
  'image/jpg'                                                         : { ext: '.jpg',  accept: ['.jpg', '.jpeg'] },
  'image/png'                                                         : { ext: '.png',  accept: ['.png'] },
};

// Stored names look like "<32 hex chars>.<ext>" (or "<timestamp>-<random>.<ext>"
// for files uploaded before this scheme); anything else is rejected when
// serving, which also rules out path traversal.
const STORED_NAME_RE = /^([0-9a-f]{32}|\d+-\d+)\.(pdf|xls|xlsx|jpg|jpeg|png)$/;

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    cb(null, crypto.randomBytes(16).toString('hex') + ALLOWED_TYPES[file.mimetype].ext);
  }
});

const fileFilter = (req, file, cb) => {
  const type = ALLOWED_TYPES[file.mimetype];
  const ext  = path.extname(file.originalname || '').toLowerCase();

  if (type && type.accept.includes(ext)) {
    cb(null, true);
  } else {
    const err = new Error('Invalid file type. Only PDF, Excel, and images are allowed.');
    err.status = 400;
    cb(err, false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

/** Absolute path of a stored upload, or null if the name isn't one of ours. */
function storedFilePath(filename) {
  if (typeof filename !== 'string' || !STORED_NAME_RE.test(filename)) return null;
  return path.join(uploadDir, filename);
}

/** Best-effort removal of uploaded files (multer file objects or attachment records). */
function removeFiles(files) {
  for (const f of files || []) {
    const filePath = storedFilePath(f.filename);
    if (filePath) fs.unlink(filePath, () => {});
  }
}

module.exports = upload;
module.exports.storedFilePath = storedFilePath;
module.exports.removeFiles = removeFiles;
