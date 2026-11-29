import { randomBytes, scryptSync } from 'node:crypto';

process.stdin.setEncoding('utf8');
let password = '';
for await (const part of process.stdin) password += part;
password = password.replace(/\r?\n$/, '');
if (password.length < 16 || password.length > 256) {
  console.error('Dùng mật khẩu riêng dài từ 16 đến 256 ký tự.');
  process.exit(1);
}
const salt = randomBytes(16).toString('hex');
const hash = scryptSync(password, salt, 64, { N: 65536, maxmem: 96 * 1024 * 1024 });
console.log(salt + ':' + hash.toString('hex'));