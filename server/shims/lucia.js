/**
 * Local stand-in for `lucia`'s Scrypt helper (used only by the test-user
 * seeding utilities in the backend modules, and mirrored by the test
 * sign-in endpoint in server/server.js).
 *
 * Identical in contract to the original CodeForge backend's shims/lucia.js:
 * fixed salt, 32-byte scrypt output, `scrypt:<hex>` encoding.
 */
import crypto from "node:crypto";

const SALT = "codeforge-local";

export class Scrypt {
  async hash(password) {
    const digest = crypto
      .scryptSync(String(password), SALT, 32)
      .toString("hex");
    return `scrypt:${digest}`;
  }

  async verify(hash, password) {
    const expected = String(hash).replace("scrypt:", "");
    const actual = crypto
      .scryptSync(String(password), SALT, 32)
      .toString("hex");
    return expected === actual;
  }
}

export default { Scrypt };
