import Link from "next/link";
import { Bell, CalendarPlus, CalendarX, CheckCircle2, Clock, ExternalLink, Scissors, UserCheck, Users } from "lucide-react";
import { AdminShell } from "@/components/admin-shell";
import { CopyPublicLinkButton } from "@/components/copy-public-link-button";
import { DashboardPaymentModal } from "@/components/dashboard-payment-modal";
import { MetricCard } from "@/components/metric-card";
import { SectionHeading } from "@/components/section-heading";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/server";
import {
  getAppointmentsForBusiness,
  getNotificationsForBusiness,
  getProfessionalsForBusiness,
  getServicesForBusiness,
  getWorkingHoursForBusiness,
} from "@/lib/business/server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type DashboardSearchParams = {
  pagamento?: string | string[];
};

export default async function DashboardPage({ searchParams }: { searchParams?: Promise<DashboardSearchParams> }) {
  const business = await requireBusiness();
  const params = await searchParams;
  const paymentStatus = normalizePaymentStatus(Array.isArray(params?.pagamento) ? params?.pagamento[0] : params?.pagamento);
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const [appointments, services, professionals, workingHours, notifications] = await Promise.all([
    getAppointmentsForBusiness(business.id, { from: `${month}-01`, limit: 300 }),
    getServicesForBusiness(business.id),
    getProfessionalsForBusiness(business.id),
    getWorkingHoursForBusiness(business.id),
    getNotificationsForBusiness(business.id),
  ]);
  const publicBookingPath = `/agendar/${business.slug}`;
  const hasProfessional = professionals.some((item) => item.is_active);
  const hasService = services.some((item) => item.is_active);
  const hasWorkingHours = workingHours.some((item) => item.is_active);
  const setupSteps = [
    {
      title: "Cadastre quem atende",
      description: "Adicione pelo menos uma pessoa que poderá receber agendamentos.",
      href: "/profissionais",
      action: "Abrir profissionais",
      done: hasProfessional,
    },
    {
      title: "Cadastre o que será agendado",
      description: "Crie os serviços e vincule cada um aos profissionais certos.",
      href: "/servicos",
      action: "Abrir serviços",
      done: hasService,
    },
    {
      title: "Configure os horários",
      description: "Defina os dias e horários em que cada profissional atende.",
      href: "/agenda",
      action: "Configurar agenda",
      done: hasWorkingHours,
    },
    {
      title: "Revise sua página pública",
      description: "Veja como o cliente vai encontrar seus serviços.",
      href: publicBookingPath,
      action: "Ver página",
      done: hasProfessional && hasService && hasWorkingHours,
      external: true,
    },
  ];
  const completedSetupSteps = setupSteps.filter((step) => step.done).length;
  const isInitialSetupComplete = completedSetupSteps === setupSteps.length;
  const todayAppointments = appointments.filter((item) => item.appointment_date === today && item.status !== "cancelled");
  const monthAppointments = appointments.filter((item) => item.appointment_date.startsWith(month));
  const cancelled = monthAppointments.filter((item) => item.status === "cancelled");
  const noShow = monthAppointments.filter((item) => item.status === "no_show");
  const upcoming = appointments
    .filter((item) => item.status !== "cancelled" && item.appointment_date >= today)
    .slice(0, 5);
  const serviceCounts = services
    .map((service) => ({
      service,
      total: appointments.filter((item) => item.service_id === service.id).length,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);

  return (
    <AdminShell
      title="Dashboard"
      description="Resumo real do estabelecimento."
      businessName={business.name}
      themeKey={business.theme_key}
      publicBookingPath={publicBookingPath}
      unreadCount={notifications.filter((item) => !item.is_read).length}
    >
      <DashboardPaymentModal paymentStatus={paymentStatus} businessName={business.name} />
      <div className="space-y-6">
        {!isInitialSetupComplete && (
          <Card className="border-primary/15 bg-white shadow-sm">
            <CardContent className="space-y-5 p-5 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Comece por aqui</p>
                <h2 className="mt-2 text-2xl font-semibold text-slate-950">Prepare sua agenda para receber clientes</h2>
                <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                  Siga estes passos na ordem. Quando todos estiverem prontos, compartilhe seu link de agendamento.
                </p>
              </div>
              <div className="rounded-xl border border-primary/15 bg-secondary/40 px-4 py-3 text-sm">
                <p className="font-semibold text-slate-950">{completedSetupSteps}/{setupSteps.length} passos prontos</p>
                <p className="text-muted-foreground">Configuração inicial</p>
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              {setupSteps.map((step, index) => (
                <div
                  key={step.title}
                  className={cn(
                    "flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between",
                    step.done ? "border-emerald-200 bg-emerald-50/70" : "border-primary/15 bg-secondary/25",
                  )}
                >
                  <div className="flex gap-3">
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-full border text-sm font-semibold",
                        step.done
                          ? "border-emerald-300 bg-white text-emerald-700"
                          : "border-primary/25 bg-white text-primary",
                      )}
                    >
                      {step.done ? <CheckCircle2 className="size-4" /> : index + 1}
                    </span>
                    <div>
                      <p className="font-semibold text-slate-950">{step.title}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>
                    </div>
                  </div>
                  <Button asChild variant={step.done ? "outline" : "default"} size="sm" className="w-full sm:w-auto">
                    <Link href={step.href} prefetch={false} target={step.external ? "_blank" : undefined}>
                      {step.action}
                      {step.external && <ExternalLink className="size-3.5" />}
                    </Link>
                  </Button>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-primary/15 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-slate-950">Link para clientes agendarem</p>
                <p className="mt-1 break-all text-sm text-muted-foreground">{publicBookingPath}</p>
              </div>
              <CopyPublicLinkButton publicPath={publicBookingPath} className="w-full sm:w-auto" />
            </div>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Atendimentos hoje" value={String(todayAppointments.length)} helper="Dados reais" icon={UserCheck} />
          <MetricCard label="Total do mês" value={String(monthAppointments.length)} helper="Agendamentos do mês" icon={CalendarPlus} />
          <MetricCard label="Cancelamentos" value={String(cancelled.length)} helper="No mês atual" icon={CalendarX} />
          <MetricCard label="Não comparecimentos" value={String(noShow.length)} helper="No mês atual" icon={Users} />
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.45fr_0.9fr]">
          <Card>
            <CardHeader>
              <CardTitle>Proximos agendamentos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {upcoming.length === 0 ? (
                <p className="rounded-lg bg-secondary p-4 text-sm text-muted-foreground">Nenhum agendamento futuro.</p>
              ) : (
                upcoming.map((appointment) => {
                  const service = services.find((item) => item.id === appointment.service_id);
                  const professional = professionals.find((item) => item.id === appointment.professional_id);
                  return (
                    <div key={appointment.id} className="flex flex-col gap-3 rounded-lg border bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium text-slate-950">{service?.name ?? "Serviço"}</p>
                        <p className="text-sm text-muted-foreground">
                          {appointment.customer_name} com {professional?.name ?? "Profissional"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">
                          {appointment.appointment_date}, {appointment.start_time.slice(0, 5)}
                        </Badge>
                        <StatusBadge status={appointment.status} />
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Notificacoes recentes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {notifications.slice(0, 4).map((notification) => (
                <div key={notification.id} className="rounded-lg border bg-white p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                      <Bell className="size-4" />
                    </span>
                    <div>
                      <p className="font-medium text-slate-950">{notification.title}</p>
                      <p className="text-sm text-muted-foreground">{notification.message}</p>
                    </div>
                  </div>
                </div>
              ))}
              {notifications.length === 0 && (
                <p className="rounded-lg bg-secondary p-4 text-sm text-muted-foreground">Nenhuma notificação real ainda.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardContent className="p-5">
              <SectionHeading title="Serviços mais agendados" icon={Scissors} />
              <div className="mt-5 space-y-4">
                {serviceCounts.map(({ service, total }) => (
                  <div key={service.id}>
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <span>{service.name}</span>
                      <span className="text-muted-foreground">{total} reservas</span>
                    </div>
                    <div className="h-2 rounded-full bg-secondary">
                      <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(total * 20, 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <SectionHeading title="Resumo operacional" icon={Clock} />
              <div className="mt-5 space-y-3 text-sm text-muted-foreground">
                <p>{professionals.length} profissionais cadastrados.</p>
                <p>{services.length} serviços cadastrados.</p>
                <p>{appointments.length} agendamentos no historico atual.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminShell>
  );
}

function normalizePaymentStatus(value: string | undefined) {
  if (value === "sucesso" || value === "cancelado" || value === "expirado") {
    return value;
  }

  return null;
}
