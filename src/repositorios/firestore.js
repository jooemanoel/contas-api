// Acesso ao Firestore pelo SDK de administrador (firebase-admin).
//
// Estrutura:
//   contas_usuarios/{NOME}   { nome, senhaHash, criadoEm, trazidaDe?, senhaAlteradaEm? }
//
// Contas antigas, só lidas (para o primeiro login na conta única):
//   listas_usuarios/{NOME}   { nome, senhaHash }   (app Listas)
//   extrato_usuarios/{NOME}  { nome, senhaHash }   (app Fatura, ex-Extrato)
//
// O id é o mesmo nome normalizado em todas: os dados de cada app continuam onde estão.
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

export const COLECAO_CONTAS = "contas_usuarios";
/** Ordem em que as contas antigas são conferidas no primeiro login. */
export const COLECOES_ANTIGAS = [
  { origem: "listas", colecao: "listas_usuarios" },
  { origem: "fatura", colecao: "extrato_usuarios" },
];

export function conectarFirestore() {
  if (!getApps().length) {
    const { FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY } = process.env;
    initializeApp({
      projectId: FIREBASE_PROJECT_ID,
      // Sem a chave nas variáveis, usa GOOGLE_APPLICATION_CREDENTIALS (arquivo JSON local).
      credential: FIREBASE_PRIVATE_KEY
        ? cert({
            projectId: FIREBASE_PROJECT_ID,
            clientEmail: FIREBASE_CLIENT_EMAIL,
            // Na Vercel e no .env as quebras de linha chegam como "\n" literal.
            privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
          })
        : applicationDefault(),
    });
  }
  return getFirestore();
}

export function criarRepositorioFirestore(db = conectarFirestore()) {
  const contas = db.collection(COLECAO_CONTAS);

  return {
    async buscarConta(id) {
      const snap = await contas.doc(id).get();
      return snap.exists ? { id: snap.id, ...snap.data() } : null;
    },

    /** Cria a conta; devolve false se o nome já existir (create() é atômico). */
    async criarConta({ id, nome, senhaHash, trazidaDe }) {
      try {
        await contas.doc(id).create({ nome, senhaHash, criadoEm: new Date(), ...(trazidaDe ? { trazidaDe } : {}) });
        return true;
      } catch (erro) {
        if (erro.code === 6) return false; // ALREADY_EXISTS
        throw erro;
      }
    },

    async alterarSenha(id, senhaHash) {
      await contas.doc(id).update({ senhaHash, senhaAlteradaEm: new Date() });
    },

    /** [{ origem, nome, senhaHash }] das contas antigas com esse id, na ordem de COLECOES_ANTIGAS. */
    async buscarContasAntigas(id) {
      const snaps = await db.getAll(...COLECOES_ANTIGAS.map(({ colecao }) => db.collection(colecao).doc(id)));
      return snaps
        .map((snap, i) => (snap.exists ? { origem: COLECOES_ANTIGAS[i].origem, nome: snap.get("nome"), senhaHash: snap.get("senhaHash") } : null))
        .filter((c) => c?.senhaHash);
    },
  };
}
