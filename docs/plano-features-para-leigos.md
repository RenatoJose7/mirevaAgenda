# Plano De Features Para Leigos

## Objetivo

Deixar o Mireva Agenda mais claro para uma pessoa que acabou de entrar no sistema e ainda não entende a diferença entre profissional, serviço, horários e link público.

A regra principal deste plano:

> O usuário não precisa entender como o sistema foi construído. Ele só precisa saber quem atende, o que atende, quando atende e qual link mandar para o cliente.

## Problema Atual

O sistema tem funcionalidades importantes, mas a experiência ainda mostra a complexidade interna para o usuário.

Hoje existem vários conceitos aparecendo juntos:

- estabelecimento;
- profissional;
- serviço;
- agenda;
- disponibilidade;
- local;
- link público.

Para quem construiu o sistema, isso faz sentido. Para um usuário novo, pode parecer que ele precisa configurar várias agendas diferentes sem saber por onde começar.

## Modelo Mental Que Devemos Ensinar

O sistema deve ensinar quatro ideias simples:

1. Quem atende?
2. O que pode ser agendado?
3. Quando cada pessoa atende?
4. Onde o cliente agenda?

Traduzindo para o produto:

- **Profissionais**: quem atende.
- **Serviços**: o que o cliente pode escolher.
- **Agenda**: atendimentos do dia e horários de atendimento.
- **Link público**: link que o cliente usa para agendar.

## 1. Dashboard Com Comece Por Aqui

Criar um bloco principal no Dashboard chamado:

**Comece por aqui**

Esse bloco deve ser um checklist inteligente, baseado nos dados reais do estabelecimento.

### Etapas

1. **Cadastre quem atende**
   - Texto: "Adicione você ou os profissionais que farão os atendimentos."
   - Botão: "Cadastrar profissional"
   - Concluído quando existir pelo menos um profissional ativo.

2. **Cadastre o que será agendado**
   - Texto: "Crie os serviços que seus clientes poderão escolher."
   - Botão: "Criar serviço"
   - Concluído quando existir pelo menos um serviço ativo.

3. **Configure os horários**
   - Texto: "Informe os dias e horários em que cada profissional atende."
   - Botão: "Configurar horários"
   - Concluído quando existir pelo menos uma grade de horário ativa.

4. **Revise sua página pública**
   - Texto: "Veja como o cliente vai enxergar sua agenda."
   - Botão: "Ver página pública"
   - Concluído quando o estabelecimento tiver link público configurado.

5. **Compartilhe seu link**
   - Texto: "Envie o link para seus clientes agendarem sozinhos."
   - Botão: "Copiar link"
   - Concluído quando as etapas principais estiverem prontas.

## 2. Menu Lateral

Manter o nome **Agenda** no menu.

O nome "Agenda" é natural para o usuário. A melhoria deve acontecer dentro da tela, separando melhor as funções.

Adicionar também um botão visível:

**Copiar link público**

Esse botão pode ficar perto do rodapé do menu ou abaixo do nome do estabelecimento.

## 3. Linguagem Mais Simples

Trocar termos técnicos por frases diretas.

### Trocas Recomendadas

- "Configurar disponibilidade" -> "Configurar horários"
- "Profissional vinculado ao serviço" -> "Quem realiza este serviço?"
- "Link público de agendamento" -> "Link para clientes agendarem"
- "Locais e formatos de atendimento" -> "Como será o atendimento"
- "Checkout" -> "Tela de pagamento"
- "Webhook" -> "Confirmação automática"

## 4. Tela Agenda

A tela **Agenda** deve ficar separada em áreas fáceis de entender.

### Área 1: Atendimentos

Serve para operação do dia a dia:

- ver reservas do dia;
- criar agendamento manual;
- confirmar;
- cancelar;
- concluir;
- marcar como "não apareceu";
- ver clientes bloqueados.

### Área 2: Horários

Serve para configuração:

- escolher profissional;
- definir dias de atendimento;
- definir horário inicial e final;
- configurar pausas;
- testar horários disponíveis.

Texto de apoio sugerido:

> Primeiro escolha quem atende. Depois informe os dias e horários dessa pessoa.

## 5. Serviços Mais Simples

Na tela de Serviços, cada serviço deve responder três perguntas:

1. Qual é o serviço?
2. Quanto tempo dura?
3. Quem realiza esse serviço?

Exemplo:

- Serviço: Corte feminino
- Duração: 40 minutos
- Quem realiza: Maria e João

## 6. Agenda Geral Vs Horário Próprio Do Serviço

O padrão deve ser simples:

**Este serviço usa os horários do profissional**

Essa opção deve vir ativada por padrão.

Se um negócio precisar de algo específico, mostrar uma área avançada:

**Configurar horários próprios para este serviço**

Essa opção deve ficar escondida ou colapsada, para não confundir usuários novos.

## 7. Privacidade Do Endereço

Criar uma configuração:

**Mostrar endereço para os clientes**

Texto de apoio:

> Ative apenas se seus clientes precisam ver o endereço para comparecer ao local.

### Regras

- Atendimento online: não mostrar endereço.
- Atendimento presencial: mostrar endereço apenas se a opção estiver ativa.
- Atendimento presencial e online: mostrar endereço apenas quando o cliente escolher presencial.

## 8. CEP Automático

Na criação da conta e nas configurações, ao digitar o CEP:

- preencher rua;
- bairro;
- cidade;
- estado.

O usuário completa:

- número;
- complemento.

Se o CEP não for encontrado:

> Não encontramos esse CEP. Preencha o endereço manualmente.

## 9. Estados Vazios Educativos

Toda tela vazia deve ensinar o próximo passo.

### Serviços

Texto:

> Você ainda não cadastrou nenhum serviço. Crie o primeiro serviço para seus clientes começarem a agendar.

Botão:

**Criar primeiro serviço**

### Agenda

Texto:

> Nenhum atendimento para hoje. Quando seus clientes agendarem, eles aparecerão aqui.

Botão:

**Copiar link para clientes**

### Profissionais

Texto:

> Cadastre quem atende seus clientes. Pode ser você ou outros profissionais da sua equipe.

Botão:

**Cadastrar profissional**

## 10. Tutorial Guiado

Não começar com balões complexos.

Primeira versão recomendada:

**Checklist inteligente no Dashboard**

Depois, se ainda houver dificuldade, evoluir para:

1. Tour guiado opcional.
2. Assistente de configuração passo a passo.

## 11. Features Para Depois

Não priorizar agora:

- múltiplos atendimentos no mesmo serviço;
- pacotes com várias sessões;
- agenda própria por local;
- tutorial com balões complexos.

Essas features são boas, mas podem aumentar a confusão antes da base ficar clara.

## Ordem Recomendada De Execução

1. Criar Dashboard com "Comece por aqui".
2. Adicionar botão "Copiar link público" no menu.
3. Melhorar textos das telas principais.
4. Criar estados vazios educativos.
5. Adicionar opção de ocultar endereço.
6. Adicionar CEP automático.
7. Simplificar Serviços com "Quem realiza este serviço?".
8. Colocar horários próprios por serviço como opção avançada.
9. Criar tutorial guiado somente se ainda for necessário.
10. Planejar múltiplas sessões e pacotes depois.

## Resumo Final

O sistema não precisa parecer menor. Ele precisa parecer mais óbvio.

O usuário deve sentir que está seguindo uma sequência natural:

1. cadastro quem atende;
2. cadastro o que atende;
3. configuro quando atende;
4. envio o link para o cliente.
