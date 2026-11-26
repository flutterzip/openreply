import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseSignedRequest } from "@/lib/meta/signed-request";

function sign(payload: object, secret: string) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${sig}.${body}`;
}

describe("parseSignedRequest", () => {
  it("accepts a request signed with one of the app secrets", () => {
    const signed = sign({ algorithm: "HMAC-SHA256", user_id: "123" }, "secret-b");
    expect(parseSignedRequest(signed, ["secret-a", "secret-b"])?.user_id).toBe("123");
  });

  it("rejects a wrong signature, a bad algorithm and junk", () => {
    expect(parseSignedRequest(sign({ user_id: "1" }, "other"), ["secret"])).toBeNull();
    expect(parseSignedRequest(sign({ algorithm: "none", user_id: "1" }, "secret"), ["secret"])).toBeNull();
    expect(parseSignedRequest("not-a-request", ["secret"])).toBeNull();
    expect(parseSignedRequest(null, ["secret"])).toBeNull();
  });
});
