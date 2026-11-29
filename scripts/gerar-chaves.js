// Gera o par de chaves ES256 (EC P-256) que assina os tokens da conta única.
//   npm run chaves
// A privada vai SÓ para a contas-api (CONTAS_CHAVE_PRIVADA, no .env e na Vercel).
// A pública vai para as APIs dos apps (CONTAS_CHAVE_PUBLICA). Ela também sai em GET /chave-publica.
// Trocar o par desconecta todos os usuários de todos os apps.
import { generateKeyPairSync } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const umaLinha = (pem) => pem.trim().replace(/\n/g, "\\n");

console.log("# contas-api");
console.log(`CONTAS_CHAVE_PRIVADA="${umaLinha(privateKey.export({ type: "pkcs8", format: "pem" }))}"`);
console.log("\n# listas-api, fatura-api, questoes-api");
console.log(`CONTAS_CHAVE_PUBLICA="${umaLinha(publicKey.export({ type: "spki", format: "pem" }))}"`);
