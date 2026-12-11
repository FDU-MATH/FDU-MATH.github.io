import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {encrypt, decrypt} from "./encrypt_course_catalog.mjs";
test("authenticated encryption and wrong-key rejection", () => {
  const key = randomBytes(32), sample = Buffer.from('{"course":"模拟数据"}');
  const sealed = encrypt(sample, key);
  assert.deepEqual(decrypt(sealed, key), sample);
  assert.notEqual(encrypt(sample,key).nonce,sealed.nonce);
  assert.throws(() => decrypt(sealed, randomBytes(32)));
  const corrupt = Buffer.from(sealed.ciphertext,"base64");
  corrupt[0] ^= 1;
  assert.throws(() => decrypt({...sealed,ciphertext:corrupt.toString("base64")},key));
});
test("Web Crypto can open the same envelope without server access", async () => {
  const {webcrypto} = await import("node:crypto");
  const key = randomBytes(32), sample = Buffer.from('{"classes":[{"code":"A.01"}]}');
  const e = encrypt(sample, key);
  const imported = await webcrypto.subtle.importKey("raw",key,"AES-GCM",false,["decrypt"]);
  const opened = await webcrypto.subtle.decrypt({
    name:"AES-GCM",iv:Buffer.from(e.nonce,"base64"),
    additionalData:Buffer.from("FDU-MATH-course-catalog/v1"),tagLength:128
  },imported,Buffer.concat([Buffer.from(e.ciphertext,"base64"),Buffer.from(e.tag,"base64")]));
  assert.deepEqual(Buffer.from(opened),sample);
});
