// Testes de ponta a ponta da API, com o repositório em memória.
// Rodar: npm test
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
import { criarApp } from "../src/app.js";
import { gerarHash } from "../src/autenticacao.js";
import { lerConfig } from "../src/config.js";
import { criarRepositorioMemoria } from "../src/repositorios/memoria.js";

const config = { ...lerConfig({ permitirChaveTemporaria: true }), validade: "1h", origens: ["http://localhost:5173"], limiteTentativas: 1000 };

let repo;
let servidor;
let base;

async function chamar(metodo, caminho, { corpo, token } = {}) {
  const headers = {};
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(base + caminho, {
    method: metodo,
    headers,
    body: corpo === undefined ? undefined : typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
  const texto = await r.text();
  return { status: r.status, dados: texto ? JSON.parse(texto) : null };
}

before(async () => {
  repo = criarRepositorioMemoria({
    antigas: {
      listas: { JAQUELINE: { nome: "JAQUELINE", senhaHash: await gerarHash("senha-listas") } },
      fatura: {
        JAQUELINE: { nome: "JAQUELINE", senhaHash: await gerarHash("senha-fatura") },
        FULANO: { nome: "FULANO", senhaHash: await gerarHash("senha-do-fulano") },
      },
    },
  });
  servidor = criarApp({ repo, config }).listen(0);
  await new Promise((ok) => servidor.once("listening", ok));
  base = `http://localhost:${servidor.address().port}`;
});
after(() => servidor.close());

describe("cadastro e login", () => {
  test("cadastro normaliza o nome, guarda hash e devolve token ES256 para todos os apps", async () => {
    const r = await chamar("POST", "/auth/cadastro", { corpo: { nome: "  João  Emanoel ", senha: "segredo1" } });
    assert.equal(r.status, 201);
    assert.equal(r.dados.usuario.id, "JOAO EMANOEL");

    const salvo = await repo.buscarConta("JOAO EMANOEL");
    assert.match(salvo.senhaHash, /^\$2[aby]\$11\$/);

    const dados = jwt.verify(r.dados.token, config.chavePublica, { algorithms: ["ES256"], issuer: "contas-api" });
    assert.equal(dados.sub, "JOAO EMANOEL");
    assert.deepEqual(dados.aud, ["listas", "fatura", "questoes", "aulas"]);
  });

  test("cadastro recusa nome repetido, nome de conta antiga, senha curta e corpo inválido", async () => {
    assert.equal((await chamar("POST", "/auth/cadastro", { corpo: { nome: "joao emanoel", senha: "segredo1" } })).status, 409);
    assert.equal((await chamar("POST", "/auth/cadastro", { corpo: { nome: "Fulano", senha: "segredo1" } })).status, 409);
    assert.equal((await chamar("POST", "/auth/cadastro", { corpo: { nome: "maria", senha: "123" } })).status, 400);
    assert.equal((await chamar("POST", "/auth/cadastro", { corpo: { nome: 42, senha: "segredo1" } })).status, 400);
    assert.equal((await chamar("POST", "/auth/cadastro", { corpo: "{quebrado" })).status, 400);
    assert.equal(await repo.buscarConta("FULANO"), null);
  });

  test("login: mesma resposta para senha errada e usuário inexistente", async () => {
    const errada = await chamar("POST", "/auth/login", { corpo: { nome: "JOAO EMANOEL", senha: "outra" } });
    const inexistente = await chamar("POST", "/auth/login", { corpo: { nome: "NINGUEM", senha: "outra" } });
    assert.equal(errada.status, 401);
    assert.deepEqual(errada.dados, inexistente.dados);

    const certa = await chamar("POST", "/auth/login", { corpo: { nome: "joão emanoel", senha: "segredo1" } });
    assert.equal(certa.status, 200);
    assert.equal((await chamar("GET", "/auth/eu", { token: certa.dados.token })).dados.usuario.id, "JOAO EMANOEL");
  });
});

describe("contas antigas", () => {
  test("senha errada não traz a conta", async () => {
    assert.equal((await chamar("POST", "/auth/login", { corpo: { nome: "fulano", senha: "errada" } })).status, 401);
    assert.equal(await repo.buscarConta("FULANO"), null);
  });

  test("primeiro login traz a conta com a senha que conferiu, e só ela vale depois", async () => {
    // JAQUELINE tem senhas diferentes no listas e no fatura: a do fatura também traz a conta.
    const r = await chamar("POST", "/auth/login", { corpo: { nome: "Jaqueline", senha: "senha-fatura" } });
    assert.equal(r.status, 200);
    assert.equal((await repo.buscarConta("JAQUELINE")).trazidaDe, "fatura");

    assert.equal((await chamar("POST", "/auth/login", { corpo: { nome: "jaqueline", senha: "senha-fatura" } })).status, 200);
    assert.equal((await chamar("POST", "/auth/login", { corpo: { nome: "jaqueline", senha: "senha-listas" } })).status, 401);
  });
});

describe("tokens e senha", () => {
  test("recusa token ausente, adulterado, de outra chave e HS256 com a chave pública", async () => {
    assert.equal((await chamar("GET", "/auth/eu")).status, 401);

    const { token } = (await chamar("POST", "/auth/login", { corpo: { nome: "JOAO EMANOEL", senha: "segredo1" } })).dados;
    assert.equal((await chamar("GET", "/auth/eu", { token: token.slice(0, -3) + "abc" })).status, 401);

    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const outraChave = jwt.sign({ nome: "X" }, privateKey, { algorithm: "ES256", subject: "JOAO EMANOEL", issuer: "contas-api" });
    assert.equal((await chamar("GET", "/auth/eu", { token: outraChave })).status, 401);

    const confusao = jwt.sign({}, config.chavePublica, { algorithm: "HS256", subject: "JOAO EMANOEL", issuer: "contas-api" });
    assert.equal((await chamar("GET", "/auth/eu", { token: confusao })).status, 401);
  });

  test("troca de senha exige a atual e não usa 401 quando ela está errada", async () => {
    const { token } = (await chamar("POST", "/auth/login", { corpo: { nome: "JOAO EMANOEL", senha: "segredo1" } })).dados;
    assert.equal((await chamar("POST", "/auth/senha", { token, corpo: { senhaAtual: "errada", novaSenha: "segredo2" } })).status, 403);
    assert.equal((await chamar("POST", "/auth/senha", { token, corpo: { senhaAtual: "segredo1", novaSenha: "123" } })).status, 400);
    assert.equal((await chamar("POST", "/auth/senha", { token, corpo: { senhaAtual: "segredo1", novaSenha: "segredo2" } })).status, 204);
    assert.equal((await chamar("POST", "/auth/login", { corpo: { nome: "JOAO EMANOEL", senha: "segredo1" } })).status, 401);
    assert.equal((await chamar("POST", "/auth/login", { corpo: { nome: "JOAO EMANOEL", senha: "segredo2" } })).status, 200);
  });

  test("renova um token válido de conta existente", async () => {
    const { token } = (await chamar("POST", "/auth/login", { corpo: { nome: "JOAO EMANOEL", senha: "segredo2" } })).dados;
    const r = await chamar("POST", "/auth/renovar", { token });
    assert.equal(r.status, 200);
    assert.deepEqual(r.dados.usuario, { id: "JOAO EMANOEL", nome: "JOAO EMANOEL" });
    assert.equal(jwt.decode(r.dados.token).sub, "JOAO EMANOEL");

    assert.equal((await chamar("POST", "/auth/renovar")).status, 401);
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const sumida = jwt.sign({ nome: "SUMIDA" }, config.chavePrivada, { algorithm: "ES256", subject: "SUMIDA", issuer: "contas-api" });
    assert.equal((await chamar("POST", "/auth/renovar", { token: sumida })).status, 401);
    const alheio = jwt.sign({ nome: "X" }, privateKey, { algorithm: "ES256", subject: "JOAO EMANOEL", issuer: "contas-api" });
    assert.equal((await chamar("POST", "/auth/renovar", { token: alheio })).status, 401);
  });

  test("publica a chave pública", async () => {
    const r = await chamar("GET", "/chave-publica");
    assert.equal(r.dados.algoritmo, "ES256");
    assert.match(r.dados.chave, /BEGIN PUBLIC KEY/);
    assert.doesNotMatch(JSON.stringify(r.dados), /PRIVATE/);
  });
});
