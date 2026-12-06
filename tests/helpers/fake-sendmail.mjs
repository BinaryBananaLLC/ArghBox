// Stand-in for sendmail in the mail tests on macOS and Linux (php.ini sendmail_path). Writes the message PHP pipes
// in to <dir>/<time>-<pid>.eml and exits 0. Usage: node fake-sendmail.mjs <dir> [sendmail flags ignored]
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const chunks = [];
process.stdin.on('data', (c) => chunks.push(c));
process.stdin.on('end', () => {
  fs.writeFileSync(path.join(dir, `${Date.now()}-${process.pid}.eml`), Buffer.concat(chunks));
  process.exit(0);
});
