// Regras dos dados recebidos. Tudo que vem do cliente passa por aqui antes de chegar ao banco.

export class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

export const LIMITES = {
  nomeUsuario: { min: 3, max: 40 },
  senha: { min: 6, max: 64 }, // bcrypt só considera os primeiros 72 bytes
};

/**
 * Mesmo formato do listas e do fatura: maiúsculas, sem acentos, só letras e espaços.
 * "  João  Emanoel " -> "JOAO EMANOEL". O resultado também é o id da conta, e é com
 * esse id que os dados de cada app já estão guardados.
 */
export function normalizarNomeUsuario(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function texto(corpo, campo) {
  const valor = corpo?.[campo];
  if (typeof valor !== "string") throw new ErroHttp(400, `Campo "${campo}" é obrigatório`);
  return valor;
}

function validarSenhaNova(senha) {
  if (senha.length < LIMITES.senha.min) {
    throw new ErroHttp(400, `A senha deve ter pelo menos ${LIMITES.senha.min} caracteres`);
  }
  if (senha.length > LIMITES.senha.max) {
    throw new ErroHttp(400, `A senha deve ter no máximo ${LIMITES.senha.max} caracteres`);
  }
  return senha;
}

export function validarCredenciais(corpo, { cadastro = false } = {}) {
  const nome = normalizarNomeUsuario(texto(corpo, "nome"));
  const senha = texto(corpo, "senha");

  if (!nome) throw new ErroHttp(400, "Informe o nome de usuário");
  if (!senha) throw new ErroHttp(400, "Informe a senha");
  if (senha.length > LIMITES.senha.max) {
    throw new ErroHttp(400, `A senha deve ter no máximo ${LIMITES.senha.max} caracteres`);
  }

  // As regras de tamanho mínimo valem só para contas novas:
  // contas trazidas dos apps antigos podem ter nomes e senhas mais curtos.
  if (cadastro) {
    const { min, max } = LIMITES.nomeUsuario;
    if (nome.length < min || nome.length > max) {
      throw new ErroHttp(400, `O nome deve ter entre ${min} e ${max} letras`);
    }
    validarSenhaNova(senha);
  }
  return { nome, senha };
}

export function validarTrocaDeSenha(corpo) {
  const atual = texto(corpo, "senhaAtual");
  const nova = validarSenhaNova(texto(corpo, "novaSenha"));
  return { atual, nova };
}
