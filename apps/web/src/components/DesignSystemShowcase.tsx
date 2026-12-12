import { Bell, MapPin, Mountain, ShieldAlert } from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Toaster,
  toast,
} from "@/components/ui";

export function DesignSystemShowcase() {
  const [alertAudio, setAlertAudio] = useState(true);
  const [consent, setConsent] = useState(true);
  const [volcano, setVolcano] = useState("SMR");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6">
      <Toaster />

      <Card variant="hero">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">VULKAS Design System</Badge>
            <Badge variant="danger">Level IV (Awas)</Badge>
            <Badge variant="alert">Level III (Siaga)</Badge>
            <Badge variant="warning">Level II (Waspada)</Badge>
            <Badge variant="safe">Level I (Normal)</Badge>
          </div>
          <CardTitle className="mt-2 text-[26px]">
            Modern Editorial Utility
          </CardTitle>
          <CardDescription className="text-white/85">
            Fondasi komponen shadcn/ui dengan palet kontras tinggi VULKAS dan
            tipografi Plus Jakarta Sans.
          </CardDescription>
        </CardHeader>
        <CardFooter className="flex-wrap">
          <Button
            variant="accent"
            onClick={() =>
              toast("Notifikasi VULKAS siap digunakan", {
                description: "Komponen Sonner aktif dengan token Design System.",
              })
            }
          >
            <Bell /> Uji Toast
          </Button>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="default">Buka Dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Dialog Konfirmasi</DialogTitle>
                <DialogDescription>
                  Radius 24px dengan backdrop Midnight Navy 85%.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="primary" size="sm">
                  Mengerti
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline">Buka Bottom Sheet</Button>
            </SheetTrigger>
            <SheetContent side="bottom">
              <SheetHeader>
                <SheetTitle>Panel Informasi Gunung Api</SheetTitle>
                <SheetDescription>
                  Bottom sheet radius atas 28px dengan drag handle.
                </SheetDescription>
              </SheetHeader>
              <div className="flex items-center justify-between rounded-2xl bg-background px-4 py-3">
                <span className="text-sm font-bold">Aktifkan sirene lokal</span>
                <Switch checked={alertAudio} onCheckedChange={setAlertAudio} />
              </div>
              <SheetFooter>
                <Button variant="default" className="w-full">
                  <MapPin /> Simpan Pengaturan
                </Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        </CardFooter>
      </Card>

      <Tabs defaultValue="var" className="w-full">
        <TabsList>
          <TabsTrigger value="var">VAR</TabsTrigger>
          <TabsTrigger value="ven">VEN</TabsTrigger>
          <TabsTrigger value="vona">VONA</TabsTrigger>
        </TabsList>
        <TabsContent value="var">
          <Card>
            <CardHeader>
              <CardTitle>Kontrol Formulir &amp; Seleksi</CardTitle>
              <CardDescription>
                Input, Select, Switch, dan Checkbox mengikuti palet VULKAS.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input placeholder="Kode lingkar (mis. K7Q-2XM)" />
                <Select value={volcano} onValueChange={setVolcano}>
                  <SelectTrigger aria-label="Pilih gunung api">
                    <SelectValue placeholder="Pilih gunung api" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SMR">G. Semeru (SMR)</SelectItem>
                    <SelectItem value="MER">G. Merapi (MER)</SelectItem>
                    <SelectItem value="KRA">G. Anak Krakatau (KRA)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
                <Checkbox
                  checked={consent}
                  onCheckedChange={(v) => setConsent(v === true)}
                />
                <span>
                  Saya menyetujui pembagian lokasi terbatas sesuai aturan
                  privasi VULKAS.
                </span>
              </label>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="ven">
          <Card>
            <CardHeader>
              <CardTitle>Informasi Letusan (VEN)</CardTitle>
              <CardDescription>
                Tab kapsul aktif memakai latar Midnight Navy `#0F0B2C`.
              </CardDescription>
            </CardHeader>
          </Card>
        </TabsContent>
        <TabsContent value="vona">
          <Card>
            <CardHeader>
              <CardTitle>Volcano Observatory Notice for Aviation</CardTitle>
              <CardDescription>
                Data resmi PVMBG disajikan melalui backend cache-only.
              </CardDescription>
            </CardHeader>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="theme-3d-navy rounded-[24px] border border-border bg-background p-5 text-foreground">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Mountain className="size-5 text-accent" />
            <span className="text-base font-extrabold">
              Varian `.theme-3d-navy` (Kanvas WebGL /3d)
            </span>
          </div>
          <Badge variant="alert">
            <ShieldAlert /> Tanpa backdrop-filter
          </Badge>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Permukaan solid Midnight Navy `#0F0B2C` &amp; `#18133D` menjaga FPS
          WebGL tetap mulus tanpa blur GPU.
        </p>
      </div>
    </div>
  );
}
