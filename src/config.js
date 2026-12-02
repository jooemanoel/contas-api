// Lê e valida as variáveis de ambiente uma única vez.
// Falhar cedo (na inicialização) é melhor do que descobrir no primeiro login.
import { createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";

/** Apps que aceitam o token da conta. Cada API confere se o próprio nome está no "aud". */
export const APPS = ["listas", "fatura", "questoes", "aulas"];

/** Na Vercel e no .env as quebras de linha da chave chegam como "\n" literal. */
const lerPem = (valor) => valor.replace(/\\n/g, "\n").trim();

export function lerConfig({ permitirChaveTemporaria = false } = {}) {
  let chavePrivada;
  const pem = process.env.CONTAS_CHAVE_PRIVADA ?? "";

  if (pem) {
    chavePrivada = createPrivateKey(lerPem(pem));
    if (chavePrivada.asymmetricKeyType !== "ec" || chavePrivada.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
      throw new Error("CONTAS_CHAVE_PRIVADA deve ser uma chave EC P-256 (ES256). Gere uma com: npm run chaves");
    }
  } else {
    if (!permitirChaveTemporaria) {
      throw new Error("CONTAS_CHAVE_PRIVADA ausente. Gere um par de chaves com: npm run chaves");
    }
    ({ privateKey: chavePrivada } = generateKeyPairSync("ec", { namedCurve: "prime256v1" }));
    console.warn("aviso: CONTAS_CHAVE_PRIVADA não definida; usando uma chave temporária (só para desenvolvimento)");
  }

  const origens = (process.env.CORS_ORIGINS ?? "http://localhost:5173")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);

  return {
    chavePrivada,
    // A pública sai da privada: não há como as duas ficarem desencontradas.
    chavePublica: createPublicKey(chavePrivada).export({ type: "spki", format: "pem" }),
    validade: process.env.JWT_EXPIRES_IN || "30d",
    origens,
  };
}
