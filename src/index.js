// Servidor local. Na Vercel, o ponto de entrada é api/index.js.
//   npm run dev          -> Firestore (precisa do .env)
//   npm run dev:memoria  -> contas em memória e chave temporária, sem credenciais
//                           (a chave pública sai no log: copie para a API do app em teste)
import { criarApp } from "./app.js";
import { lerConfig } from "./config.js";

const memoria = process.argv.includes("--memoria");

const repo = memoria
  ? (await import("./repositorios/memoria.js")).criarRepositorioMemoria()
  : (await import("./repositorios/firestore.js")).criarRepositorioFirestore();

const config = lerConfig({ permitirChaveTemporaria: memoria });
const app = criarApp({ repo, config });

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}${memoria ? " (contas em memória)" : ""}`);
  if (memoria) console.log(`CONTAS_CHAVE_PUBLICA="${config.chavePublica.trim().replace(/\n/g, "\\n")}"`);
});
