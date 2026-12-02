# contas-api

Conta única dos apps **Listas**, **Fatura**, **Questões** e **Aulas**: cadastro, login e troca de senha.
Express + Firestore (firebase-admin), publicada na Vercel.

## Como funciona

- Login por **nome e senha** (bcrypt, custo 11). O nome é normalizado (`"João Emanoel"` → `JOAO EMANOEL`)
  e é o id da conta: o mesmo id com que cada app já guarda os dados do usuário.
- O token é um **JWT ES256** (chave assimétrica) com `aud: ["listas", "fatura", "questoes", "aulas"]` e validade de 30 dias.
  Só esta API tem a chave **privada**. As APIs dos apps recebem a chave **pública**
  (`CONTAS_CHAVE_PUBLICA`) e conferem a assinatura, o emissor `contas-api` e o próprio nome no `aud`.
  Com a chave pública ninguém cria tokens: se uma API de app vazar, não dá para forjar sessões.
- **Sessão única no web**: os apps ficam em `jooemanoel.github.io`, que tem um localStorage só.
  A sessão fica na chave comum `contas:sessao`; entrar ou sair num app vale para todos.
  No Android, cada app tem a própria sessão (mesma conta, um login por app).
- **Contas antigas**: no primeiro login, se o nome não está em `contas_usuarios`, a API confere a senha
  em `listas_usuarios` e depois em `extrato_usuarios` (Fatura). A primeira que conferir vira a senha da conta única.
  O cadastro recusa nomes que existem nessas coleções.

## Rotas

| Método | Rota | O quê |
| --- | --- | --- |
| POST | `/auth/cadastro` | `{ nome, senha }` → `{ token, usuario }` |
| POST | `/auth/login` | `{ nome, senha }` → `{ token, usuario }` |
| GET | `/auth/eu` | confere o token |
| POST | `/auth/renovar` | troca um token válido por um novo, com a validade inteira (os apps chamam quando faltam menos de 15 dias) |
| POST | `/auth/senha` | `{ senhaAtual, novaSenha }` → 204 (403 se a atual estiver errada) |
| GET | `/chave-publica` | chave pública e algoritmo |

## Rodar

```sh
npm install
npm run chaves        # gera o par de chaves (privada para cá, pública para as APIs dos apps)
cp .env.example .env  # e preencha
npm run dev           # http://localhost:3001, Firestore real
npm run dev:memoria   # contas em memória; imprime a chave pública para usar nos apps
npm test
```

Trocar o par de chaves desconecta todos os usuários de todos os apps.
