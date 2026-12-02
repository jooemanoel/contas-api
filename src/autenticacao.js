// Senhas (hash com bcrypt) e tokens (JWT assinado com ES256).
//
// ES256 é assimétrico: só esta API tem a chave privada e consegue emitir tokens.
// As APIs dos apps (listas, fatura, questoes, aulas) recebem só a chave pública: com ela
// conferem a assinatura, mas não conseguem criar um token. Se uma delas vazar,
// ninguém passa a forjar sessões.
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { APPS } from "./config.js";
import { ErroHttp } from "./validacao.js";

// Custo 11: ~2^11 rodadas. Lento o bastante para atrapalhar força bruta,
// rápido o bastante para um login em função serverless.
const CUSTO_BCRYPT = 11;
export const EMISSOR = "contas-api";
export const ALGORITMO = "ES256";

export const gerarHash = (senha) => bcrypt.hash(senha, CUSTO_BCRYPT);

// Hash fixo usado quando o usuário não existe: a resposta leva o mesmo tempo
// nos dois casos, e ninguém descobre quais nomes estão cadastrados pelo relógio.
const HASH_FALSO = bcrypt.hashSync("senha-que-nao-existe", CUSTO_BCRYPT);

export async function conferirSenha(senha, hash) {
  const ok = await bcrypt.compare(senha, hash ?? HASH_FALSO);
  return ok && Boolean(hash);
}

/** Um token só, aceito por todos os apps: é o que permite a sessão única no web. */
export function emitirToken(conta, { chavePrivada, validade }) {
  return jwt.sign({ nome: conta.nome }, chavePrivada, {
    algorithm: ALGORITMO,
    subject: conta.id,
    issuer: EMISSOR,
    audience: APPS,
    expiresIn: validade,
  });
}

/** Middleware: exige "Authorization: Bearer <token>" e coloca a conta em req.usuario. */
export function exigirLogin({ chavePublica }) {
  return (req, res, next) => {
    const [tipo, token] = (req.get("authorization") ?? "").split(" ");
    if (tipo !== "Bearer" || !token) {
      return next(new ErroHttp(401, "Faça login para continuar"));
    }
    try {
      // O algoritmo é fixado: impede tokens com "alg: none" ou HS256 assinado com a chave pública.
      const dados = jwt.verify(token, chavePublica, { algorithms: [ALGORITMO], issuer: EMISSOR });
      req.usuario = { id: dados.sub, nome: dados.nome };
      next();
    } catch {
      next(new ErroHttp(401, "Sessão expirada. Faça login novamente"));
    }
  };
}
