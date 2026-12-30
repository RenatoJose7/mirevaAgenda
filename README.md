# Mireva Agenda

Agenda online para negócios que atendem com hora marcada. O estabelecimento define quem atende, quais serviços oferece e quando trabalha. O cliente escolhe um horário pela página pública e recebe uma confirmação.

Um horário livre no calendário pode ser curto demais para um serviço. Se o profissional faz uma pausa ao meio-dia, uma sessão de uma hora não cabe às 11h30. O cálculo de disponibilidade leva em conta a duração do serviço, o expediente, as pausas e as reservas existentes.

[Abrir o Mireva Agenda](https://mireva-agenda.vercel.app/)

![Painel do estabelecimento no computador](preview-dashboard-desktop.png)

## O que já funciona

- **Estabelecimento** — cadastro, configuração de profissionais, serviços, vínculos entre eles e horários de trabalho.
- **Cliente** — consulta de disponibilidade, reserva, remarcação e cancelamento por link.
- **Agenda** — nova verificação do horário ao confirmar a reserva. Se duas pessoas escolherem a mesma vaga, a segunda tentativa recebe um aviso de conflito.

![Confirmação de uma reserva](preview-confirmacao-desktop.png)

## Como é feito

| Parte | Tecnologia |
|---|---|
| Aplicação | Next.js 16, React 19 e TypeScript |
| Interface e formulários | Tailwind CSS, React Hook Form e Zod |
| Banco e autenticação | Supabase e PostgreSQL com políticas de acesso por estabelecimento |
| Regras de horário | [Cálculo de disponibilidade](src/lib/availability) |
| Integrações opcionais | Resend para e-mails e preparação para pagamentos com Asaas |

A [API pública](src/app/api/public) consulta os horários e recebe as reservas. No painel, o vínculo da conta com o estabelecimento define quais dados ela pode acessar. As regras de isolamento estão documentadas no [guia de estabilização](docs/estabilizacao-mvp.md).

## Rodar

Com Node.js 22 e npm, execute na raiz do projeto.

```bash
npm ci
cp -n .env.example .env.local
```

Se já existe um `.env.local`, preserve o arquivo. Siga o [guia de configuração do Supabase](docs/supabase-novo-projeto.md) para aplicar as migrações em um projeto de teste e preencher a URL, a chave pública e a chave de serviço. Mantenha `SUPABASE_SERVICE_ROLE_KEY` somente no servidor.

```bash
npm run dev
```

Abra <http://localhost:3000>. O envio de e-mails vem desligado no arquivo de exemplo. A [preparação de pagamentos](docs/pagamentos-preparacao.md) tem configuração separada.

## Conferir

| Comando | O que faz |
|---|---|
| `npm test` | Compila e testa o cálculo de disponibilidade |
| `npm run lint` | Analisa o código com ESLint |
| `npm run build` | Gera a versão de produção |
| `npm run test:qa-public-booking` | Testa a reserva pela API com a aplicação em execução |

Use um **Supabase de teste** para a última verificação. O [script](scripts/qa-public-booking.mjs) cria um estabelecimento temporário, reserva um horário, tenta reservar a mesma vaga, remarca e cancela. Ao final, tenta excluir o estabelecimento criado.

Produto da [Mireva Design & Sistemas](https://mirevadesign.com.br/) · [Renato José](https://github.com/RenatoJose7)
