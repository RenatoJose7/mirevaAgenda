export function translateAuthError(message: string) {
  const normalized = message.toLowerCase();

  if (normalized.includes("invalid login credentials")) {
    return "E-mail ou senha inválidos.";
  }

  if (normalized.includes("email not confirmed")) {
    return "Confirme seu e-mail antes de entrar.";
  }

  if (normalized.includes("user already registered")) {
    return "Este e-mail já está cadastrado. Tente entrar.";
  }

  if (normalized.includes("provider") || normalized.includes("oauth")) {
    return "Login com Google não configurado no Supabase. Verifique o provider e a URL de callback.";
  }

  if (normalized.includes("redirect") || normalized.includes("callback")) {
    return "URL de retorno não autorizada no Supabase. Verifique as URLs permitidas do projeto.";
  }

  if (normalized.includes("database error") || normalized.includes("saving new user")) {
    return "O Supabase criou a autenticação, mas falhou ao preparar o perfil. Verifique as migrations e triggers do banco.";
  }

  if (normalized.includes("token") || normalized.includes("otp")) {
    return "Código inválido ou expirado. Confira o e-mail ou solicite um novo código.";
  }

  if (normalized.includes("password")) {
    return "A senha informada não atende aos requisitos.";
  }

  return `Não foi possível concluir a ação. Detalhe: ${message}`;
}
