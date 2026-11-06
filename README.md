# Mireva Agenda — Plataforma de agendamentos

**Aplicação web para negócios que trabalham com horários marcados, com gestão de profissionais, serviços, disponibilidade e reservas.**

[![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=black)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

**[Acessar a aplicação](https://mireva-agenda.vercel.app/)**

## Visão geral

O Mireva Agenda foi criado para digitalizar o atendimento de estabelecimentos que dependem de agendamentos. A aplicação reúne uma jornada pública de reserva e um espaço de gestão para profissionais e estabelecimentos.

## Áreas presentes no projeto

- Cadastro, autenticação e onboarding.
- Painel de controle e configurações.
- Gerenciamento de serviços e profissionais.
- Organização de agenda e cálculo de disponibilidade.
- Página pública para encontrar negócios e realizar reservas.
- Módulos de notificação, divulgação e assinatura.
- Camadas específicas para pagamentos, e-mails e integração com Supabase.

> A estrutura do repositório inclui os módulos listados; disponibilidade comercial, integração externa e execução em produção dependem das configurações do ambiente.

## Stack

| Camada | Tecnologias |
| --- | --- |
| Aplicação web | Next.js 16, React 19, TypeScript |
| Interface | Tailwind CSS, componentes baseados em shadcn/Base UI e Lucide |
| Dados e autenticação | Supabase |
| Formulários | React Hook Form e Zod |
| E-mail | Resend |
| Testes | Testes da lógica de disponibilidade e QA do agendamento público |

## Arquitetura simplificada

```text
src/
├── app/
│   ├── dashboard/
│   ├── agenda/
│   ├── agendar/
│   ├── api/
│   ├── auth/
│   ├── profissionais/
│   └── servicos/
├── components/
└── lib/
    ├── appointments/
    ├── availability/
    ├── auth/
    ├── email/
    ├── payments/
    └── supabase/
```

## Desenvolvimento local

Pré-requisitos: Node.js, npm e configuração de ambiente para os serviços usados no projeto.

```bash
npm install
npm run dev
```

Abra `http://localhost:3000`. Para verificar a lógica de disponibilidade:

```bash
npm test
```

O script `npm run test:qa-public-booking` cobre verificações adicionais do fluxo público. Configure suas variáveis de ambiente sem publicar segredos.

## Contexto

Produto desenvolvido no contexto da **Mireva Design & Sistemas**, reunindo interface, regras de negócio e integrações para apoiar a operação de serviços por agendamento.

---

**[Renato José](https://github.com/RenatoJose7)** · **[Mireva](https://mirevadesign.com.br/)**
