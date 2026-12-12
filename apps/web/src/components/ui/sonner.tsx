import { Toaster as SonnerToaster, toast, type ToasterProps } from "sonner";

export { toast };

export function Toaster({ ...props }: ToasterProps) {
  return (
    <SonnerToaster
      position="top-center"
      toastOptions={{
        classNames: {
          toast:
            "!rounded-[20px] !border !border-border !bg-card !text-foreground !font-sans !font-semibold !shadow-floating",
          title: "!text-[14px] !font-bold !text-foreground",
          description: "!text-[12px] !font-medium !text-muted-foreground",
          actionButton:
            "!rounded-full !bg-ink !text-white !font-bold !px-4 !py-1.5",
          cancelButton:
            "!rounded-full !bg-muted !text-foreground !font-bold !px-4 !py-1.5",
        },
      }}
      {...props}
    />
  );
}
