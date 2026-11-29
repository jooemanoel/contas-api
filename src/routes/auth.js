import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { conferirSenha, emitirToken, exigirLogin, gerarHash } from "../autenticacao.js";
import { ErroHttp, validarCredenciais, validarTrocaDeSenha } from "../validacao.js";

export function rotasAuth({ repo, config }) {
  const router = Router();

  // Limita tentativas por IP (contra adivinhação de senha).
  // Na Vercel cada instância tem seu próprio contador: é uma barreira, não uma garantia.
  const limitar = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.limiteTentativas ?? 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo" },
  });

  const resposta = (conta) => ({
    token: emitirToken(conta, config),
    usuario: { id: conta.id, nome: conta.nome },
  });

  /**
   * Conta trazida de um app antigo (listas_usuarios, extrato_usuarios), conferindo a senha.
   * Vale o primeiro app cuja senha confere; a partir daí, a senha da conta única é essa.
   */
  async function trazerContaAntiga(nome, senha) {
    for (const antiga of await repo.buscarContasAntigas(nome)) {
      if (await conferirSenha(senha, antiga.senhaHash)) {
        const conta = { id: nome, nome: antiga.nome || nome, senhaHash: antiga.senhaHash, trazidaDe: antiga.origem };
        // Se outro login trouxe a conta ao mesmo tempo, usa a que ficou gravada.
        if (!(await repo.criarConta(conta))) return repo.buscarConta(nome);
        return conta;
      }
    }
    return null;
  }

  router.post("/cadastro", limitar, async (req, res) => {
    const { nome, senha } = validarCredenciais(req.body, { cadastro: true });
    // Um nome que já existe num app antigo pertence a quem o criou lá: cadastrá-lo aqui
    // daria acesso às listas e faturas dessa pessoa.
    if ((await repo.buscarContasAntigas(nome)).length > 0) {
      throw new ErroHttp(409, "Este nome de usuário já está em uso");
    }
    const senhaHash = await gerarHash(senha);
    const criada = await repo.criarConta({ id: nome, nome, senhaHash });
    if (!criada) throw new ErroHttp(409, "Este nome de usuário já está em uso");
    res.status(201).json(resposta({ id: nome, nome }));
  });

  router.post("/login", limitar, async (req, res) => {
    const { nome, senha } = validarCredenciais(req.body);
    const conta = await repo.buscarConta(nome);
    if (conta) {
      if (!(await conferirSenha(senha, conta.senhaHash))) throw new ErroHttp(401, "Usuário ou senha incorretos");
      return res.json(resposta(conta));
    }

    const trazida = await trazerContaAntiga(nome, senha);
    if (trazida) return res.json(resposta(trazida));

    // Mesma mensagem para "não existe" e "senha errada": não revela quem está cadastrado.
    await conferirSenha(senha, null);
    throw new ErroHttp(401, "Usuário ou senha incorretos");
  });

  // Confere se o token salvo no aparelho ainda vale.
  router.get("/eu", exigirLogin(config), (req, res) => {
    res.json({ usuario: req.usuario });
  });

  // Troca um token ainda válido por um novo, com a validade inteira. Os apps chamam
  // quando faltam poucos dias para vencer: quem usa com frequência (inclusive offline,
  // no mercado) não é mandado para o login. A conta precisa continuar existindo.
  router.post("/renovar", exigirLogin(config), async (req, res) => {
    const conta = await repo.buscarConta(req.usuario.id);
    if (!conta) throw new ErroHttp(401, "Sessão expirada. Faça login novamente");
    res.json(resposta(conta));
  });

  router.post("/senha", limitar, exigirLogin(config), async (req, res) => {
    const { atual, nova } = validarTrocaDeSenha(req.body);
    const conta = await repo.buscarConta(req.usuario.id);
    // 403, e não 401: os apps tratam 401 como sessão vencida e encerrariam a sessão.
    if (!(await conferirSenha(atual, conta?.senhaHash))) throw new ErroHttp(403, "Senha atual incorreta");
    await repo.alterarSenha(conta.id, await gerarHash(nova));
    res.status(204).end();
  });

  return router;
}
