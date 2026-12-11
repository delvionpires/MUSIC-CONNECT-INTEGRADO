# MUSIC-CONNECT-INTEGRADO.
Repositório oficial do MUSIC CONNECT — Plataforma de gestão do Ministério de Louvor.

## Prévia integrada

Use Node 24 e npm. Na raiz, execute `npm ci` e `npm run dev`. A página inicial usa dados fictícios em memória e reinicia ao recarregar. Acesse Gestão para entrar com uma conta do emulador. Use apenas dados fictícios em todos os modos.

## Ambiente autenticado local

Execute os blocos em dois terminais na raiz. O modo SQLite usa o emulador Firebase Auth e transações locais em `.firebase/demo-music-connect-dev.sqlite`. O arquivo persiste entre execuções e o Auth é temporário. Gere novas contas quando reiniciar o emulador. As sessões da aplicação ficam em memória.

```sh
env -u GOOGLE_APPLICATION_CREDENTIALS MC_STORE=sqlite npm run emulators
```

```sh
npm run build
env -u GOOGLE_APPLICATION_CREDENTIALS MC_STORE=sqlite npm run serve:local
```

Abra a porta 3000 no computador que executa o servidor. A rota `/#gestao` oferece cadastro e login. Em outro terminal, gere uma conta administrativa fictícia com `env -u GOOGLE_APPLICATION_CREDENTIALS MC_STORE=sqlite npm run fixture -- admin`. Para obter o segundo fator, use `env -u GOOGLE_APPLICATION_CREDENTIALS MC_STORE=sqlite npm run fixture -- codigo UID` com o UID gerado. Mantenha os dados de acesso no terminal local.

Em uma segunda sessão, cadastre um integrante com e-mail @example.test. Na Gestão, valide o segundo fator e use Revisar vínculo com a justificativa de verificação. Para conceder revisão ou publicação, atribua ao coordenador as respectivas ações no escopo do ministério. O operador cadastra o fator do coordenador com o comando de fixture `fator UID`. A autoria impede revisar ou publicar o próprio texto.

Para executar com o emulador oficial Firestore, instale Java 21 e omita `MC_STORE=sqlite` em todos os comandos. O primeiro uso requer acesso a storage.googleapis.com. Os dois modos têm bases independentes.

## Validação

```sh
npm run typecheck
env -u GOOGLE_APPLICATION_CREDENTIALS npm test
npm run build
env -u GOOGLE_APPLICATION_CREDENTIALS MC_STORE=sqlite npm run test:integration
```

A suíte SQLite usa um banco em memória e omite o teste exclusivo das regras Firestore. Execute `env -u GOOGLE_APPLICATION_CREDENTIALS npm run test:integration` para incluir esse teste com o emulador oficial.

Nesta versão, as sugestões de escala usam rodízio local e confirmação humana. O cache é temporário e as notificações são internas. Login Google, push externo e sincronização offline persistente dependem de integração posterior.
