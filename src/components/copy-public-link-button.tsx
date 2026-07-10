"use client";

import { useState, type ComponentProps } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildAppUrl } from "@/lib/app-url";

type CopyPublicLinkButtonProps = Omit<ComponentProps<typeof Button>, "children" | "onClick"> & {
  publicPath?: string | null;
  label?: string;
  copiedLabel?: string;
};

export function CopyPublicLinkButton({
  publicPath,
  label = "Copiar link",
  copiedLabel = "Link copiado",
  disabled,
  ...props
}: CopyPublicLinkButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!publicPath) {
      return;
    }

    const url = buildAppUrl(publicPath);

    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }

    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <Button type="button" onClick={handleCopy} disabled={disabled || !publicPath} {...props}>
      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      {copied ? copiedLabel : label}
    </Button>
  );
}
