import { constants, createPrivateKey, sign, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import type { KalshiAuthHeaders } from "@/lib/types/kalshi";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type Signer = (method: string, path: string) => KalshiAuthHeaders;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Kalshi RSA-PSS signer: signs `${ms}${METHOD}${path-without-query}` with the account key. */
export function createKalshiSigner(apiKey: string, privateKeyPath: string): Signer {
  const key: KeyObject = createPrivateKey(readFileSync(privateKeyPath, "utf8"));

  return (method, path) => {
    const timestamp = Date.now().toString();
    const message = `${timestamp}${method.toUpperCase()}${path.split("?")[0]}`;
    const signature = sign("sha256", Buffer.from(message), {
      key,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
    }).toString("base64");

    return {
      "KALSHI-ACCESS-KEY": apiKey,
      "KALSHI-ACCESS-SIGNATURE": signature,
      "KALSHI-ACCESS-TIMESTAMP": timestamp,
    };
  };
}
