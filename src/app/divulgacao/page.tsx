import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import Script from "next/script";

export const metadata: Metadata = {
  metadataBase: new URL("https://agenda.mirevadesign.com.br"),
  title: "Mireva Agenda | Agendamentos online simples",
  description:
    "Sistema de agendamento online para profissionais e negócios que trabalham com horários marcados.",
  openGraph: {
    title: "Mireva Agenda | Agendamentos online simples",
    description: "Agenda online para negócios que atendem com horário marcado.",
    images: ["/divulgacao/assets/screenshots/portal-publico.png"],
  },
};

export default async function DivulgacaoPage() {
  const html = await readFile(path.join(process.cwd(), "public", "divulgacao", "index.html"), "utf8");
  const body = extractBody(html)
    .replaceAll('src="assets/', 'src="/divulgacao/assets/')
    .replaceAll('href="assets/', 'href="/divulgacao/assets/')
    .replace(/<script\s+src="script\.js"><\/script>/, "");

  return (
    <>
      <link rel="stylesheet" href="/divulgacao/styles.css" />
      <div dangerouslySetInnerHTML={{ __html: body }} />
      <Script src="/divulgacao/script.js" strategy="afterInteractive" />
    </>
  );
}

function extractBody(html: string) {
  const match = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  return match?.[1] ?? "";
}
