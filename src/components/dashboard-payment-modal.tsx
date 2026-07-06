"use client";

import { useRouter } from "next/navigation";
import { CheckCircle2, Clock3, XCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type PaymentStatus = "sucesso" | "cancelado" | "expirado" | null;

export function DashboardPaymentModal({
  paymentStatus,
  businessName,
}: {
  paymentStatus: PaymentStatus;
  businessName: string;
}) {
  const router = useRouter();
  const open = Boolean(paymentStatus);
  const content = getContent(paymentStatus, businessName);

  function close() {
    router.replace("/dashboard");
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="items-start text-left">
          <span className={`grid size-11 place-items-center rounded-lg ${content.iconClass}`}>
            {content.icon}
          </span>
          <DialogTitle>{content.title}</DialogTitle>
          <DialogDescription>{content.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" onClick={close}>
            Ir para o dashboard
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function getContent(status: PaymentStatus, businessName: string) {
  if (status === "sucesso") {
    return {
      title: "Pagamento confirmado",
      description: `Bem-vindo(a), ${businessName}. Recebemos a confirmação inicial e seu plano ficará ativo automaticamente em alguns instantes.`,
      icon: <CheckCircle2 className="size-5" />,
      iconClass: "bg-emerald-50 text-emerald-700",
    };
  }

  if (status === "cancelado") {
    return {
      title: "Pagamento cancelado",
      description: "O pagamento foi cancelado. Você pode continuar usando o painel e tentar novamente pela tela de Assinatura.",
      icon: <XCircle className="size-5" />,
      iconClass: "bg-rose-50 text-rose-700",
    };
  }

  return {
    title: "Pagamento expirado",
    description: "O tempo para concluir o pagamento acabou. Abra uma nova tentativa pela tela de Assinatura quando quiser continuar.",
    icon: <Clock3 className="size-5" />,
    iconClass: "bg-amber-50 text-amber-700",
  };
}
