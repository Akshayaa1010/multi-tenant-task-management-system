'use strict';

// Usage: node scripts/reset-password.js <email> <new-password>
// (inside Docker: docker exec -it tenantly_api node scripts/reset-password.js ...)

require('dotenv').config();

const bcrypt = require('bcryptjs');
const { query, pool } = require('../config/db');
const { passwordError, normalizeEmail } = require('../utils/validate');

async function main() {
  const [email, password] = process.argv.slice(2);

  if (!email || !password) {
    console.error('Usage: node scripts/reset-password.js <email> <new-password>');
    process.exitCode = 1;
    return;
  }

  const pwError = passwordError(password);
  if (pwError) {
    console.error(pwError);
    process.exitCode = 1;
    return;
  }

  const hash = await bcrypt.hash(password, 12);
  const { rowCount } = await query(
    // Bumping token_version signs the user out everywhere
    'UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE email = $2',
    [hash, normalizeEmail(email)],
  );

  if (rowCount === 0) {
    console.error(`No user found with email ${email}.`);
    process.exitCode = 1;
  } else {
    console.log(`Password updated for ${email}.`);
  }
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
