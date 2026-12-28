# Publicar SAGAZ no Netlify

## Antes de publicar

O Netlify precisa executar a função da API e ter um banco PostgreSQL disponível. O arquivo JSON usado na execução local não é um banco persistente no ambiente de funções.

1. No projeto Netlify, abra **Data & Storage > Database** e crie um banco, se essa opção estiver disponível no seu plano. Também é possível usar um PostgreSQL externo.
2. O projeto lê `NETLIFY_DB_URL` do banco Netlify ou `DATABASE_URL` de um PostgreSQL externo. Use apenas um destino para produção. O acesso ao banco precisa estar disponível para as Functions.
3. Configure as demais variáveis do projeto conforme os nomes já descritos em `.env.example` e no README. Use a área de variáveis do projeto Netlify para os valores reais. Pix e Discord dependem das respectivas integrações.
4. Envie os arquivos deste pacote para a raiz do repositório GitHub, substituindo os arquivos correspondentes. O arquivo `netlify.toml` deve ficar ao lado de `package.json`. Se o repositório antigo tiver `bun.lock`, remova esse arquivo para usar o lockfile npm incluído.
5. Confira a publicação pelo GitHub. O comando de build é `npm run build` e a pasta publicada é `dist`. A pasta de funções é `netlify/functions`.

## Verificação

Abra `/api/health` e `/api/public/site` no domínio publicado. As respostas devem ser JSON. Depois confira a página inicial, o cadastro e a navegação. Para falhas, consulte os logs da função `api`.

Se o Netlify mostrar que os deploys estão pausados por créditos, aguarde o próximo ciclo ou consulte as opções do plano. O GitHub pode receber os arquivos mesmo com a publicação pausada.

## Dados

A primeira chamada com banco vazio cria a tabela `sagaz_app_state` e os dados iniciais do catálogo. Contas, pedidos e notificações novos são gravados no PostgreSQL. O ZIP de origem não continha o arquivo JSON de dados de produção. Se houver dados existentes em outro ambiente, faça uma cópia e planeje a migração antes de trocar o banco.

A implementação usa uma transação para serializar alterações no estado compartilhado. É uma solução inicial para baixo volume. Para tráfego maior, convém separar os registros em tabelas e avaliar os limites de tempo das funções. A expiração é verificada nas requisições. Notificações de expiração podem chegar na próxima requisição.

## Verificações locais

`npm ci`, `npm run lint`, `npm test` e `npm run build` verificam a instalação, os tipos, as regras e o frontend. `npm run test:netlify` testa o adaptador com banco simulado. O teste não substitui a validação com PostgreSQL e Netlify reais.
