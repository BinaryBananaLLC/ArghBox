// Catches what PHP mail() sends, without a real mail server.
// Windows PHP talks SMTP to the SMTP/smtp_port ini settings, so it gets a tiny fake SMTP server.
// Elsewhere PHP pipes the message into sendmail_path, so that points at tests/helpers/fake-sendmail.mjs.
//
//   const mail = await startMailCatcher();
//   startArghBox({ ini: mail.ini, ... })
//   const [m] = await mail.waitFor(1);    m.raw is the whole message (headers + body), m.rcpt the recipients
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function startMailCatcher({ from = 'box@example.com' } = {}) {
  if (process.platform !== 'win32') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arghbox-mail-'));
    const script = path.join(HERE, 'fake-sendmail.mjs');
    const read = () => fs.readdirSync(dir).filter((f) => f.endsWith('.eml')).sort()
      .map((f) => ({ raw: fs.readFileSync(path.join(dir, f), 'utf8'), rcpt: [] }));
    return {
      ini: { sendmail_path: `"${process.execPath}" "${script}" "${dir}"` },
      messages: read,
      waitFor: (n, ms) => waitFor(read, n, ms),
      stop: async () => { fs.rmSync(dir, { recursive: true, force: true }); },
    };
  }
  const messages = [];
  const server = net.createServer((sock) => {
    sock.setEncoding('utf8');
    let buf = '';
    let inData = false;
    let data = '';
    let rcpt = [];
    sock.write('220 fake ESMTP\r\n');
    sock.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            messages.push({ raw: data, rcpt });
            data = '';
            rcpt = [];
            sock.write('250 OK queued\r\n');
          } else {
            data += (line.startsWith('..') ? line.slice(1) : line) + '\r\n';
          }
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'RCPT') rcpt.push(line.replace(/^RCPT TO:\s*/i, ''));
        if (cmd === 'DATA') { inData = true; sock.write('354 End data with <CR><LF>.<CR><LF>\r\n'); continue; }
        if (cmd === 'QUIT') { sock.write('221 Bye\r\n'); sock.end(); continue; }
        sock.write('250 OK\r\n');
      }
    });
    sock.on('error', () => {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    ini: { SMTP: '127.0.0.1', smtp_port: server.address().port, sendmail_from: from },
    messages: () => messages,
    waitFor: (n, ms) => waitFor(() => messages, n, ms),
    stop: () => new Promise((r) => server.close(() => r())),
  };
}

async function waitFor(read, n, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const got = read();
    if (got.length >= n) return got.slice(0, n);
    if (Date.now() > end) throw new Error(`expected ${n} emails, got ${got.length}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Split a raw message into {headers: {lower-case name: value}, body}. Folded header lines are joined. */
export function parseMail(raw) {
  const cut = raw.search(/\r?\n\r?\n/);
  const head = raw.slice(0, cut).replace(/\r?\n[ \t]+/g, ' ');
  const headers = {};
  for (const line of head.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return { headers, body: raw.slice(cut).replace(/^\r?\n\r?\n/, '') };
}

/** Decode a quoted-printable body to a UTF-8 string. */
export function decodeQp(s) {
  const bytes = [];
  const text = s.replace(/=\r?\n/g, '');
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '=' && /^[0-9A-F]{2}$/i.test(text.slice(i + 1, i + 3))) {
      bytes.push(parseInt(text.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(...Buffer.from(text[i], 'utf8'));
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

/** Decode an RFC 2047 "=?UTF-8?B?...?=" header value (several words allowed). */
export function decodeWords(s) {
  return s.replace(/=\?UTF-8\?B\?([^?]*)\?=\s*/gi, (_, b) => Buffer.from(b, 'base64').toString('utf8')).trim();
}
