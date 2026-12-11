// Local authenticated encryption of a private catalog. The key must stay offline.
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const aad = Buffer.from("FDU-MATH-course-catalog/v1");
export function encrypt(data, key) {
  if (key.length !== 32) throw new Error("Expected a 256-bit key");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  return {version: 1, algorithm: "AES-256-GCM", nonce: iv.toString("base64"),
    ciphertext: ciphertext.toString("base64"), tag: cipher.getAuthTag().toString("base64")};
}
export function decrypt(envelope, key) {
  if (envelope.version !== 1 || envelope.algorithm !== "AES-256-GCM" || key.length !== 32)
    throw new Error("Unsupported envelope or key");
  const iv = Buffer.from(envelope.nonce, "base64"), tag = Buffer.from(envelope.tag, "base64");
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Invalid envelope");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, "base64")), decipher.final()]);
}
function outsideRepo(path) {
  const rel = relative(root, resolve(path));
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel)))
    throw new Error("Sensitive files must stay outside the public repository");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, output, keyPath] = process.argv.slice(2);
  if (!input || !output || !keyPath) throw new Error("Usage: node encrypt_course_catalog.mjs INPUT OUTPUT KEY_FILE");
  [input, output, keyPath].forEach(outsideRepo);
  const key = readFileSync(keyPath);
  const original = readFileSync(input);
  const envelope = encrypt(original, key);
  if (!decrypt(envelope, key).equals(original)) throw new Error("Round trip failed");
  writeFileSync(output, JSON.stringify(envelope) + "\n", {flag: "wx", mode: 0o600});
  console.log("Authenticated encryption verified; key and encrypted catalog remain local.");
}
