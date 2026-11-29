// Repositório em memória, com a mesma interface do Firestore.
// Usado nos testes e em "npm run dev:memoria" (testar os apps sem credenciais).
// Os dados somem quando o processo termina.
const copiar = (valor) => structuredClone(valor);

/** `antigas`: { listas: { NOME: { nome, senhaHash } }, fatura: {...} }, para testar a migração. */
export function criarRepositorioMemoria({ antigas = {} } = {}) {
  const contas = new Map();

  return {
    async buscarConta(id) {
      return contas.has(id) ? copiar(contas.get(id)) : null;
    },

    async criarConta({ id, nome, senhaHash, trazidaDe }) {
      if (contas.has(id)) return false;
      contas.set(id, { id, nome, senhaHash, criadoEm: new Date().toISOString(), ...(trazidaDe ? { trazidaDe } : {}) });
      return true;
    },

    async alterarSenha(id, senhaHash) {
      contas.get(id).senhaHash = senhaHash;
    },

    async buscarContasAntigas(id) {
      return ["listas", "fatura"]
        .filter((origem) => antigas[origem]?.[id]?.senhaHash)
        .map((origem) => ({ origem, ...copiar(antigas[origem][id]) }));
    },
  };
}
