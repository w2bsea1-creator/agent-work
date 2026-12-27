import fs from "node:fs";
import tls from "node:tls";
import { Agent, fetch } from "undici";

function certificates() {
  if (typeof tls.getCACertificates === "function")
    return [
      ...new Set([...tls.rootCertificates, ...tls.getCACertificates("system")]),
    ];
  for (const filename of [
    "/etc/ssl/certs/ca-certificates.crt",
    "/etc/pki/tls/certs/ca-bundle.crt",
  ]) {
    try {
      return [...tls.rootCertificates, fs.readFileSync(filename, "utf8")];
    } catch {
      /* try the next platform path */
    }
  }
  return undefined;
}

const ca = certificates();
const dispatcher = ca?.length ? new Agent({ connect: { ca } }) : undefined;

export function httpFetch(url, options = {}) {
  return fetch(url, dispatcher ? { ...options, dispatcher } : options);
}
