"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bell,
  CalendarDays,
  CreditCard,
  Home,
  Menu,
  Scissors,
  Settings,
  LogOut,
  Users,
} from "lucide-react";
import { AppVersion } from "@/components/app-version";
import { BrandMark } from "@/components/brand-mark";
import { CopyPublicLinkButton } from "@/components/copy-public-link-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useThemeStyle } from "@/lib/use-theme-style";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: Home },
  { href: "/agenda", label: "Agenda", icon: CalendarDays },
  { href: "/profissionais", label: "Profissionais", icon: Users },
  { href: "/servicos", label: "Serviços", icon: Scissors },
  { href: "/notificacoes", label: "Notificações", icon: Bell },
];

const accountNavItems = [
  { href: "/assinatura", label: "Assinatura", icon: CreditCard },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
];

function NavList({ items = navItems }: { items?: typeof navItems }) {
  const pathname = usePathname();

  return (
    <nav className="space-y-1">
      {items.map((item) => {
        const active = pathname === item.href;
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition",
              active && "bg-primary text-primary-foreground shadow-sm",
              !active && "hover:bg-secondary hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function LogoutButton({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  function submitLogout() {
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/auth/logout";
    document.body.appendChild(form);
    form.submit();
  }

  return (
    <>
      {compact ? (
        <Button type="button" variant="outline" size="icon" aria-label="Sair" onClick={() => setOpen(true)}>
          <LogOut className="size-4" />
        </Button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cn(
            "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground",
            className,
          )}
        >
          <LogOut className="size-4" />
          Sair
        </button>
      )}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <LogOut />
            </AlertDialogMedia>
            <AlertDialogTitle>Deseja sair da conta?</AlertDialogTitle>
            <AlertDialogDescription>
              Você será desconectado deste navegador e precisará entrar novamente para acessar o painel.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction type="button" variant="destructive" onClick={submitLogout}>
              Sair da conta
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function AccountNav() {
  const pathname = usePathname();

  return (
    <div className="space-y-1">
      {accountNavItems.map((item) => {
        const active = pathname === item.href;
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition",
              active && "bg-primary text-primary-foreground shadow-sm",
              !active && "hover:bg-secondary hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {item.label}
          </Link>
        );
      })}
      <LogoutButton />
    </div>
  );
}

function PublicLinkShortcut({ publicBookingPath }: { publicBookingPath?: string | null }) {
  if (!publicBookingPath) {
    return null;
  }

  return (
    <div className="mb-4 rounded-xl border border-primary/15 bg-secondary/40 p-3">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Link público</p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Envie para clientes marcarem horário.</p>
      <CopyPublicLinkButton publicPath={publicBookingPath} variant="outline" size="sm" className="mt-3 w-full" />
    </div>
  );
}

export function AdminShell({
  title,
  description,
  businessName,
  businessLogoUrl,
  publicBookingPath,
  themeKey,
  unreadCount = 0,
  children,
}: {
  title: string;
  description: string;
  businessName: string;
  businessLogoUrl?: string | null;
  publicBookingPath?: string | null;
  themeKey?: string | null;
  unreadCount?: number;
  children: React.ReactNode;
}) {
  const themeStyle = useThemeStyle(themeKey);

  return (
    <div className="min-h-screen bg-background" style={themeStyle}>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-72 border-r bg-sidebar/95 px-5 py-6 backdrop-blur xl:block">
        <BrandMark />
        <Separator className="my-6" />
        <NavList />
        <div className="absolute bottom-6 left-5 right-5">
          <Separator className="mb-4" />
          <PublicLinkShortcut publicBookingPath={publicBookingPath} />
          <AccountNav />
          <AppVersion className="mt-4 text-left" />
        </div>
      </aside>

      <div className="xl:pl-72">
        <header className="sticky top-0 z-10 border-b bg-card/90 px-4 py-3 backdrop-blur md:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Sheet>
                <SheetTrigger
                  render={<Button variant="outline" size="icon" className="xl:hidden" aria-label="Abrir menu" />}
                >
                  <Menu className="size-4" />
                </SheetTrigger>
                <SheetContent side="left" className="w-80 p-5" style={themeStyle}>
                  <BrandMark />
                  <Separator className="my-6" />
                  <NavList />
                  <Separator className="my-6" />
                  <PublicLinkShortcut publicBookingPath={publicBookingPath} />
                  <AccountNav />
                  <AppVersion className="mt-8 text-left" />
                </SheetContent>
              </Sheet>
              {businessLogoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={businessLogoUrl}
                  alt={businessName}
                  className="hidden size-11 rounded-lg border object-cover sm:block"
                />
              )}
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
                  {businessName}
                </p>
                <h1 className="text-xl font-semibold text-foreground md:text-2xl">{title}</h1>
                <p className="hidden text-sm text-muted-foreground md:block">{description}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/notificacoes" prefetch={false}>
                <Button variant="outline" size="icon" aria-label="Ver notificações" className="relative">
                  <Bell className="size-4" />
                  <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-[10px] text-primary-foreground">
                    {unreadCount}
                  </span>
                </Button>
              </Link>
              <LogoutButton compact />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
